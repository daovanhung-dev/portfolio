import { readFile, readdir } from 'node:fs/promises';
import matter from 'gray-matter';
import pg from 'pg';

const { Pool } = pg;
const migrations = [
  ['0001_portfolio_content', new URL('../db/migrations/0001_portfolio_content.sql', import.meta.url)],
  ['0002_minimal_content', new URL('../db/migrations/0002_minimal_content.sql', import.meta.url)],
  ['0003_portfolio_cms', new URL('../db/migrations/0003_portfolio_cms.sql', import.meta.url)],
  ['0004_portfolio_initial_revisions', new URL('../db/migrations/0004_portfolio_initial_revisions.sql', import.meta.url)],
  ['0005_portfolio_full_content_cms', new URL('../db/migrations/0005_portfolio_full_content_cms.sql', import.meta.url)],
  ['0006_dynamic_content_security', new URL('../db/migrations/0006_dynamic_content_security.sql', import.meta.url)],
  ['0007_published_content_slug', new URL('../db/migrations/0007_published_content_slug.sql', import.meta.url)],
];
const labsDirectory = new URL('../src/content/labs/', import.meta.url);
const capabilitiesDirectory = new URL('../src/content/capabilities/', import.meta.url);
const legacyLabPath = new URL('../docs/source/LAB_01_BAO_CAO_CHAN_DOAN_SERVER_MAT_KET_NOI.md', import.meta.url);
const connectionString = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;

if (!connectionString) throw new Error('DATABASE_URL_UNPOOLED or DATABASE_URL is required.');

const pool = new Pool({ connectionString, max: 1, connectionTimeoutMillis: 15_000 });

async function readEntries(directory) {
  const names = (await readdir(directory).catch((error) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  })).filter((name) => name.endsWith('.mdx')).sort();
  return Promise.all(names.map(async (name, index) => {
    const source = await readFile(new URL(name, directory), 'utf8');
    const parsed = matter(source);
    return { data: parsed.data, body: parsed.content.trim(), sortOrder: index };
  }));
}

try {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      'CREATE TABLE IF NOT EXISTS public.portfolio_schema_migrations (id text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())',
    );
    for (const [migrationId, migrationPath] of migrations) {
      const applied = await client.query(
        'SELECT id FROM public.portfolio_schema_migrations WHERE id = $1',
        [migrationId],
      );
      if (applied.rowCount === 0) {
        await client.query(await readFile(migrationPath, 'utf8'));
        await client.query('INSERT INTO public.portfolio_schema_migrations (id) VALUES ($1) ON CONFLICT (id) DO NOTHING', [migrationId]);
      }
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }

  const labSource = await readFile(legacyLabPath, 'utf8');
  const labParsed = matter(labSource);
  const labs = [{
    data: labParsed.data,
    body: labParsed.content.trim(),
    sortOrder: 0,
  }, ...await readEntries(labsDirectory)];
  const capabilities = await readEntries(capabilitiesDirectory);

  const seedClient = await pool.connect();
  try {
    await seedClient.query('BEGIN');
    for (const lab of labs) {
      await seedClient.query(
        'INSERT INTO public.portfolio_labs (id, title, description, topics, evidence_ids, state, limitations, body_markdown, sort_order) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (id) DO NOTHING',
        [
          lab.data.id,
          lab.data.title,
          lab.data.description,
          lab.data.topics,
          lab.data.evidenceIds,
          lab.data.state,
          lab.data.limitations,
          lab.body,
          lab.sortOrder,
        ],
      );
    }
    for (const capability of capabilities) {
      await seedClient.query(
        'INSERT INTO public.portfolio_capabilities (id, label, description, content, project_slugs, evidence_ids, state, sort_order) VALUES ($1,$2,$3,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING',
        [
          capability.data.id,
          capability.data.label,
          capability.body,
          capability.data.projectSlugs,
          capability.data.evidenceIds,
          capability.data.state,
          capability.sortOrder,
        ],
      );
    }
    await seedClient.query('COMMIT');
  } catch (error) {
    await seedClient.query('ROLLBACK');
    throw error;
  } finally {
    seedClient.release();
  }

  const [labCount, capabilityCount] = await Promise.all([
    pool.query('SELECT count(*)::int AS count FROM public.portfolio_labs WHERE deleted_at IS NULL'),
    pool.query('SELECT count(*)::int AS count FROM public.portfolio_capabilities WHERE deleted_at IS NULL'),
  ]);
  console.log('Portfolio content schema ready.');
  console.log('Active labs: ' + labCount.rows[0].count + '; active capabilities: ' + capabilityCount.rows[0].count + '.');
} finally {
  await pool.end();
}
