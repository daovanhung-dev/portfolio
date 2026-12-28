import { attachDatabasePool } from '@neon/functions';
import {
  DeleteObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { randomUUID } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { Pool } from 'pg';
import { z } from 'zod';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL was not injected for this Neon Function.');
const pool = new Pool({ connectionString: databaseUrl, max: 5 });
const publicPool = new Pool({ connectionString: databaseUrl, max: 5 });
function useDatabaseRole(target: Pool, role: 'portfolio_api_admin' | 'portfolio_api_public'): void {
  const rawConnect = target.connect.bind(target);
  const connectWithRole = async () => {
    const client = await rawConnect();
    try {
      await client.query('SET ROLE ' + role);
      return client;
    } catch (error) {
      client.release();
      throw error;
    }
  };
  Object.defineProperty(target, 'connect', { value: connectWithRole });
  Object.defineProperty(target, 'query', {
    value: async (text: string, values?: unknown[]) => {
      const client = await connectWithRole();
      try {
        return values === undefined
          ? await client.query(text)
          : await client.query(text, values as never);
      } finally {
        client.release();
      }
    },
  });
}
useDatabaseRole(pool, 'portfolio_api_admin');
useDatabaseRole(publicPool, 'portfolio_api_public');
attachDatabasePool(pool);
attachDatabasePool(publicPool);

const authJwksUrl = process.env.NEON_AUTH_JWKS_URL;
const authBaseUrl = process.env.NEON_AUTH_BASE_URL;
if (!authJwksUrl || !authBaseUrl) {
  throw new Error('Neon Auth must be enabled for the portfolio API.');
}
const jwks = createRemoteJWKSet(new URL(authJwksUrl));
const issuer = new URL(authBaseUrl).origin;
const mediaBucket = 'portfolio-media';
const storageEndpoint = process.env.AWS_ENDPOINT_URL_S3;
const storageRegion = process.env.AWS_REGION;
const storageAccessKeyId = process.env.AWS_ACCESS_KEY_ID;
const storageSecretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;
const storage = storageEndpoint && storageRegion && storageAccessKeyId && storageSecretAccessKey
  ? new S3Client({
    region: storageRegion,
    endpoint: storageEndpoint,
    forcePathStyle: true,
    credentials: {
      accessKeyId: storageAccessKeyId,
      secretAccessKey: storageSecretAccessKey,
    },
  })
  : null;

const allowedOrigins = new Set([
  'https://daovanhung-dev.github.io',
  'http://localhost:4321',
  'http://127.0.0.1:4321',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
]);

const idSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(90);
const labSchema = z.object({
  title: z.string().trim().min(1).max(180),
  content: z.string().trim().min(1).max(150_000),
});
const capabilitySchema = z.object({
  title: z.string().trim().min(1).max(180),
  content: z.string().trim().min(1).max(150_000),
});
const contentTypeSchema = z.enum([
  'profile', 'projects', 'experiences', 'cases', 'articles', 'capabilities', 'labs', 'education', 'contact', 'ubuntu-server',
  'evidence', 'repositories', 'ubuntu-guides', 'site-copy', 'site-settings',
]);
const localeSchema = z.enum(['vi', 'en']);
const contentStatusSchema = z.enum(['draft', 'published', 'archived']);
const contentEntrySchema = z.object({
  contentType: contentTypeSchema,
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(90),
  locale: localeSchema,
  payload: z.record(z.string(), z.unknown()).default({}),
  bodyDocument: z.record(z.string(), z.unknown()).nullable().optional(),
  bodyMarkdown: z.string().max(150_000).optional(),
  bodyFormat: z.enum(['markdown', 'tiptap']).default('tiptap'),
  status: contentStatusSchema.default('draft'),
  sortOrder: z.number().int().min(-100_000).max(100_000).default(0),
});
const contentImportSchema = z.object({
  sourceFormat: z.enum(['markdown', 'xlsx']),
  contentType: contentTypeSchema,
  locale: localeSchema,
  rows: z.array(z.object({
    id: z.string().regex(/^[a-z][a-z0-9_-]{1,31}\/[a-z0-9]+(?:-[a-z0-9]+)*\/(?:vi|en)$/).max(180).optional(),
    expectedVersion: z.number().int().positive().optional(),
    entry: contentEntrySchema,
  })).min(1).max(30),
});
const revisionRestoreSchema = z.object({ version: z.number().int().positive() });
const mediaMetadataSchema = z.object({
  altText: z.string().trim().min(1).max(240),
  credit: z.string().trim().max(500).optional().default(''),
});
const contentTypes = new Set([
  'profile', 'projects', 'experiences', 'cases', 'articles', 'capabilities', 'labs', 'education', 'contact', 'ubuntu-server',
  'evidence', 'repositories', 'ubuntu-guides', 'site-copy', 'site-settings',
]);

type Resource = 'labs' | 'capabilities';

const relationshipFields: Record<string, Array<[string, string]>> = {
  projects: [['caseSlugs', 'cases'], ['evidenceIds', 'evidence'], ['repositoryIds', 'repositories']],
  experiences: [['projectSlugs', 'projects'], ['evidenceIds', 'evidence']],
  cases: [['projectSlugs', 'projects'], ['relatedCaseSlugs', 'cases'], ['evidenceIds', 'evidence']],
  capabilities: [['projectSlugs', 'projects'], ['evidenceIds', 'evidence']],
  labs: [['evidenceIds', 'evidence']],
  'ubuntu-guides': [['evidenceIds', 'evidence']],
  profile: [['aboutProjectSlugs', 'projects'], ['evidenceIds', 'evidence']],
  education: [['evidenceIds', 'evidence']],
  contact: [['evidenceIds', 'evidence']],
};

async function syncRelationships(
  client: import('pg').PoolClient,
  contentId: string,
  contentType: string,
  locale: string,
  payload: Record<string, unknown>,
): Promise<void> {
  if (locale !== 'vi') return;
  await client.query('DELETE FROM public.portfolio_content_relations WHERE source_content_id=$1', [contentId]);
  for (const [field, targetType] of relationshipFields[contentType] || []) {
    const slugs = Array.isArray(payload[field])
      ? (payload[field] as unknown[]).filter((value): value is string => typeof value === 'string')
      : [];
    if (!slugs.length) continue;
    await client.query(
      `INSERT INTO public.portfolio_content_relations (source_content_id,target_content_id,relation_type)
       SELECT $1,target.content_id,$2
       FROM public.portfolio_content_entries AS target_entry
       JOIN public.portfolio_content_items AS target
         ON target.content_id=target_entry.content_id AND target.content_type=target_entry.content_type
       WHERE target_entry.content_type=$3 AND target_entry.locale='vi' AND target_entry.slug=ANY($4::text[])
       ON CONFLICT DO NOTHING`,
      [contentId, field.replace(/[A-Z]/g, (letter) => '-' + letter.toLowerCase()), targetType, slugs],
    );
  }
}

async function recordAdminAction(
  client: import('pg').PoolClient,
  actor: string,
  action: string,
  entry: { contentId?: string; contentType?: string; locale?: string },
  summary = '',
): Promise<void> {
  if (!entry.contentId) return;
  await client.query(
    `INSERT INTO public.portfolio_admin_audit_log
      (actor_user_id,action,content_id,content_type,locale,summary)
     VALUES ($1,$2,$3,$4,$5,$6)`,
    [actor, action, entry.contentId, entry.contentType || null,
      entry.locale || null, summary.slice(0, 500)],
  );
}

function publicRoute(contentType: string, slug: string, locale: string): string {
  const prefix = locale === 'en' ? '/en' : '';
  const segment = contentType === 'projects' ? 'projects'
    : contentType === 'experiences' ? 'experience'
      : contentType === 'cases' ? 'case-studies'
        : contentType === 'articles' ? 'articles'
          : contentType === 'labs' ? 'labs'
          : contentType === 'ubuntu-server' || contentType === 'ubuntu-guides' ? 'ubuntu-server' : '';
  if (!segment) return prefix + '/';
  return prefix + '/' + segment + '/?slug=' + encodeURIComponent(slug);
}

const columns: Record<Resource, string> = {
  labs: 'id, title, body_markdown AS content, written_on AS "writtenOn", description, topics, evidence_ids AS "evidenceIds", state, limitations, body_markdown AS "bodyMarkdown", sort_order AS "sortOrder", deleted_at AS "deletedAt", created_at AS "createdAt", updated_at AS "updatedAt"',
  capabilities: 'id, label AS title, content, written_on AS "writtenOn", description, project_slugs AS "projectSlugs", evidence_ids AS "evidenceIds", state, sort_order AS "sortOrder", deleted_at AS "deletedAt", created_at AS "createdAt", updated_at AS "updatedAt"',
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

function slug(value: string): string {
  return value.toLowerCase().replace(/đ/g, 'd').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 90).replace(/-$/g, '');
}

function plainExcerpt(value: string, max: number): string {
  return value.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_>#|~]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

function escapeMarkdownText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/([`*_{}[\]<>])/g, '\\$1').replace(/\n/g, ' ');
}

function safeLink(value: string): string | null {
  try {
    const url = new URL(value, 'https://portfolio.invalid');
    if (url.origin === 'https://portfolio.invalid' && value.startsWith('/portfolio/')) return value;
    return ['https:', 'mailto:'].includes(url.protocol) ? value : null;
  } catch {
    return null;
  }
}

function inlineMarkdown(node: unknown): string {
  if (typeof node !== 'object' || node === null) return '';
  const item = node as Record<string, unknown>;
  if (item.type === 'text') {
    let value = escapeMarkdownText(typeof item.text === 'string' ? item.text : '');
    const marks = Array.isArray(item.marks) ? item.marks as Array<Record<string, unknown>> : [];
    for (const mark of marks) {
      if (mark.type === 'bold') value = '**' + value + '**';
      if (mark.type === 'italic') value = '*' + value + '*';
      if (mark.type === 'strike') value = '~~' + value + '~~';
      if (mark.type === 'code') value = '`' + value.replace(/`/g, '\\`') + '`';
      if (mark.type === 'link' && typeof mark.attrs === 'object' && mark.attrs !== null) {
        const href = (mark.attrs as Record<string, unknown>).href;
        if (typeof href === 'string' && safeLink(href)) value = '[' + value + '](' + href.replace(/[()\s]/g, (char) => encodeURIComponent(char)) + ')';
      }
    }
    return value;
  }
  if (item.type === 'hardBreak') return '  \n';
  if (item.type === 'image' && typeof item.attrs === 'object' && item.attrs !== null) {
    const attrs = item.attrs as Record<string, unknown>;
    const src = typeof attrs.src === 'string' ? attrs.src : '';
    const alt = typeof attrs.alt === 'string' ? attrs.alt : '';
    return safeLink(src) ? '![' + escapeMarkdownText(alt) + '](' + src + ')' : escapeMarkdownText(alt);
  }
  const children = Array.isArray(item.content) ? item.content : [];
  return children.map(inlineMarkdown).join('');
}

function blockMarkdown(node: unknown): string {
  if (typeof node !== 'object' || node === null) return '';
  const item = node as Record<string, unknown>;
  const children = Array.isArray(item.content) ? item.content : [];
  const body = children.map(inlineMarkdown).join('');
  if (item.type === 'doc') return children.map(blockMarkdown).filter(Boolean).join('\n\n');
  if (item.type === 'paragraph') return body;
  if (item.type === 'heading') {
    const level = typeof item.attrs === 'object' && item.attrs !== null
      ? Math.min(6, Math.max(1, Number((item.attrs as Record<string, unknown>).level) || 2))
      : 2;
    return '#'.repeat(level) + ' ' + body;
  }
  if (item.type === 'horizontalRule') return '---';
  if (item.type === 'codeBlock') {
    const code = children.map((child) => typeof child === 'object' && child !== null && 'text' in child
      ? String((child as Record<string, unknown>).text ?? '') : '').join('');
    const fence = '`'.repeat(Math.max(3, ...[...code.matchAll(/`+/g)].map((match) => match[0].length + 1)));
    const language = typeof item.attrs === 'object' && item.attrs !== null
      && typeof (item.attrs as Record<string, unknown>).language === 'string'
      ? String((item.attrs as Record<string, unknown>).language).replace(/[^a-z0-9_+-]/gi, '')
      : '';
    return fence + language + '\n' + code.replace(/[{}]/g, (char) => '\\' + char) + '\n' + fence;
  }
  if (item.type === 'blockquote') return children.map(blockMarkdown).filter(Boolean).join('\n\n')
    .split('\n').map((line) => '> ' + line).join('\n');
  if (item.type === 'bulletList' || item.type === 'orderedList') {
    const start = typeof item.attrs === 'object' && item.attrs !== null
      ? Number((item.attrs as Record<string, unknown>).start) || 1
      : 1;
    return children.map((child, index) => {
      const bodyText = blockMarkdown(child).replace(/\n/g, '\n  ');
      return item.type === 'orderedList' ? (start + index) + '. ' + bodyText : '- ' + bodyText;
    }).join('\n');
  }
  if (item.type === 'listItem') return children.map(blockMarkdown).filter(Boolean).join('\n\n');
  if (item.type === 'table') {
    const rows = children.map((row) => {
      if (typeof row !== 'object' || row === null) return [];
      const cells = Array.isArray((row as Record<string, unknown>).content) ? (row as Record<string, unknown>).content as unknown[] : [];
      return cells.map((cell) => inlineMarkdown(cell).replace(/\|/g, '\\|').replace(/\n/g, ' '));
    });
    if (!rows.length) return '';
    const header = rows[0].map((cell) => cell || ' ').join(' | ');
    return '| ' + header + ' |\n| ' + rows[0].map(() => '---').join(' | ') + ' |' + rows.slice(1)
      .map((row) => '\n| ' + rows[0].map((_, index) => row[index] || ' ').join(' | ') + ' |').join('');
  }
  return children.map(blockMarkdown).filter(Boolean).join('\n\n') || body;
}

function documentMarkdown(document: unknown): string {
  return blockMarkdown(document).slice(0, 150_000);
}

function rejectPrivatePayload(value: unknown, path = 'payload'): string | null {
  if (Array.isArray(value)) {
    if (value.length > 500) return path + ' contains too many items.';
    for (let index = 0; index < value.length; index += 1) {
      const error = rejectPrivatePayload(value[index], path + '[' + index + ']');
      if (error) return error;
    }
  } else if (typeof value === 'object' && value !== null) {
    const entries = Object.entries(value);
    if (entries.length > 100) return path + ' contains too many fields.';
    for (const [key, child] of entries) {
      if (/password|secret|token|credential|demoaccess|private.?note/i.test(key)) {
        return 'Public content cannot contain a field named ' + key + '.';
      }
      const error = rejectPrivatePayload(child, path + '.' + key);
      if (error) return error;
    }
  } else if (typeof value === 'string' && value.length > 20_000) {
    return path + ' contains an oversized string.';
  }
  return null;
}

function safeContentType(value: string): boolean {
  return contentTypes.has(value);
}

function encodedEntryId(part: string): string | null {
  try {
    const value = decodeURIComponent(part);
    return /^[a-z][a-z0-9_-]{1,31}\/[a-z0-9]+(?:-[a-z0-9]+)*\/(?:vi|en)$/.test(value) ? value : null;
  } catch {
    return null;
  }
}

const entryColumns = `entry_id AS id, content_id AS "contentId", content_type AS "contentType", slug,
  published_slug AS "publishedSlug", locale, payload,
  body_markdown AS "bodyMarkdown", body_document AS "bodyDocument", body_format AS "bodyFormat",
  status, version, sort_order AS "sortOrder", deleted_at AS "deletedAt",
  published_version AS "publishedVersion",
  created_at AS "createdAt", updated_at AS "updatedAt"`;

function publicationColumns(): string {
  return `publication_id AS "publicationId", status, workflow_run_id AS "workflowRunId",
    workflow_url AS "workflowUrl", message, created_at AS "createdAt", updated_at AS "updatedAt"`;
}

function normalizeInput(input: unknown): { title: unknown; content: unknown } {
  const record = typeof input === 'object' && input !== null ? input as Record<string, unknown> : {};
  return {
    title: record.title ?? record.label,
    content: record.content ?? record.bodyMarkdown ?? record.description,
  };
}

async function createRecord(request: Request, resource: Resource): Promise<Response> {
  const userId = await requireAdmin(request);
  if (isResponse(userId)) return userId;
  const input = await readJson(request);
  const parsed = (resource === 'labs' ? labSchema : capabilitySchema).safeParse(normalizeInput(input));
  if (!parsed.success) return json(request, { error: 'Dữ liệu chưa hợp lệ.', issues: parsed.error.issues }, 400);

  const title = parsed.data.title;
  const content = parsed.data.content;
  const baseId = slug(title);
  if (!baseId) return json(request, { error: 'Hãy nhập tiêu đề hợp lệ.' }, 400);
  for (let suffix = 1; suffix <= 100; suffix += 1) {
    const id = suffix === 1 ? baseId : baseId.slice(0, 87) + '-' + suffix;
    const result = resource === 'labs'
      ? await pool.query(
        "INSERT INTO public.portfolio_labs (id,title,description,topics,evidence_ids,state,limitations,body_markdown,sort_order) VALUES ($1,$2,$3,ARRAY[]::text[],ARRAY[]::text[],'learning',ARRAY[]::text[],$4,COALESCE((SELECT max(sort_order)+10 FROM public.portfolio_labs),10)) ON CONFLICT (id) DO NOTHING RETURNING " + columns.labs,
        [id, title, plainExcerpt(content, 600) || title, content],
      )
      : await pool.query(
        "INSERT INTO public.portfolio_capabilities (id,label,description,content,project_slugs,evidence_ids,state,sort_order) VALUES ($1,$2,$3,$3,ARRAY[]::text[],ARRAY[]::text[],'partial',COALESCE((SELECT max(sort_order)+10 FROM public.portfolio_capabilities),10)) ON CONFLICT (id) DO NOTHING RETURNING " + columns.capabilities,
        [id, title, content],
      );
    if (result.rowCount) return json(request, result.rows[0], 201);
  }
  return json(request, { error: 'Không tạo được đường dẫn duy nhất cho tiêu đề này.' }, 409);
}

async function updateRecord(request: Request, resource: Resource, id: string): Promise<Response> {
  const userId = await requireAdmin(request);
  if (isResponse(userId)) return userId;
  const input = await readJson(request);
  const parsed = (resource === 'labs' ? labSchema : capabilitySchema).safeParse(normalizeInput(input));
  if (!parsed.success) return json(request, { error: 'Dữ liệu chưa hợp lệ.', issues: parsed.error.issues }, 400);

  const result = resource === 'labs'
    ? await pool.query(
      'UPDATE public.portfolio_labs SET title=$2, description=$3, body_markdown=$4, updated_at=now() WHERE id=$1 AND deleted_at IS NULL RETURNING ' + columns.labs,
      [id, parsed.data.title, plainExcerpt(parsed.data.content, 600) || parsed.data.title, parsed.data.content],
    )
    : await pool.query(
      'UPDATE public.portfolio_capabilities SET label=$2, description=$3, content=$3, updated_at=now() WHERE id=$1 AND deleted_at IS NULL RETURNING ' + columns.capabilities,
      [id, parsed.data.title, parsed.data.content],
    );
  return result.rowCount === 0
    ? json(request, { error: 'Không tìm thấy mục cần sửa.' }, 404)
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

async function listCmsEntries(request: Request): Promise<Response> {
  const userId = await requireAdmin(request);
  if (isResponse(userId)) return userId;
  const url = new URL(request.url);
  const filters: string[] = [];
  const values: unknown[] = [];
  const type = url.searchParams.get('type');
  const locale = url.searchParams.get('locale');
  const status = url.searchParams.get('status');
  if (type) {
    if (!safeContentType(type)) return json(request, { error: 'Loại nội dung không hợp lệ.' }, 400);
    values.push(type);
    filters.push('content_type = $' + values.length);
  }
  if (locale) {
    const parsed = localeSchema.safeParse(locale);
    if (!parsed.success) return json(request, { error: 'Ngôn ngữ không hợp lệ.' }, 400);
    values.push(parsed.data);
    filters.push('locale = $' + values.length);
  }
  if (status) {
    const parsed = contentStatusSchema.safeParse(status);
    if (!parsed.success) return json(request, { error: 'Trạng thái không hợp lệ.' }, 400);
    values.push(parsed.data);
    filters.push('status = $' + values.length);
  }
  if (url.searchParams.get('includeDeleted') !== 'true') filters.push('deleted_at IS NULL');
  const result = await pool.query(
    'SELECT ' + entryColumns + ' FROM public.portfolio_content_entries' +
      (filters.length ? ' WHERE ' + filters.join(' AND ') : '') +
      ' ORDER BY content_type, locale, sort_order, slug LIMIT 500',
    values,
  );
  return json(request, result.rows);
}

async function getCmsEntry(request: Request, id: string): Promise<Response> {
  const userId = await requireAdmin(request);
  if (isResponse(userId)) return userId;
  const result = await pool.query(
    'SELECT ' + entryColumns + ' FROM public.portfolio_content_entries WHERE entry_id=$1',
    [id],
  );
  return result.rowCount ? json(request, result.rows[0]) : json(request, { error: 'Không tìm thấy nội dung.' }, 404);
}

async function createCmsEntry(request: Request): Promise<Response> {
  const userId = await requireAdmin(request);
  if (isResponse(userId)) return userId;
  const input = await readJson(request);
  const parsed = contentEntrySchema.safeParse(input);
  if (!parsed.success) return json(request, { error: 'Dữ liệu chưa hợp lệ.', issues: parsed.error.issues }, 400);
  const unsafePayload = rejectPrivatePayload(parsed.data.payload);
  if (unsafePayload) return json(request, { error: unsafePayload }, 400);
  if (parsed.data.bodyFormat === 'tiptap' && !parsed.data.bodyDocument) {
    return json(request, { error: 'Nội dung Tiptap không hợp lệ.' }, 400);
  }
  const bodyMarkdown = parsed.data.bodyDocument
    ? documentMarkdown(parsed.data.bodyDocument)
    : parsed.data.bodyMarkdown || '';
  const id = parsed.data.contentType + '/' + parsed.data.slug + '/' + parsed.data.locale;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const itemResult = await client.query(
      'INSERT INTO public.portfolio_content_items (content_type,original_slug) VALUES ($1,$2) ON CONFLICT (content_type,original_slug) DO UPDATE SET updated_at=now() RETURNING content_id',
      [parsed.data.contentType, parsed.data.slug],
    );
    const contentId = itemResult.rows[0].content_id as string;
    const result = await client.query(
      `INSERT INTO public.portfolio_content_entries (
        entry_id, content_id, content_type, slug, published_slug, locale, payload, body_markdown, body_document,
        body_format, status, sort_order, created_by, updated_by,
        published_payload,published_body_markdown,published_body_document,published_body_format,
        published_version,published_sort_order
      ) VALUES (
        $1,$2,$3,$4,CASE WHEN $10::text='published' THEN $4 ELSE NULL END,$5,$6::jsonb,$7,$8::jsonb,$9,$10::text,$11::integer,$12,$12,
        CASE WHEN $10::text='published' THEN $6::jsonb ELSE NULL END,
        CASE WHEN $10::text='published' THEN $7::text ELSE NULL END,
        CASE WHEN $10::text='published' THEN $8::jsonb ELSE NULL END,
        CASE WHEN $10::text='published' THEN $9::text ELSE NULL END,
        CASE WHEN $10::text='published' THEN 1::integer ELSE NULL::integer END,
        CASE WHEN $10::text='published' THEN $11::integer ELSE NULL::integer END
      )
      RETURNING ${entryColumns}`,
      [id, contentId, parsed.data.contentType, parsed.data.slug, parsed.data.locale,
        JSON.stringify(parsed.data.payload), bodyMarkdown,
        parsed.data.bodyDocument ? JSON.stringify(parsed.data.bodyDocument) : null,
        parsed.data.bodyFormat, parsed.data.status, parsed.data.sortOrder, userId],
    );
    const entry = result.rows[0];
    await client.query(
      `INSERT INTO public.portfolio_content_revisions (
        entry_id, version, payload, body_markdown, body_document, body_format, status, created_by
      ) VALUES ($1,1,$2::jsonb,$3,$4::jsonb,$5,$6,$7)`,
      [id, JSON.stringify(parsed.data.payload), bodyMarkdown,
        parsed.data.bodyDocument ? JSON.stringify(parsed.data.bodyDocument) : null,
        parsed.data.bodyFormat, parsed.data.status, userId],
    );
    await syncRelationships(client, contentId, parsed.data.contentType, parsed.data.locale, parsed.data.payload);
    await recordAdminAction(client, userId, 'content-created', entry, 'Created a content locale entry');
    await client.query('COMMIT');
    return json(request, entry, 201);
  } catch (error) {
    await client.query('ROLLBACK');
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23505') {
      return json(request, { error: 'Đường dẫn và ngôn ngữ này đã tồn tại.' }, 409);
    }
    throw error;
  } finally {
    client.release();
  }
}

async function updateCmsEntry(request: Request, id: string): Promise<Response> {
  const userId = await requireAdmin(request);
  if (isResponse(userId)) return userId;
  const input = await readJson(request);
  const record = typeof input === 'object' && input !== null ? input as Record<string, unknown> : {};
  const expectedVersion = z.number().int().positive().safeParse(record.expectedVersion);
  const parsed = contentEntrySchema.safeParse(record.entry ?? record);
  if (!expectedVersion.success || !parsed.success) {
    return json(request, { error: 'Dữ liệu chưa hợp lệ hoặc phiên bản đã cũ.', issues: parsed.success ? [] : parsed.error.issues }, 400);
  }
  const unsafePayload = rejectPrivatePayload(parsed.data.payload);
  if (unsafePayload) return json(request, { error: unsafePayload }, 400);
  if (parsed.data.bodyFormat === 'tiptap' && !parsed.data.bodyDocument) {
    return json(request, { error: 'Nội dung Tiptap không hợp lệ.' }, 400);
  }
  const bodyMarkdown = parsed.data.bodyDocument
    ? documentMarkdown(parsed.data.bodyDocument)
    : parsed.data.bodyMarkdown || '';
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const current = await client.query(
      'SELECT version, content_type AS "contentType", locale FROM public.portfolio_content_entries WHERE entry_id=$1 FOR UPDATE',
      [id],
    );
    if (!current.rowCount) {
      await client.query('ROLLBACK');
      return json(request, { error: 'Không tìm thấy nội dung.' }, 404);
    }
    if (current.rows[0].contentType !== parsed.data.contentType || current.rows[0].locale !== parsed.data.locale) {
      await client.query('ROLLBACK');
      return json(request, { error: 'Loại nội dung và ngôn ngữ không thể đổi khi sửa mục.' }, 400);
    }
    const version = Number(current.rows[0].version);
    if (version !== expectedVersion.data) {
      await client.query('ROLLBACK');
      return json(request, { error: 'Nội dung đã được cập nhật ở nơi khác. Tải lại trước khi lưu.' }, 409);
    }
    const result = await client.query(
      `UPDATE public.portfolio_content_entries SET
        slug=$9,
        payload=$2::jsonb, body_markdown=$3, body_document=$4::jsonb, body_format=$5,
        status=$6, sort_order=$7, version=version+1, updated_by=$8,
        updated_at=now(), deleted_at=NULL, deleted_by=NULL,
        published_at=CASE WHEN $6='published' THEN COALESCE(published_at,now()) ELSE published_at END
       WHERE entry_id=$1 RETURNING ${entryColumns}`,
      [id, JSON.stringify(parsed.data.payload), bodyMarkdown,
        parsed.data.bodyDocument ? JSON.stringify(parsed.data.bodyDocument) : null,
        parsed.data.bodyFormat, parsed.data.status, parsed.data.sortOrder, userId, parsed.data.slug],
    );
    const entry = result.rows[0];
    const contentId = entry.contentId as string;
    await client.query(
      `INSERT INTO public.portfolio_content_revisions (
        entry_id, version, payload, body_markdown, body_document, body_format, status, created_by
      ) VALUES ($1,$2,$3::jsonb,$4,$5::jsonb,$6,$7,$8)`,
      [id, entry.version, JSON.stringify(parsed.data.payload), bodyMarkdown,
        parsed.data.bodyDocument ? JSON.stringify(parsed.data.bodyDocument) : null,
        parsed.data.bodyFormat, parsed.data.status, userId],
    );
    await syncRelationships(client, contentId, parsed.data.contentType, parsed.data.locale, parsed.data.payload);
    await recordAdminAction(client, userId, 'content-updated', entry, 'Updated a content locale entry');
    await client.query('COMMIT');
    return json(request, entry);
  } catch (error) {
    await client.query('ROLLBACK');
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23505') {
      return json(request, { error: 'Đường dẫn này đã được dùng cho nội dung khác.' }, 409);
    }
    throw error;
  } finally {
    client.release();
  }
}

async function importCmsEntries(request: Request): Promise<Response> {
  const userId = await requireAdmin(request);
  if (isResponse(userId)) return userId;
  const input = await readJson(request);
  const parsed = contentImportSchema.safeParse(input);
  if (!parsed.success) return json(request, { error: 'Tệp nhập chưa hợp lệ.', issues: parsed.error.issues }, 400);
  const { sourceFormat, contentType, locale, rows } = parsed.data;
  const identities = new Set<string>();
  for (const [index, row] of rows.entries()) {
    if (row.entry.contentType !== contentType || row.entry.locale !== locale) {
      return json(request, { error: `Dòng ${index + 1} không cùng phân hệ hoặc ngôn ngữ đã chọn.` }, 400);
    }
    if (row.id && !row.expectedVersion) {
      return json(request, { error: `Dòng ${index + 1} thiếu phiên bản để kiểm tra xung đột.` }, 400);
    }
    const unsafePayload = rejectPrivatePayload(row.entry.payload);
    if (unsafePayload) return json(request, { error: `Dòng ${index + 1}: ${unsafePayload}` }, 400);
    if (row.entry.bodyFormat === 'tiptap' && !row.entry.bodyDocument) {
      return json(request, { error: `Dòng ${index + 1} thiếu tài liệu Tiptap.` }, 400);
    }
    const identity = row.id || `${contentType}/${row.entry.slug}/${locale}`;
    if (identities.has(identity)) return json(request, { error: `Dòng ${index + 1} bị trùng định danh trong tệp.` }, 400);
    identities.add(identity);
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const job = await client.query(
      `INSERT INTO public.portfolio_import_jobs (actor_user_id,source_format,content_type,status,row_count)
       VALUES ($1,$2,$3,'confirmed',$4) RETURNING import_id`,
      [userId, sourceFormat, contentType, rows.length],
    );
    const jobId = String(job.rows[0].import_id);
    const saved: Record<string, unknown>[] = [];
    for (const [index, row] of rows.entries()) {
      const bodyMarkdown = row.entry.bodyDocument
        ? documentMarkdown(row.entry.bodyDocument)
        : row.entry.bodyMarkdown || '';
      let contentId: string;
      let entryId: string;
      let version = 1;
      let oldPublishedSlug: string | null = null;
      if (row.id) {
        const current = await client.query(
          `SELECT version, content_id AS "contentId", content_type AS "contentType", locale,
                  published_slug AS "publishedSlug"
             FROM public.portfolio_content_entries WHERE entry_id=$1 FOR UPDATE`,
          [row.id],
        );
        if (!current.rowCount || current.rows[0].contentType !== contentType || current.rows[0].locale !== locale) {
          const error = Object.assign(new Error(`Dòng ${index + 1}: bản ghi không tồn tại hoặc không thuộc phân hệ/ngôn ngữ đã chọn.`), { code: 'PORTFOLIO_IMPORT_INVALID' });
          throw error;
        }
        if (Number(current.rows[0].version) !== row.expectedVersion) {
          const error = Object.assign(new Error(`Dòng ${index + 1}: dữ liệu đã thay đổi sau khi xuất. Tải bảng mới rồi nhập lại.`), { code: 'PORTFOLIO_VERSION_CONFLICT' });
          throw error;
        }
        entryId = row.id;
        contentId = current.rows[0].contentId as string;
        oldPublishedSlug = current.rows[0].publishedSlug as string | null;
        version = Number(current.rows[0].version) + 1;
        const result = await client.query(
          `UPDATE public.portfolio_content_entries SET
             slug=$2,payload=$3::jsonb,body_markdown=$4,body_document=$5::jsonb,body_format=$6,
             published_slug=CASE WHEN $7='published' THEN $2 ELSE published_slug END,
             status=$7,sort_order=$8,version=version+1,updated_by=$9,updated_at=now(),
             deleted_at=CASE WHEN $7='archived' THEN COALESCE(deleted_at,now()) ELSE NULL END,
             deleted_by=CASE WHEN $7='archived' THEN $9 ELSE NULL END,
             published_at=CASE WHEN $7='published' THEN COALESCE(published_at,now()) ELSE published_at END,
             published_payload=CASE WHEN $7='published' THEN $3::jsonb ELSE published_payload END,
             published_body_markdown=CASE WHEN $7='published' THEN $4 ELSE published_body_markdown END,
             published_body_document=CASE WHEN $7='published' THEN $5::jsonb ELSE published_body_document END,
             published_body_format=CASE WHEN $7='published' THEN $6 ELSE published_body_format END,
             published_version=CASE WHEN $7='published' THEN version+1 ELSE published_version END,
             published_sort_order=CASE WHEN $7='published' THEN $8 ELSE published_sort_order END
           WHERE entry_id=$1 RETURNING ${entryColumns}`,
          [entryId, row.entry.slug, JSON.stringify(row.entry.payload), bodyMarkdown,
            row.entry.bodyDocument ? JSON.stringify(row.entry.bodyDocument) : null,
            row.entry.bodyFormat, row.entry.status, row.entry.sortOrder, userId],
        );
        const entry = result.rows[0];
        if (row.entry.status === 'published' && oldPublishedSlug !== row.entry.slug) {
          if (locale === 'vi') {
            await client.query(
              'UPDATE public.portfolio_content_items SET original_slug=$2,updated_at=now() WHERE content_id=$1',
              [contentId, row.entry.slug],
            );
          }
          if (oldPublishedSlug) {
            await client.query(
              `INSERT INTO public.portfolio_route_redirects (source_path,locale,destination_path,content_id)
               VALUES ($1,$2,$3,$4) ON CONFLICT (source_path) DO UPDATE SET
               locale=EXCLUDED.locale,destination_path=EXCLUDED.destination_path,content_id=EXCLUDED.content_id`,
              [publicRoute(contentType, oldPublishedSlug, locale), locale,
                publicRoute(contentType, row.entry.slug, locale), contentId],
            );
          }
        }
        await client.query(
          `INSERT INTO public.portfolio_content_revisions
            (entry_id,version,payload,body_markdown,body_document,body_format,status,created_by)
           VALUES ($1,$2,$3::jsonb,$4,$5::jsonb,$6,$7,$8)`,
          [entryId, version, JSON.stringify(row.entry.payload), bodyMarkdown,
            row.entry.bodyDocument ? JSON.stringify(row.entry.bodyDocument) : null,
            row.entry.bodyFormat, row.entry.status, userId],
        );
        await syncRelationships(client, contentId, contentType, locale, row.entry.payload);
        await recordAdminAction(client, userId, 'content-bulk-import', entry, `Imported ${sourceFormat} row ${index + 1}`);
        saved.push(entry);
      } else {
        const item = await client.query(
          `INSERT INTO public.portfolio_content_items (content_type,original_slug)
           VALUES ($1,$2) ON CONFLICT (content_type,original_slug) DO UPDATE SET updated_at=now()
           RETURNING content_id`,
          [contentType, row.entry.slug],
        );
        contentId = item.rows[0].content_id as string;
        entryId = `${contentType}/${row.entry.slug}/${locale}`;
        const result = await client.query(
          `INSERT INTO public.portfolio_content_entries (
             entry_id,content_id,content_type,slug,locale,payload,body_markdown,body_document,body_format,
             status,version,sort_order,deleted_at,deleted_by,published_at,created_by,updated_by,published_slug,
             published_payload,published_body_markdown,published_body_document,published_body_format,
             published_version,published_sort_order
           ) VALUES (
             $1,$2,$3,$4,$5,$6::jsonb,$7,$8::jsonb,$9,$10,1,$11,
             CASE WHEN $10='archived' THEN now() ELSE NULL END,
             CASE WHEN $10='archived' THEN $12 ELSE NULL END,
             CASE WHEN $10='published' THEN now() ELSE NULL END,$12,$12,
             CASE WHEN $10='published' THEN $4 ELSE NULL END,
             CASE WHEN $10='published' THEN $6::jsonb ELSE NULL END,
             CASE WHEN $10='published' THEN $7 ELSE NULL END,
             CASE WHEN $10='published' THEN $8::jsonb ELSE NULL END,
             CASE WHEN $10='published' THEN $9 ELSE NULL END,
             CASE WHEN $10='published' THEN 1 ELSE NULL END,
             CASE WHEN $10='published' THEN $11 ELSE NULL END
           ) RETURNING ${entryColumns}`,
          [entryId, contentId, contentType, row.entry.slug, locale, JSON.stringify(row.entry.payload), bodyMarkdown,
            row.entry.bodyDocument ? JSON.stringify(row.entry.bodyDocument) : null, row.entry.bodyFormat,
            row.entry.status, row.entry.sortOrder, userId],
        );
        const entry = result.rows[0];
        await client.query(
          `INSERT INTO public.portfolio_content_revisions
            (entry_id,version,payload,body_markdown,body_document,body_format,status,created_by)
           VALUES ($1,1,$2::jsonb,$3,$4::jsonb,$5,$6,$7)`,
          [entryId, JSON.stringify(row.entry.payload), bodyMarkdown,
            row.entry.bodyDocument ? JSON.stringify(row.entry.bodyDocument) : null,
            row.entry.bodyFormat, row.entry.status, userId],
        );
        await syncRelationships(client, contentId, contentType, locale, row.entry.payload);
        await recordAdminAction(client, userId, 'content-bulk-import', entry, `Imported ${sourceFormat} row ${index + 1}`);
        saved.push(entry);
      }
    }
    await client.query(
      `UPDATE public.portfolio_import_jobs SET status='completed',result=$2::jsonb,completed_at=now()
       WHERE import_id=$1`,
      [jobId, JSON.stringify({ imported: saved.length })],
    );
    await client.query('COMMIT');
    return json(request, { imported: saved.length, entries: saved });
  } catch (error) {
    await client.query('ROLLBACK');
    const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
    if (code === 'PORTFOLIO_VERSION_CONFLICT') return json(request, { error: error instanceof Error ? error.message : 'Dữ liệu đã thay đổi.' }, 409);
    if (code === 'PORTFOLIO_IMPORT_INVALID') return json(request, { error: error instanceof Error ? error.message : 'Dòng nhập không hợp lệ.' }, 400);
    if (code === '23505') return json(request, { error: 'Tệp nhập có slug đã tồn tại hoặc bị trùng. Chưa có dòng nào được ghi.' }, 409);
    throw error;
  } finally {
    client.release();
  }
}

async function archiveCmsEntry(request: Request, id: string, restore: boolean): Promise<Response> {
  const userId = await requireAdmin(request);
  if (isResponse(userId)) return userId;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query(
      `UPDATE public.portfolio_content_entries SET
        deleted_at=${restore ? 'NULL' : 'now()'}, deleted_by=${restore ? 'NULL' : '$2'},
        status=${restore ? "CASE WHEN status='archived' THEN 'draft' ELSE status END" : "'archived'"},
        version=version+1, updated_by=$2, updated_at=now()
       WHERE entry_id=$1 AND deleted_at IS ${restore ? 'NOT NULL' : 'NULL'}
       RETURNING ${entryColumns}`,
      [id, userId],
    );
    if (!result.rowCount) {
      await client.query('ROLLBACK');
      return json(request, { error: 'Không tìm thấy mục hoặc trạng thái đã thay đổi.' }, 404);
    }
    const entry = result.rows[0];
    await client.query(
      `INSERT INTO public.portfolio_content_revisions (
        entry_id, version, payload, body_markdown, body_document, body_format, status, created_by
      ) SELECT entry_id, version, payload, body_markdown, body_document, body_format, status, $2
        FROM public.portfolio_content_entries WHERE entry_id=$1`,
      [id, userId],
    );
    await recordAdminAction(client, userId, restore ? 'content-restored' : 'content-archived', entry,
      restore ? 'Restored a content locale entry' : 'Archived a content locale entry');
    await client.query('COMMIT');
    return json(request, entry);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function listRevisions(request: Request, id: string): Promise<Response> {
  const userId = await requireAdmin(request);
  if (isResponse(userId)) return userId;
  const result = await pool.query(
    `SELECT revision_id AS "revisionId", entry_id AS "entryId", version, payload,
      body_markdown AS "bodyMarkdown", body_document AS "bodyDocument", body_format AS "bodyFormat",
      status, created_at AS "createdAt"
     FROM public.portfolio_content_revisions WHERE entry_id=$1 ORDER BY version DESC LIMIT 50`,
    [id],
  );
  return json(request, result.rows);
}

async function restoreRevision(request: Request, id: string, revisionVersion: number): Promise<Response> {
  const userId = await requireAdmin(request);
  if (isResponse(userId)) return userId;
  const parsed = revisionRestoreSchema.safeParse({ version: revisionVersion });
  if (!parsed.success) return json(request, { error: 'Phiên bản cần khôi phục không hợp lệ.' }, 400);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const current = await client.query(
      'SELECT version, content_id AS "contentId", content_type AS "contentType", locale FROM public.portfolio_content_entries WHERE entry_id=$1 FOR UPDATE',
      [id],
    );
    if (!current.rowCount) {
      await client.query('ROLLBACK');
      return json(request, { error: 'Không tìm thấy nội dung.' }, 404);
    }
    const revision = await client.query(
      'SELECT payload, body_markdown, body_document, body_format, status FROM public.portfolio_content_revisions WHERE entry_id=$1 AND version=$2',
      [id, parsed.data.version],
    );
    if (!revision.rowCount) {
      await client.query('ROLLBACK');
      return json(request, { error: 'Không tìm thấy phiên bản cần khôi phục.' }, 404);
    }
    const snapshot = revision.rows[0];
    const result = await client.query(
      `UPDATE public.portfolio_content_entries SET payload=$2::jsonb, body_markdown=$3,
        body_document=$4::jsonb, body_format=$5, status=$6, version=version+1,
        deleted_at=NULL, deleted_by=NULL, updated_by=$7, updated_at=now()
       WHERE entry_id=$1 RETURNING ${entryColumns}`,
      [id, JSON.stringify(snapshot.payload), snapshot.body_markdown,
        snapshot.body_document ? JSON.stringify(snapshot.body_document) : null,
        snapshot.body_format, snapshot.status === 'archived' ? 'draft' : snapshot.status, userId],
    );
    const entry = result.rows[0];
    await client.query(
      `INSERT INTO public.portfolio_content_revisions (
        entry_id, version, payload, body_markdown, body_document, body_format, status, created_by
      ) VALUES ($1,$2,$3::jsonb,$4,$5::jsonb,$6,$7,$8)`,
      [id, entry.version, JSON.stringify(entry.payload), entry.bodyMarkdown,
        entry.bodyDocument ? JSON.stringify(entry.bodyDocument) : null,
        entry.bodyFormat, entry.status, userId],
    );
    await syncRelationships(client, current.rows[0].contentId as string, current.rows[0].contentType as string,
      current.rows[0].locale as string, entry.payload as Record<string, unknown>);
    await recordAdminAction(client, userId, 'content-revision-restored', entry, 'Restored a content revision');
    await client.query('COMMIT');
    return json(request, entry);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function publicSnapshot(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const localeParsed = localeSchema.safeParse(url.searchParams.get('locale') || 'vi');
  if (!localeParsed.success) return json(request, { error: 'Ngôn ngữ không hợp lệ.' }, 400);
  const type = url.searchParams.get('type');
  if (type && !safeContentType(type)) return json(request, { error: 'Loại nội dung không hợp lệ.' }, 400);
  const values: unknown[] = [localeParsed.data];
  const typeFilter = type ? (values.push(type), ' AND content_type=$2') : '';
  const result = await publicPool.query(
    `SELECT entry_id AS id, content_id AS "contentId", content_type AS "contentType",
        COALESCE(published_slug, slug) AS slug, locale,
        published_payload AS payload,
        COALESCE(published_body_markdown, '') AS "bodyMarkdown",
        published_body_document AS "bodyDocument",
        COALESCE(published_body_format, 'markdown') AS "bodyFormat",
        'published'::text AS status,
        COALESCE(published_version, version) AS version,
        COALESCE(published_sort_order, sort_order) AS "sortOrder",
        deleted_at AS "deletedAt", created_at AS "createdAt", updated_at AS "updatedAt"
      FROM public.portfolio_content_entries
      WHERE (locale=$1 OR (content_type IN ('evidence','repositories','ubuntu-guides') AND locale='vi'))
        AND published_payload IS NOT NULL AND deleted_at IS NULL${typeFilter}
      ORDER BY content_type, COALESCE(published_sort_order, sort_order), COALESCE(published_slug, slug)`,
    values,
  );
  const redirectResult = await publicPool.query(
    `SELECT source_path AS "sourcePath", destination_path AS "destinationPath"
      FROM public.portfolio_route_redirects WHERE locale=$1 ORDER BY created_at DESC`,
    [localeParsed.data],
  );
  return json(request, { locale: localeParsed.data, entries: result.rows, redirects: redirectResult.rows });
}

async function requestPublication(request: Request): Promise<Response> {
  const userId = await requireAdmin(request);
  if (isResponse(userId)) return userId;
  const publicationId = randomUUID();
  const result = await pool.query(
    `INSERT INTO public.portfolio_publications (publication_id, status, message, requested_by)
      VALUES ($1,'succeeded','Nội dung đã được xuất bản trực tiếp từ Neon.',$2)
      RETURNING ${publicationColumns()}`,
    [publicationId, userId],
  );
  return json(request, { ...result.rows[0], publicationId, status: 'succeeded', message: 'Nội dung đã được xuất bản trực tiếp từ Neon.' });
}

async function listPublications(request: Request): Promise<Response> {
  const userId = await requireAdmin(request);
  if (isResponse(userId)) return userId;
  const result = await pool.query(
    'SELECT ' + publicationColumns() + ' FROM public.portfolio_publications ORDER BY created_at DESC LIMIT 30',
  );
  return json(request, result.rows);
}

function validImage(bytes: Uint8Array, contentType: string): boolean {
  const starts = (...values: number[]) => values.every((value, index) => bytes[index] === value);
  if (contentType === 'image/png') return starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
  if (contentType === 'image/jpeg') return starts(0xff, 0xd8, 0xff);
  if (contentType === 'image/webp') return starts(0x52, 0x49, 0x46, 0x46) &&
    String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP';
  if (contentType === 'image/avif') return String.fromCharCode(...bytes.slice(4, 12)).includes('ftypavif') ||
    String.fromCharCode(...bytes.slice(4, 12)).includes('ftypavis');
  return false;
}

async function listMedia(request: Request): Promise<Response> {
  const userId = await requireAdmin(request);
  if (isResponse(userId)) return userId;
  const includeDeleted = new URL(request.url).searchParams.get('includeDeleted') === 'true';
  const result = await pool.query(
    `SELECT media_id AS id, object_key AS "objectKey", public_url AS "publicUrl", mime_type AS "mimeType",
      byte_size AS "byteSize", width, height, alt_text AS "altText", credit, created_at AS "createdAt",
      deleted_at AS "deletedAt" FROM public.portfolio_media_assets` +
      (includeDeleted ? '' : ' WHERE deleted_at IS NULL') + ' ORDER BY created_at DESC LIMIT 200',
  );
  return json(request, result.rows);
}

async function uploadMedia(request: Request): Promise<Response> {
  const userId = await requireAdmin(request);
  if (isResponse(userId)) return userId;
  if (!storage || !storageEndpoint) {
    return json(request, { error: 'Object Storage chưa được cấu hình cho Function portfolioapi.' }, 503);
  }
  const form = await request.formData();
  const file = form.get('file');
  const metadata = mediaMetadataSchema.safeParse({ altText: form.get('altText'), credit: form.get('credit') || '' });
  if (!(file instanceof File) || !metadata.success) {
    return json(request, { error: 'Chọn ảnh và nhập văn bản thay thế.' }, 400);
  }
  if (file.size < 1 || file.size > 10 * 1024 * 1024) {
    return json(request, { error: 'Ảnh phải nhỏ hơn hoặc bằng 10 MB.' }, 413);
  }
  const allowedTypes = new Set(['image/avif', 'image/jpeg', 'image/png', 'image/webp']);
  if (!allowedTypes.has(file.type)) return json(request, { error: 'Chỉ hỗ trợ AVIF, JPEG, PNG hoặc WebP.' }, 415);
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!validImage(bytes, file.type)) return json(request, { error: 'Định dạng ảnh không khớp với nội dung tệp.' }, 415);
  const extension = ({ 'image/avif': 'avif', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as const)[
    file.type as 'image/avif' | 'image/jpeg' | 'image/png' | 'image/webp'
  ];
  const id = randomUUID();
  const key = 'media/' + id + '.' + extension;
  try {
    await storage.send(new PutObjectCommand({
      Bucket: mediaBucket,
      Key: key,
      Body: bytes,
      ContentLength: bytes.byteLength,
      ContentType: file.type,
      CacheControl: 'public, max-age=31536000, immutable',
    }));
    const publicUrl = storageEndpoint.replace(/\/$/, '') + '/' + mediaBucket + '/' + key;
    const result = await pool.query(
      `INSERT INTO public.portfolio_media_assets (
        media_id, object_key, public_url, mime_type, byte_size, alt_text, credit, created_by
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
      RETURNING media_id AS id, object_key AS "objectKey", public_url AS "publicUrl", mime_type AS "mimeType",
        byte_size AS "byteSize", width, height, alt_text AS "altText", credit, created_at AS "createdAt", deleted_at AS "deletedAt"`,
      [id, key, publicUrl, file.type, bytes.byteLength, metadata.data.altText, metadata.data.credit || null, userId],
    );
    return json(request, result.rows[0], 201);
  } catch (error) {
    await storage.send(new DeleteObjectCommand({ Bucket: mediaBucket, Key: key })).catch(() => undefined);
    throw error;
  }
}

async function deleteMedia(request: Request, id: string): Promise<Response> {
  const userId = await requireAdmin(request);
  if (isResponse(userId)) return userId;
  const result = await pool.query(
    `UPDATE public.portfolio_media_assets SET deleted_at=now(),deleted_by=$2
      WHERE media_id=$1 AND deleted_at IS NULL RETURNING media_id AS id`,
    [id, userId],
  );
  return result.rowCount ? json(request, result.rows[0]) : json(request, { error: 'Không tìm thấy ảnh.' }, 404);
}

async function publishEntry(request: Request, id: string): Promise<Response> {
  const userId = await requireAdmin(request);
  if (isResponse(userId)) return userId;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const current = await client.query(
      `SELECT content_id AS "contentId", content_type AS "contentType", locale,
              published_slug AS "publishedSlug"
         FROM public.portfolio_content_entries
        WHERE entry_id=$1 AND deleted_at IS NULL FOR UPDATE`,
      [id],
    );
    if (!current.rowCount) {
      await client.query('ROLLBACK');
      return json(request, { error: 'Không tìm thấy nội dung đang hoạt động.' }, 404);
    }
    const result = await client.query(
      `UPDATE public.portfolio_content_entries SET status='published', published_at=now(),
        published_slug=slug,
        published_payload=payload, published_body_markdown=body_markdown,
        published_body_document=body_document, published_body_format=body_format,
        published_version=version+1, published_sort_order=sort_order,
        version=version+1, updated_by=$2, updated_at=now()
       WHERE entry_id=$1 AND deleted_at IS NULL RETURNING ${entryColumns}`,
      [id, userId],
    );
    if (!result.rowCount) {
      await client.query('ROLLBACK');
      return json(request, { error: 'Không tìm thấy nội dung đang hoạt động.' }, 404);
    }
    const entry = result.rows[0];
    const oldPublishedSlug = current.rows[0].publishedSlug as string | null;
    const contentId = current.rows[0].contentId as string;
    const contentType = current.rows[0].contentType as string;
    const locale = current.rows[0].locale as string;
    if (oldPublishedSlug !== entry.slug) {
      if (locale === 'vi') {
        await client.query(
          'UPDATE public.portfolio_content_items SET original_slug=$2,updated_at=now() WHERE content_id=$1',
          [contentId, entry.slug],
        );
      }
      if (oldPublishedSlug) {
        await client.query(
          `INSERT INTO public.portfolio_route_redirects (source_path,locale,destination_path,content_id)
           VALUES ($1,$2,$3,$4) ON CONFLICT (source_path) DO UPDATE SET
           locale=EXCLUDED.locale,destination_path=EXCLUDED.destination_path,content_id=EXCLUDED.content_id`,
          [publicRoute(contentType, oldPublishedSlug, locale), locale,
            publicRoute(contentType, entry.slug as string, locale), contentId],
        );
      }
    }
    await client.query(
      `INSERT INTO public.portfolio_content_revisions (
        entry_id, version, payload, body_markdown, body_document, body_format, status, created_by
      ) VALUES ($1,$2,$3::jsonb,$4,$5::jsonb,$6,$7,$8)`,
      [id, entry.version, JSON.stringify(entry.payload), entry.bodyMarkdown,
        entry.bodyDocument ? JSON.stringify(entry.bodyDocument) : null,
        entry.bodyFormat, entry.status, userId],
    );
    await recordAdminAction(client, userId, 'content-published', entry, 'Published a content locale entry');
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23505') {
      return json(request, { error: 'Đường dẫn đã xuất bản đang được nội dung khác sử dụng.' }, 409);
    }
    throw error;
  } finally {
    client.release();
  }
  return requestPublication(request);
}

export default {
  async fetch(request: Request): Promise<Response> {
    const origin = request.headers.get('origin');
    if (origin && !allowedOrigins.has(origin)) return json(request, { error: 'Origin is not allowed.' }, 403);
    if (request.method === 'OPTIONS') return corsPreflight(request);

    try {
      const url = new URL(request.url);
      const parts = url.pathname.split('/').filter(Boolean);
      if (request.method === 'GET' && parts.length === 1 && parts[0] === 'snapshot') {
        return publicSnapshot(request);
      }
      if (parts[0] === 'content') {
        if (parts.length === 1 && request.method === 'GET') return listCmsEntries(request);
        if (parts.length === 1 && request.method === 'POST') return createCmsEntry(request);
        if (parts.length === 2 && parts[1] === 'import' && request.method === 'POST') return importCmsEntries(request);
        const id = parts.length >= 2 ? encodedEntryId(parts[1]) : null;
        if (!id) return json(request, { error: 'Đường dẫn nội dung không hợp lệ.' }, 400);
        if (parts.length === 2 && request.method === 'GET') return getCmsEntry(request, id);
        if (parts.length === 2 && request.method === 'PUT') return updateCmsEntry(request, id);
        if (parts.length === 2 && request.method === 'DELETE') return archiveCmsEntry(request, id, false);
        if (parts.length === 3 && parts[2] === 'restore' && request.method === 'POST') return archiveCmsEntry(request, id, true);
        if (parts.length === 3 && parts[2] === 'publish' && request.method === 'POST') return publishEntry(request, id);
        if (parts.length === 3 && parts[2] === 'revisions' && request.method === 'GET') return listRevisions(request, id);
        if (parts.length === 5 && parts[2] === 'revisions' && parts[4] === 'restore' && request.method === 'POST') {
          const revisionVersion = Number(parts[3]);
          if (!Number.isInteger(revisionVersion) || revisionVersion < 1) {
            return json(request, { error: 'Phiên bản cần khôi phục không hợp lệ.' }, 400);
          }
          return restoreRevision(request, id, revisionVersion);
        }
        return json(request, { error: 'Method not allowed.' }, 405);
      }
      if (parts.length === 1 && parts[0] === 'publications' && request.method === 'GET') return listPublications(request);
      if (parts.length === 1 && parts[0] === 'publish' && request.method === 'POST') return requestPublication(request);
      if (parts[0] === 'media') {
        if (parts.length === 1 && request.method === 'GET') return listMedia(request);
        if (parts.length === 1 && request.method === 'POST') return uploadMedia(request);
        if (parts.length === 2 && request.method === 'DELETE' && /^[a-f0-9-]{36}$/i.test(parts[1])) {
          return deleteMedia(request, parts[1]);
        }
        return json(request, { error: 'Method not allowed.' }, 405);
      }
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
