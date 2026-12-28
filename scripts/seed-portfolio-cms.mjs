import { readFile, readdir } from 'node:fs/promises';
import { basename } from 'node:path';
import matter from 'gray-matter';
import pg from 'pg';
import evidenceSource from '../src/data/evidence.json' with { type: 'json' };
import repositorySource from '../src/data/repositories.json' with { type: 'json' };
import ubuntuSource from '../src/data/ubuntuServerGuides.json' with { type: 'json' };
import siteCopySource from '../src/data/site-copy.json' with { type: 'json' };

const { Pool } = pg;
const syncSourceRelationships = process.argv.includes('--sync-source-relationships');
const sourceRelationshipFields = {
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
const migrationActor = 'portfolio-static-migration';
const root = new URL('../', import.meta.url);
const collectionFolders = {
  profile: 'src/content/profile',
  projects: 'src/content/projects',
  experiences: 'src/content/experiences',
  cases: 'src/content/cases',
  capabilities: 'src/content/capabilities',
  labs: 'src/content/labs',
  education: 'src/content/education',
  contact: 'src/content/contact',
};
const translationKeys = {
  profile: {
    roleEn: 'role', headlineEn: 'headline', supportingStatementEn: 'supportingStatement',
    availabilityEn: 'availability', summaryEn: 'summary', responsibilityStatementEn: 'responsibilityStatement',
    principlesEn: 'principles', workflowEn: 'workflow', focusAreasEn: 'focusAreas',
  },
  projects: {
    titleEn: 'title', categoryEn: 'category', roleEn: 'role', summaryEn: 'summary',
    executiveSummaryEn: 'executiveSummary', limitationsEn: 'limitations',
    stackEn: 'stack',
  },
  experiences: {
    organizationEn: 'organization', roleEn: 'role', summaryEn: 'summary', contributionsEn: 'contributions',
    technologiesEn: 'technologies',
  },
  cases: {
    titleEn: 'title', contextEn: 'context', roleEn: 'role', resultEn: 'result', verificationEn: 'verification',
    constraintsEn: 'constraints', approachEn: 'approach', limitationsEn: 'limitations', decisionsEn: 'decisions',
  },
  capabilities: { labelEn: 'label', summaryEn: 'summary' },
  labs: { titleEn: 'title', descriptionEn: 'description', limitationsEn: 'limitations' },
  education: { fieldEn: 'field', cohortEn: 'cohort', graduationEn: 'graduation' },
};
const labTranslations = {
  'server-connectivity-diagnostics': {
    title: 'Ubuntu Server connectivity diagnostics',
    description: 'A layered investigation of networking, SSH, firewall, NAT, Nginx, and filesystem symptoms using controlled checks and explicit evidence limits.',
    limitations: ['This is a learning note. The report describes observed evidence and does not claim that every server configuration has been tested.'],
  },
  'huong-dan-build-docker-image-va-trien-khai-len-server-qua-ssh': {
    title: 'Build a Docker image and deploy it over SSH',
    description: 'Package an application as a Docker image on a development machine, transfer it over SSH or SCP, start the container, and check the service without building source on the production host.',
    limitations: ['This is a procedural learning guide. The listed steps are not evidence of a production deployment.'],
  },
  'huong-dan-cap-nhat-ung-dung-sau-khi-trien-khai-docker': {
    title: 'Update an application after Docker deployment',
    description: 'Build and transfer a new image, replace the running container, and outline a rollback path that preserves existing data.',
    limitations: ['This is a procedural learning guide. The listed steps are not evidence of a production deployment.'],
  },
};

function entrySlug(file, data) {
  return typeof data.id === 'string' && data.id ? data.id : basename(file).replace(/\.[^.]+$/, '');
}

function checkPublicPayload(value, path = 'content') {
  if (Array.isArray(value)) {
    for (const [index, item] of value.entries()) checkPublicPayload(item, path + '[' + index + ']');
    return;
  }
  if (typeof value === 'object' && value !== null) {
    for (const [key, item] of Object.entries(value)) {
      if (/password|secret|token|credential|demoaccess|private.?note/i.test(key)) {
        throw new Error('Refusing to seed restricted field ' + path + '.' + key);
      }
      checkPublicPayload(item, path + '.' + key);
    }
  }
}

function translationPayload(type, data) {
  const payload = {};
  for (const [sourceKey, targetKey] of Object.entries(translationKeys[type] || {})) {
    if (data[sourceKey] !== undefined) payload[targetKey] = data[sourceKey];
  }
  if (type === 'projects') {
    for (const key of ['brandLogo', 'coverImage']) {
      if (data[key]) payload[key] = { ...data[key], alt: data[key].altEn || data[key].alt };
    }
    if (Array.isArray(data.gallery)) {
      payload.gallery = data.gallery.map((image) => ({
        ...image,
        alt: image.altEn || image.alt,
        caption: image.captionEn || image.caption,
      }));
    }
  }
  if (type === 'projects' && Array.isArray(data.featureProofs)) {
    payload.featureProofs = data.featureProofs.map((proof) => ({
      id: proof.id,
      label: proof.labelEn || proof.label,
      state: proof.state,
      limitation: proof.limitationEn || proof.limitation,
    }));
  }
  if (type === 'contact' && Array.isArray(data.links)) {
    payload.links = data.links.map((link) => ({
      ...link,
      label: link.labelEn || link.label,
    }));
  }
  return payload;
}

async function readEntries(type, directory) {
  const names = (await readdir(new URL(directory + '/', root)).catch((error) => {
    if (type === 'labs' && error.code === 'ENOENT') return [];
    throw error;
  })).filter((name) => name.endsWith('.mdx')).sort();
  const entries = [];
  for (const [index, file] of names.entries()) {
    const source = await readFile(new URL(directory + '/' + file, root), 'utf8');
    const parsed = matter(source);
    const slug = entrySlug(file, parsed.data);
    entries.push({
      contentType: type,
      slug,
      locale: 'vi',
      payload: parsed.data,
      bodyMarkdown: parsed.content.trim(),
      bodyFormat: 'legacy-mdx',
      status: 'published',
      sortOrder: Number(parsed.data.order) || index * 10,
    });
    const english = translationPayload(type, parsed.data);
    if (Object.keys(english).length) {
      entries.push({
        contentType: type,
        slug,
        locale: 'en',
        payload: english,
        bodyMarkdown: typeof parsed.data.bodyMarkdownEn === 'string' ? parsed.data.bodyMarkdownEn : '',
        bodyFormat: 'markdown',
        status: 'published',
        sortOrder: Number(parsed.data.order) || index * 10,
      });
    }
  }
  return entries;
}

const entries = [];
for (const [type, folder] of Object.entries(collectionFolders)) entries.push(...await readEntries(type, folder));
for (const [slug, payload] of Object.entries(labTranslations)) {
  entries.push({
    contentType: 'labs', slug, locale: 'en', payload,
    bodyMarkdown: '', bodyFormat: 'markdown', status: 'published', sortOrder: 10,
  });
}
const legacyLabPath = 'docs/source/LAB_01_BAO_CAO_CHAN_DOAN_SERVER_MAT_KET_NOI.md';
const legacyLabSource = await readFile(new URL(legacyLabPath, root), 'utf8');
const legacyLab = matter(legacyLabSource);
entries.push({
  contentType: 'labs', slug: String(legacyLab.data.id), locale: 'vi', payload: legacyLab.data,
  bodyMarkdown: legacyLab.content.trim(), bodyFormat: 'legacy-mdx', status: 'published', sortOrder: 0,
});
const runbookPath = 'docs/source/ubuntu-server-from-zero-to-production-v3.md';
const runbookSource = await readFile(new URL(runbookPath, root), 'utf8');
const runbook = matter(runbookSource);
entries.push({
  contentType: 'ubuntu-server', slug: 'ubuntu-server', locale: 'vi', payload: runbook.data,
  bodyMarkdown: runbook.content.trim(), bodyFormat: 'legacy-mdx', status: 'published', sortOrder: 0,
});
for (const [index, payload] of evidenceSource.entries()) {
  entries.push({ contentType: 'evidence', slug: payload.id, locale: 'vi', payload,
    bodyMarkdown: '', bodyFormat: 'markdown', status: 'published', sortOrder: index * 10 });
}
for (const [index, payload] of repositorySource.entries()) {
  entries.push({ contentType: 'repositories', slug: payload.id, locale: 'vi', payload,
    bodyMarkdown: '', bodyFormat: 'markdown', status: 'published', sortOrder: index * 10 });
}
for (const [index, section] of ubuntuSource.sections.entries()) {
  entries.push({ contentType: 'ubuntu-guides', slug: 'section-' + section.id, locale: 'vi',
    payload: { kind: 'section', ...section }, bodyMarkdown: '', bodyFormat: 'markdown', status: 'published', sortOrder: index * 10 });
}
for (const guide of ubuntuSource.guides) {
  entries.push({ contentType: 'ubuntu-guides', slug: guide.slug, locale: 'vi',
    payload: { kind: 'guide', ...guide }, bodyMarkdown: '', bodyFormat: 'markdown', status: 'published', sortOrder: guide.order * 10 });
}
for (const locale of ['vi', 'en']) {
  entries.push({ contentType: 'site-copy', slug: 'public-copy', locale,
    payload: { strings: siteCopySource[locale] }, bodyMarkdown: '', bodyFormat: 'markdown', status: 'published', sortOrder: 0 });
}
const sourceProfile = entries.find((entry) => entry.contentType === 'profile' && entry.locale === 'vi');
const navigationItems = [
  ['nav.about', '/about'], ['nav.experience', '/experience'], ['nav.projects', '/projects'],
  ['nav.skills', '/skills'], ['nav.cases', '/articles'], ['nav.labs', '/labs'], ['common.contact', '/contact'],
];
const homeSections = ['hero', 'projects', 'experience', 'expertise', 'articles']
  .map((id, order) => ({ id, order, visible: true }));
for (const locale of ['vi', 'en']) {
  const copy = siteCopySource[locale];
  entries.push({
    contentType: 'site-settings', slug: 'public-site', locale,
    payload: {
      name: copy['common.brand'],
      navigation: navigationItems.map(([key, href]) => ({ label: copy[key], href })),
      footer: { note: copy['footer.note'], contactText: copy['common.contact'], contactHref: 'contact' },
      branding: {
        name: copy['common.brand'],
        markFile: sourceProfile?.payload.brandImageFile || 'AVT2.jpg',
        faviconFile: 'favicon.svg',
      },
      seo: {
        siteName: copy['meta.siteName'],
        defaultDescription: copy['home.description'],
        socialImageFile: 'og-portfolio.png',
      },
      homeSections,
    },
    bodyMarkdown: '', bodyFormat: 'markdown', status: 'published', sortOrder: 0,
  });
}

for (const entry of entries) checkPublicPayload(entry.payload, entry.contentType + '/' + entry.slug + '/' + entry.locale);
if (process.argv.includes('--dry-run')) {
  const countByType = Object.fromEntries([...new Set(entries.map((entry) => entry.contentType))].sort()
    .map((type) => [type, entries.filter((entry) => entry.contentType === type).length]));
  console.log('CMS seed dry run passed: ' + entries.length + ' public-safe records across ' + Object.keys(countByType).length + ' content types.');
  console.log(JSON.stringify(countByType));
  process.exit(0);
}

const connectionString = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL_UNPOOLED or DATABASE_URL is required.');
const expectedBranch = 'br-flat-sky-bi67rotd';
if (process.env.NEON_BRANCH_ID && process.env.NEON_BRANCH_ID !== expectedBranch) {
  throw new Error('CMS seeding target branch does not match the reviewed portfolio production branch.');
}
const pool = new Pool({ connectionString, max: 1, connectionTimeoutMillis: 15_000 });
const viCopyKeys = Object.keys(siteCopySource.vi).sort();
const enCopyKeys = Object.keys(siteCopySource.en).sort();
if (JSON.stringify(viCopyKeys) !== JSON.stringify(enCopyKeys)) {
  throw new Error('Vietnamese and English public copy must have matching keys.');
}
let inserted = 0;
let preserved = 0;
let profileMediaDefaultsUpdated = 0;
let sourceRelationshipEntriesUpdated = 0;
let sourceRelationshipLinksReconciled = 0;
try {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const entry of entries) {
      const id = entry.contentType + '/' + entry.slug + '/' + entry.locale;
      const existing = await client.query(
        'SELECT entry_id FROM public.portfolio_content_entries WHERE entry_id=$1', [id],
      );
      if (existing.rowCount) { preserved += 1; continue; }
      const item = await client.query(
        `INSERT INTO public.portfolio_content_items (content_type,original_slug)
         VALUES ($1,$2) ON CONFLICT (content_type,original_slug) DO UPDATE SET updated_at=now()
         RETURNING content_id`,
        [entry.contentType, entry.slug],
      );
      const contentId = item.rows[0].content_id;
      const result = await client.query(
        `INSERT INTO public.portfolio_content_entries (
          entry_id,content_id,content_type,slug,published_slug,locale,payload,body_markdown,body_format,status,sort_order,
          published_payload,published_body_markdown,published_body_format,published_version,published_sort_order
        ) VALUES (
          $1,$2,$3,$4,CASE WHEN $9='published' THEN $4 ELSE NULL END,$5,$6::jsonb,$7,$8,$9,$10::integer,
          CASE WHEN $9='published' THEN $6::jsonb ELSE NULL END,
          CASE WHEN $9='published' THEN $7 ELSE NULL END,
          CASE WHEN $9='published' THEN $8 ELSE NULL END,
          CASE WHEN $9='published' THEN 1 ELSE NULL END,
          CASE WHEN $9='published' THEN $10::integer ELSE NULL END
        ) ON CONFLICT DO NOTHING RETURNING version`,
        [id, contentId, entry.contentType, entry.slug, entry.locale, JSON.stringify(entry.payload),
          entry.bodyMarkdown, entry.bodyFormat, entry.status, entry.sortOrder],
      );
      if (!result.rowCount) { preserved += 1; continue; }
      inserted += 1;
      await client.query(
        `INSERT INTO public.portfolio_content_revisions (
          entry_id,version,payload,body_markdown,body_format,status
        ) VALUES ($1,1,$2::jsonb,$3,$4,$5)`,
        [id, JSON.stringify(entry.payload), entry.bodyMarkdown, entry.bodyFormat, entry.status],
      );
    }
    const profileMedia = await client.query(
      `UPDATE public.portfolio_content_entries SET
        payload = payload || jsonb_build_object(
          'portraitFile', CASE WHEN jsonb_typeof(payload->'portraitFile')='string' THEN payload->'portraitFile' ELSE to_jsonb('AVT.jpg'::text) END,
          'brandImageFile', CASE WHEN jsonb_typeof(payload->'brandImageFile')='string' THEN payload->'brandImageFile' ELSE to_jsonb('AVT2.jpg'::text) END
        ),
        published_payload = CASE WHEN published_payload IS NULL THEN NULL ELSE published_payload || jsonb_build_object(
          'portraitFile', CASE WHEN jsonb_typeof(published_payload->'portraitFile')='string' THEN published_payload->'portraitFile' ELSE to_jsonb('AVT.jpg'::text) END,
          'brandImageFile', CASE WHEN jsonb_typeof(published_payload->'brandImageFile')='string' THEN published_payload->'brandImageFile' ELSE to_jsonb('AVT2.jpg'::text) END
        ) END,
        published_version = CASE WHEN published_payload IS NULL THEN published_version ELSE version + 1 END,
        version = version + 1,
        updated_at = now()
       WHERE entry_id='profile/profile/vi'
         AND (jsonb_typeof(payload->'portraitFile') IS DISTINCT FROM 'string'
           OR jsonb_typeof(payload->'brandImageFile') IS DISTINCT FROM 'string')
       RETURNING entry_id,version,payload,body_markdown,body_document,body_format,status`,
    );
    for (const profile of profileMedia.rows) {
      profileMediaDefaultsUpdated += 1;
      await client.query(
        `INSERT INTO public.portfolio_content_revisions (
          entry_id,version,payload,body_markdown,body_document,body_format,status
        ) VALUES ($1,$2,$3::jsonb,$4,$5::jsonb,$6,$7)`,
        [profile.entry_id, profile.version, JSON.stringify(profile.payload), profile.body_markdown,
          profile.body_document ? JSON.stringify(profile.body_document) : null,
          profile.body_format, profile.status],
      );
    }
    if (syncSourceRelationships) {
      for (const entry of entries) {
        if (entry.locale !== 'vi' || !sourceRelationshipFields[entry.contentType]) continue;
        const currentResult = await client.query(
          `SELECT entry_id,content_id,payload,published_payload,body_markdown,body_document,
            body_format,status,version,deleted_at
           FROM public.portfolio_content_entries WHERE entry_id=$1 FOR UPDATE`,
          [entry.contentType + '/' + entry.slug + '/' + entry.locale],
        );
        if (!currentResult.rowCount) {
          throw new Error('Cannot reconcile source relationships for missing entry ' + entry.contentType + '/' + entry.slug + '/' + entry.locale + '.');
        }
        const current = currentResult.rows[0];
        if (current.status !== 'published' || current.deleted_at) continue;
        const payload = { ...current.payload };
        const publishedPayload = current.published_payload ? { ...current.published_payload } : null;
        for (const [field] of sourceRelationshipFields[entry.contentType]) {
          const values = Array.isArray(entry.payload[field]) ? entry.payload[field].filter((value) => typeof value === 'string') : [];
          payload[field] = values;
          if (publishedPayload) publishedPayload[field] = values;
        }
        const changed = JSON.stringify(payload) !== JSON.stringify(current.payload)
          || (publishedPayload && JSON.stringify(publishedPayload) !== JSON.stringify(current.published_payload));
        if (changed) {
          const updated = await client.query(
            `UPDATE public.portfolio_content_entries SET
              payload=$2::jsonb,
              published_payload=CASE WHEN published_payload IS NULL THEN NULL ELSE $3::jsonb END,
              version=version+1,
              published_version=CASE WHEN published_payload IS NULL THEN published_version ELSE version+1 END,
              published_at=CASE WHEN published_payload IS NULL THEN published_at ELSE now() END,
              updated_by=$4,updated_at=now()
             WHERE entry_id=$1 AND status='published' AND deleted_at IS NULL
             RETURNING version`,
            [current.entry_id, JSON.stringify(payload), JSON.stringify(publishedPayload), migrationActor],
          );
          if (updated.rowCount !== 1) throw new Error('Entry changed during relationship reconciliation: ' + current.entry_id + '.');
          const nextVersion = updated.rows[0].version;
          await client.query(
            `INSERT INTO public.portfolio_content_revisions
              (entry_id,version,payload,body_markdown,body_document,body_format,status,created_by)
             VALUES ($1,$2,$3::jsonb,$4,$5::jsonb,$6,$7,$8)`,
            [current.entry_id, nextVersion, JSON.stringify(payload), current.body_markdown,
              current.body_document ? JSON.stringify(current.body_document) : null,
              current.body_format, current.status, migrationActor],
          );
          await client.query(
            `INSERT INTO public.portfolio_admin_audit_log
              (actor_user_id,action,content_id,content_type,locale,summary)
             VALUES ($1,'source-relationships-synced',$2,$3,$4,$5)`,
            [migrationActor, current.content_id, entry.contentType, entry.locale,
              'Reconciled relationship fields from the public portfolio source during CMS migration.'],
          );
          sourceRelationshipEntriesUpdated += 1;
        }
        await client.query('DELETE FROM public.portfolio_content_relations WHERE source_content_id=$1', [current.content_id]);
        for (const [field, targetType] of sourceRelationshipFields[entry.contentType]) {
          const slugs = Array.isArray(payload[field]) ? payload[field].filter((value) => typeof value === 'string') : [];
          if (!slugs.length) continue;
          const result = await client.query(
            `INSERT INTO public.portfolio_content_relations (source_content_id,target_content_id,relation_type)
             SELECT $1,target.content_id,$2
             FROM public.portfolio_content_items AS target
             JOIN public.portfolio_content_entries AS target_entry
               ON target_entry.content_id=target.content_id AND target_entry.content_type=target.content_type
             WHERE target.content_type=$3 AND target_entry.locale='vi' AND target_entry.slug=ANY($4::text[])
             ON CONFLICT DO NOTHING`,
            [current.content_id, field.replace(/[A-Z]/g, (letter) => '-' + letter.toLowerCase()), targetType, [...new Set(slugs)]],
          );
          if (result.rowCount !== new Set(slugs).size) {
            throw new Error('A source relationship target is missing for ' + current.entry_id + '.' + field + '.');
          }
          sourceRelationshipLinksReconciled += result.rowCount;
        }
      }
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  console.log('Portfolio CMS seed complete. New records: ' + inserted + '; existing records preserved: ' + preserved +
    '; profile media defaults added: ' + profileMediaDefaultsUpdated + '.');
  if (syncSourceRelationships) {
    console.log('Source relationship entries updated: ' + sourceRelationshipEntriesUpdated +
      '; relationship links reconciled: ' + sourceRelationshipLinksReconciled + '.');
  }
} finally {
  await pool.end();
}
