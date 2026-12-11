import { attachDatabasePool } from '@neon/functions';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { Pool } from 'pg';
import { z } from 'zod';
import { evidenceIds, projectSlugs } from './references';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL was not injected for this Neon Function.');
const pool = new Pool({ connectionString: databaseUrl, max: 5 });
attachDatabasePool(pool);

const authJwksUrl = process.env.NEON_AUTH_JWKS_URL;
const authBaseUrl = process.env.NEON_AUTH_BASE_URL;
if (!authJwksUrl || !authBaseUrl) {
  throw new Error('Neon Auth must be enabled for the portfolio API.');
}
const jwks = createRemoteJWKSet(new URL(authJwksUrl));
const issuer = new URL(authBaseUrl).origin;

const allowedOrigins = new Set([
  'https://daovanhung-dev.github.io',
  'http://localhost:4321',
  'http://127.0.0.1:4321',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
]);

const idSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(90);
const stringList = z.array(z.string().trim().min(1).max(300)).max(50);
const labSchema = z.object({
  id: idSchema,
  title: z.string().trim().min(1).max(180),
  description: z.string().trim().min(1).max(600),
  topics: stringList,
  evidenceIds: z.array(idSchema).min(1).max(30),
  state: z.enum(['learning', 'source-only', 'planned']),
  limitations: z.array(z.string().trim().min(1).max(600)).min(1).max(30),
  bodyMarkdown: z.string().max(150_000),
});
const capabilitySchema = z.object({
  id: idSchema,
  label: z.string().trim().min(1).max(180),
  description: z.string().trim().min(1).max(4_000),
  projectSlugs: z.array(idSchema).max(30),
  evidenceIds: z.array(idSchema).min(1).max(30),
  state: z.enum([
    'implemented', 'partial', 'placeholder', 'source-only', 'design',
    'deployed-verified', 'historical',
  ]),
});

type Resource = 'labs' | 'capabilities';

const columns: Record<Resource, string> = {
  labs: 'id, title, description, topics, evidence_ids AS "evidenceIds", state, limitations, body_markdown AS "bodyMarkdown", sort_order AS "sortOrder", deleted_at AS "deletedAt", created_at AS "createdAt", updated_at AS "updatedAt"',
  capabilities: 'id, label, description, project_slugs AS "projectSlugs", evidence_ids AS "evidenceIds", state, sort_order AS "sortOrder", deleted_at AS "deletedAt", created_at AS "createdAt", updated_at AS "updatedAt"',
};

function json(request: Request, data: unknown, status = 200): Response {
  const headers = new Headers({
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'vary': 'Origin',
  });
  const origin = request.headers.get('origin');
  if (origin && allowedOrigins.has(origin)) headers.set('access-control-allow-origin', origin);
  return new Response(JSON.stringify(data), { status, headers });
}

function corsPreflight(request: Request): Response {
  const origin = request.headers.get('origin');
  if (origin && !allowedOrigins.has(origin)) return json(request, { error: 'Origin is not allowed.' }, 403);
  const response = new Response(null, { status: 204 });
  const headers = new Headers(response.headers);
  headers.set('vary', 'Origin');
  if (origin) headers.set('access-control-allow-origin', origin);
  headers.set('access-control-allow-methods', 'GET, POST, PUT, DELETE, OPTIONS');
  headers.set('access-control-allow-headers', 'Authorization, Content-Type');
  headers.set('access-control-max-age', '600');
  return new Response(null, { status: 204, headers });
}

async function requireAdmin(request: Request): Promise<string | Response> {
  const authorization = request.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) {
    return json(request, { error: 'Đăng nhập để tiếp tục.' }, 401);
  }
  let userId: string;
  try {
    const { payload } = await jwtVerify(authorization.slice(7), jwks, { issuer });
    if (typeof payload.sub !== 'string') return json(request, { error: 'Phiên đăng nhập không hợp lệ.' }, 401);
    userId = payload.sub;
  } catch {
    return json(request, { error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' }, 401);
  }
  const result = await pool.query(
    'SELECT 1 FROM public.portfolio_admins WHERE auth_user_id = $1',
    [userId],
  );
  if (result.rowCount !== 1) return json(request, { error: 'Tài khoản không có quyền quản trị.' }, 403);
  return userId;
}

function validReferences(resource: Resource, record: z.infer<typeof labSchema> | z.infer<typeof capabilitySchema>): boolean {
  if (!record.evidenceIds.every((id) => evidenceIds.has(id))) return false;
  return resource === 'labs'
    || (record as z.infer<typeof capabilitySchema>).projectSlugs.every((slug) => projectSlugs.has(slug));
}

function isResponse(value: string | Response): value is Response {
  return value instanceof Response;
}

async function readJson(request: Request): Promise<unknown> {
  const body = await request.text();
  if (new TextEncoder().encode(body).byteLength > 200_000) throw new Error('Request body is too large.');
  return JSON.parse(body);
}

function resourceFromPath(path: string): { resource: Resource; id?: string; restore?: boolean } | null {
  const parts = path.split('/').filter(Boolean);
  if (parts.length < 1 || parts.length > 3) return null;
  if (parts[0] !== 'labs' && parts[0] !== 'capabilities') return null;
  const resource = parts[0] as Resource;
  if (parts.length === 1) return { resource };
  if (!idSchema.safeParse(parts[1]).success) return null;
  if (parts.length === 3 && parts[2] !== 'restore') return null;
  return { resource, id: parts[1], restore: parts[2] === 'restore' };
}

async function list(request: Request, resource: Resource, includeDeleted: boolean): Promise<Response> {
  if (includeDeleted) {
    const userId = await requireAdmin(request);
    if (isResponse(userId)) return userId;
  }
  const table = resource === 'labs' ? 'portfolio_labs' : 'portfolio_capabilities';
  const where = includeDeleted ? '' : ' WHERE deleted_at IS NULL';
  const result = await pool.query(
    'SELECT ' + columns[resource] + ' FROM public.' + table + where + ' ORDER BY sort_order, ' +
      (resource === 'labs' ? 'title' : 'label'),
  );
  return json(request, result.rows);
}

async function getOne(request: Request, resource: Resource, id: string): Promise<Response> {
  const table = resource === 'labs' ? 'portfolio_labs' : 'portfolio_capabilities';
  const result = await pool.query(
    'SELECT ' + columns[resource] + ' FROM public.' + table + ' WHERE id = $1 AND deleted_at IS NULL',
    [id],
  );
  return result.rowCount === 0
    ? json(request, { error: 'Không tìm thấy nội dung.' }, 404)
    : json(request, result.rows[0]);
}

async function createRecord(request: Request, resource: Resource): Promise<Response> {
  const userId = await requireAdmin(request);
  if (isResponse(userId)) return userId;
  const input = await readJson(request);
  const schema = resource === 'labs' ? labSchema : capabilitySchema;
  const parsed = schema.safeParse(input);
  if (!parsed.success) return json(request, { error: 'Dữ liệu chưa hợp lệ.', issues: parsed.error.issues }, 400);
  if (!validReferences(resource, parsed.data)) return json(request, { error: 'Có mã dự án hoặc bằng chứng không tồn tại.' }, 400);

  const table = resource === 'labs' ? 'portfolio_labs' : 'portfolio_capabilities';
  const fields = resource === 'labs'
    ? ['id', 'title', 'description', 'topics', 'evidence_ids', 'state', 'limitations', 'body_markdown']
    : ['id', 'label', 'description', 'project_slugs', 'evidence_ids', 'state'];
  const values = resource === 'labs'
    ? (() => {
      const record = parsed.data as z.infer<typeof labSchema>;
      return [record.id, record.title, record.description, record.topics, record.evidenceIds, record.state, record.limitations, record.bodyMarkdown];
    })()
    : (() => {
      const record = parsed.data as z.infer<typeof capabilitySchema>;
      return [record.id, record.label, record.description, record.projectSlugs, record.evidenceIds, record.state];
    })();
  const placeholders = values.map((_, index) => '$' + (index + 1)).join(', ');
  const result = await pool.query(
    'INSERT INTO public.' + table + ' (' + fields.join(', ') + ', sort_order) VALUES (' + placeholders +
      ', COALESCE((SELECT max(sort_order) + 10 FROM public.' + table + '), 10)) RETURNING ' + columns[resource],
    values,
  );
  return json(request, result.rows[0], 201);
}

async function updateRecord(request: Request, resource: Resource, id: string): Promise<Response> {
  const userId = await requireAdmin(request);
  if (isResponse(userId)) return userId;
  const input = await readJson(request);
  const schema = resource === 'labs' ? labSchema : capabilitySchema;
  const parsed = schema.safeParse(input);
  if (!parsed.success) return json(request, { error: 'Dữ liệu chưa hợp lệ.', issues: parsed.error.issues }, 400);
  if (parsed.data.id !== id) return json(request, { error: 'Không thể đổi ID sau khi tạo mục.' }, 400);
  if (!validReferences(resource, parsed.data)) return json(request, { error: 'Có mã dự án hoặc bằng chứng không tồn tại.' }, 400);

  const result = resource === 'labs'
    ? await (() => {
      const record = parsed.data as z.infer<typeof labSchema>;
      return pool.query(
        'UPDATE public.portfolio_labs SET title=$2, description=$3, topics=$4, evidence_ids=$5, state=$6, limitations=$7, body_markdown=$8, updated_at=now() WHERE id=$1 AND deleted_at IS NULL RETURNING ' + columns.labs,
        [id, record.title, record.description, record.topics, record.evidenceIds, record.state, record.limitations, record.bodyMarkdown],
      );
    })()
    : await (() => {
      const record = parsed.data as z.infer<typeof capabilitySchema>;
      return pool.query(
        'UPDATE public.portfolio_capabilities SET label=$2, description=$3, project_slugs=$4, evidence_ids=$5, state=$6, updated_at=now() WHERE id=$1 AND deleted_at IS NULL RETURNING ' + columns.capabilities,
        [id, record.label, record.description, record.projectSlugs, record.evidenceIds, record.state],
      );
    })();
  return result.rowCount === 0
    ? json(request, { error: 'Không tìm thấy nội dung cần sửa.' }, 404)
    : json(request, result.rows[0]);
}

async function deleteRecord(request: Request, resource: Resource, id: string, restore: boolean): Promise<Response> {
  const userId = await requireAdmin(request);
  if (isResponse(userId)) return userId;
  const table = resource === 'labs' ? 'portfolio_labs' : 'portfolio_capabilities';
  const result = await pool.query(
    'UPDATE public.' + table + ' SET deleted_at = ' + (restore ? 'NULL' : 'now()') +
      ', updated_at = now() WHERE id = $1 AND ' + (restore ? 'deleted_at IS NOT NULL' : 'deleted_at IS NULL') +
      ' RETURNING ' + columns[resource],
    [id],
  );
  return result.rowCount === 0
    ? json(request, { error: 'Không tìm thấy mục hoặc trạng thái đã thay đổi.' }, 404)
    : json(request, result.rows[0]);
}

export default {
  async fetch(request: Request): Promise<Response> {
    const origin = request.headers.get('origin');
    if (origin && !allowedOrigins.has(origin)) return json(request, { error: 'Origin is not allowed.' }, 403);
    if (request.method === 'OPTIONS') return corsPreflight(request);

    try {
      const url = new URL(request.url);
      const route = resourceFromPath(url.pathname);
      if (!route) return json(request, { error: 'Không tìm thấy API.' }, 404);

      if (request.method === 'GET' && !route.id) {
        return list(request, route.resource, url.searchParams.get('includeDeleted') === 'true');
      }
      if (request.method === 'GET' && route.id) return getOne(request, route.resource, route.id);
      if (request.method === 'POST' && !route.id) return createRecord(request, route.resource);
      if (request.method === 'PUT' && route.id && !route.restore) return updateRecord(request, route.resource, route.id);
      if (request.method === 'DELETE' && route.id && !route.restore) return deleteRecord(request, route.resource, route.id, false);
      if (request.method === 'POST' && route.id && route.restore) return deleteRecord(request, route.resource, route.id, true);
      return json(request, { error: 'Method not allowed.' }, 405);
    } catch (error) {
      if (error instanceof SyntaxError) return json(request, { error: 'JSON không hợp lệ.' }, 400);
      if (error instanceof Error && error.message === 'Request body is too large.') return json(request, { error: error.message }, 413);
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23505') {
        return json(request, { error: 'ID này đã tồn tại.' }, 409);
      }
      console.error('Portfolio content API request failed:', error instanceof Error ? error.name : 'unknown');
      return json(request, { error: 'Máy chủ chưa thể xử lý yêu cầu.' }, 500);
    }
  },
};
