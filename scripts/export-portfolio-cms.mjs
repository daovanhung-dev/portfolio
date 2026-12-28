import { mkdir, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import matter from 'gray-matter';
import checkedInSiteCopy from '../src/data/site-copy.json' with { type: 'json' };
import { addCmsRouteAlias, createCmsRouteAliases, normalizeCmsRelationships } from './cms-route-aliases.mjs';
import { safeCmsMarkdown as safeMarkdown } from './cms-markdown.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const apiUrl = process.env.PORTFOLIO_CONTENT_API_URL ||
  'https://br-flat-sky-bi67rotd-portfolioapi.compute.c-5.ap-southeast-1.aws.neon.tech';
const contentFolders = {
  profile: 'src/content/profile',
  projects: 'src/content/projects',
  experiences: 'src/content/experiences',
  cases: 'src/content/cases',
  capabilities: 'src/content/capabilities',
  labs: 'src/content/labs',
  education: 'src/content/education',
  contact: 'src/content/contact',
  'ubuntu-server': 'docs/source',
};
const generatedContentTypes = new Set(['evidence', 'repositories', 'ubuntu-guides', 'site-copy']);
const supportedContentTypes = new Set([...Object.keys(contentFolders), ...generatedContentTypes]);
const translatedFields = {
  profile: {
    role: 'roleEn', headline: 'headlineEn', supportingStatement: 'supportingStatementEn',
    availability: 'availabilityEn', summary: 'summaryEn', responsibilityStatement: 'responsibilityStatementEn',
    principles: 'principlesEn', workflow: 'workflowEn', focusAreas: 'focusAreasEn',
  },
  projects: {
    title: 'titleEn', category: 'categoryEn', role: 'roleEn', summary: 'summaryEn',
    executiveSummary: 'executiveSummaryEn', limitations: 'limitationsEn', stack: 'stackEn',
  },
  experiences: {
    organization: 'organizationEn', role: 'roleEn', summary: 'summaryEn', contributions: 'contributionsEn',
    technologies: 'technologiesEn',
  },
  cases: {
    title: 'titleEn', context: 'contextEn', role: 'roleEn', result: 'resultEn', verification: 'verificationEn',
    constraints: 'constraintsEn', approach: 'approachEn', limitations: 'limitationsEn', decisions: 'decisionsEn',
  },
  capabilities: { label: 'labelEn', summary: 'summaryEn' },
  labs: { title: 'titleEn', description: 'descriptionEn', limitations: 'limitationsEn' },
  education: { institution: 'institutionEn', field: 'fieldEn', cohort: 'cohortEn', graduation: 'graduationEn' },
};
const idCollections = new Set(['projects', 'experiences', 'cases', 'capabilities', 'labs']);
const legacyLabFile = 'LAB_01_BAO_CAO_CHAN_DOAN_SERVER_MAT_KET_NOI.md';
const runbookFile = 'ubuntu-server-from-zero-to-production-v3.md';

function restrictedField(value) {
  if (Array.isArray(value)) return value.some(restrictedField);
  if (typeof value !== 'object' || value === null) return false;
  return Object.entries(value).some(([key, child]) =>
    /password|secret|token|credential|demoaccess|private.?note/i.test(key) || restrictedField(child));
}

function mergeEnglish(type, base, english) {
  const translated = translatedFields[type] || {};
  for (const [key, target] of Object.entries(translated)) {
    const value = english.payload[key] ?? english.payload[target];
    if (value !== undefined) base.payload[target] = value;
  }
  if (type === 'projects' && Array.isArray(english.payload.featureProofs)) {
    const byId = new Map((base.payload.featureProofs || []).map((proof) => [proof.id, proof]));
    for (const proof of english.payload.featureProofs) {
      if (!proof || typeof proof.id !== 'string') continue;
      const target = byId.get(proof.id);
      if (!target) continue;
      if (typeof proof.label === 'string') target.labelEn = proof.label;
      if (typeof proof.limitation === 'string') target.limitationEn = proof.limitation;
    }
  }
  if (type === 'projects') {
    for (const key of ['brandLogo', 'coverImage']) {
      const translatedImage = english.payload[key];
      if (typeof translatedImage === 'object' && translatedImage !== null && typeof translatedImage.alt === 'string') {
        base.payload[key] = { ...base.payload[key], altEn: translatedImage.alt };
      }
    }
    if (Array.isArray(english.payload.gallery) && Array.isArray(base.payload.gallery)) {
      base.payload.gallery = base.payload.gallery.map((image, index) => {
        const translatedImage = english.payload.gallery[index];
        if (typeof translatedImage !== 'object' || translatedImage === null) return image;
        return {
          ...image,
          ...(typeof translatedImage.alt === 'string' ? { altEn: translatedImage.alt } : {}),
          ...(typeof translatedImage.caption === 'string' ? { captionEn: translatedImage.caption } : {}),
        };
      });
    }
  }
  if (type === 'contact' && Array.isArray(english.payload.links) && Array.isArray(base.payload.links)) {
    base.payload.links = base.payload.links.map((link, index) => {
      const translatedLink = english.payload.links[index];
      return typeof translatedLink === 'object' && translatedLink !== null && typeof translatedLink.label === 'string'
        ? { ...link, labelEn: translatedLink.label }
        : link;
    });
  }
  if (english.bodyMarkdown) base.payload.bodyMarkdownEn = safeMarkdown(english.bodyMarkdown);
}

function safeEntry(entry, expectedLocale) {
  const sharedReference = expectedLocale === 'en' && entry.locale === 'vi' &&
    ['evidence', 'repositories', 'ubuntu-guides'].includes(entry.contentType);
  if ((entry.locale !== expectedLocale && !sharedReference) || !supportedContentTypes.has(entry.contentType) || typeof entry.slug !== 'string' ||
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(entry.slug)) {
    throw new Error('CMS returned an unsupported ' + expectedLocale + ' entry.');
  }
  if (restrictedField(entry.payload)) throw new Error('CMS contains a restricted field; export stopped.');
}

async function addLegacyProjectRouteAliases(aliases, publishedEntries) {
  const publishedProjects = publishedEntries.filter((entry) => entry.contentType === 'projects');
  const directory = join(root, contentFolders.projects);
  const files = (await readdir(directory)).filter((filename) => filename.endsWith('.mdx'));

  for (const filename of files) {
    const source = matter(await readFile(join(directory, filename), 'utf8'));
    const repositoryIds = source.data.repositoryIds;
    if (!Array.isArray(repositoryIds) || !repositoryIds.length) continue;
    const matches = publishedProjects.filter((entry) =>
      Array.isArray(entry.payload.repositoryIds) &&
      entry.payload.repositoryIds.some((repositoryId) => repositoryIds.includes(repositoryId)));
    if (matches.length > 1) {
      throw new Error('CMS export cannot resolve the legacy project route for ' + filename + '.');
    }
    if (matches.length === 1) {
      const currentSlug = matches[0].slug;
      addCmsRouteAlias(aliases, 'projects', filename.slice(0, -4), currentSlug);
      addCmsRouteAlias(aliases, 'projects', source.data.id, currentSlug);
    }
  }
}

async function fetchSnapshot(locale) {
  const response = await fetch(apiUrl + '/snapshot?locale=' + locale, { headers: { accept: 'application/json' } });
  if (!response.ok) throw new Error('CMS snapshot for ' + locale + ' returned HTTP ' + response.status + '.');
  const payload = await response.json();
  if (!payload || payload.locale !== locale || !Array.isArray(payload.entries)) {
    throw new Error('CMS snapshot for ' + locale + ' has an invalid shape.');
  }
  return payload.entries;
}

async function sourcePath(type, slug) {
  if (type === 'ubuntu-server') return join(root, contentFolders[type], runbookFile);
  if (type === 'labs' && slug === 'server-connectivity-diagnostics') {
    return join(root, 'docs/source', legacyLabFile);
  }
  return join(root, contentFolders[type], slug + '.mdx');
}

async function existingPayload(type, slug) {
  try {
    return matter(await readFile(await sourcePath(type, slug), 'utf8')).data;
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
}

const [viEntries, enEntries] = await Promise.all([fetchSnapshot('vi'), fetchSnapshot('en')]);
for (const entry of viEntries) safeEntry(entry, 'vi');
for (const entry of enEntries) safeEntry(entry, 'en');
for (const type of ['evidence', 'repositories', 'ubuntu-guides']) {
  const entries = viEntries.filter((entry) => entry.contentType === type);
  for (const entry of entries) {
    if (enEntries.some((translated) => translated.locale === 'en' && translated.contentType === type && translated.slug === entry.slug)) {
      throw new Error(type + ' reference data must be stored once in Vietnamese locale records.');
    }
  }
}
const copyByLocale = Object.fromEntries(['vi', 'en'].map((locale) => {
  const entry = [...viEntries, ...enEntries].find((candidate) => candidate.contentType === 'site-copy' && candidate.locale === locale && candidate.slug === 'public-copy');
  const strings = entry?.payload?.strings;
  if (!strings || typeof strings !== 'object' || Array.isArray(strings) || !Object.keys(strings).length) {
    throw new Error('Published public site copy is missing for ' + locale + '.');
  }
  return [locale, strings];
}));
const expectedCopyKeys = Object.keys(checkedInSiteCopy.vi);
for (const locale of ['vi', 'en']) {
  const missingKeys = expectedCopyKeys.filter((key) => typeof copyByLocale[locale][key] !== 'string');
  if (missingKeys.length) {
    throw new Error('Published site copy for ' + locale + ' is missing ' + missingKeys.length + ' required labels.');
  }
}
const evidenceEntries = viEntries.filter((entry) => entry.contentType === 'evidence').map((entry) => entry.payload);
const repositoryEntries = viEntries.filter((entry) => entry.contentType === 'repositories').map((entry) => entry.payload);
const guideEntries = viEntries.filter((entry) => entry.contentType === 'ubuntu-guides').map((entry) => entry.payload);
function withoutKind(entry) {
  const output = { ...entry };
  delete output.kind;
  return output;
}
const guideSections = guideEntries.filter((entry) => entry.kind === 'section').map(withoutKind);
const guides = guideEntries.filter((entry) => entry.kind === 'guide').map(withoutKind);
if (!evidenceEntries.length || !repositoryEntries.length || !guides.length || !guideSections.length) {
  throw new Error('Published evidence, repository, and Ubuntu guide content is incomplete.');
}
await Promise.all([
  writeFile(join(root, 'src/data/evidence.json'), JSON.stringify(evidenceEntries, null, 2) + '\n', 'utf8'),
  writeFile(join(root, 'src/data/repositories.json'), JSON.stringify(repositoryEntries, null, 2) + '\n', 'utf8'),
  writeFile(join(root, 'src/data/ubuntuServerGuides.json'), JSON.stringify({ sections: guideSections, guides }, null, 2) + '\n', 'utf8'),
  writeFile(join(root, 'src/data/site-copy.json'), JSON.stringify(copyByLocale, null, 2) + '\n', 'utf8'),
]);
const routeAliases = createCmsRouteAliases([...viEntries, ...enEntries]);
await addLegacyProjectRouteAliases(routeAliases, viEntries);

const byKey = new Map();
for (const entry of viEntries.filter((candidate) => contentFolders[candidate.contentType])) {
  const payload = { ...entry.payload, published: true, publishedEn: false };
  if (idCollections.has(entry.contentType)) {
    payload.id = entry.slug;
    payload.slug = entry.slug;
  }
  byKey.set(entry.contentType + '/' + entry.slug, {
    contentType: entry.contentType,
    slug: entry.slug,
    payload,
    bodyMarkdown: safeMarkdown(entry.bodyMarkdown),
  });
}

for (const entry of enEntries.filter((candidate) => contentFolders[candidate.contentType])) {
  const key = entry.contentType + '/' + entry.slug;
  let base = byKey.get(key);
  if (!base) {
    const priorPayload = await existingPayload(entry.contentType, entry.slug);
    base = {
      contentType: entry.contentType,
      slug: entry.slug,
      payload: {
        ...(priorPayload || entry.payload),
        published: false,
        publishedEn: true,
      },
      bodyMarkdown: safeMarkdown(entry.bodyMarkdown),
    };
    byKey.set(key, base);
  } else {
    base.payload.publishedEn = true;
  }
  if (idCollections.has(entry.contentType)) {
    base.payload.id = entry.slug;
    base.payload.slug = entry.slug;
  }
  mergeEnglish(entry.contentType, base, entry);
}

const keepByType = new Map();
for (const entry of byKey.values()) {
  entry.payload = normalizeCmsRelationships(entry, routeAliases).payload;
  if (!entry.payload.published && !entry.payload.publishedEn) continue;
  const folder = contentFolders[entry.contentType];
  const filename = entry.contentType === 'ubuntu-server'
    ? runbookFile
    : entry.contentType === 'labs' && entry.slug === 'server-connectivity-diagnostics'
      ? legacyLabFile
      : entry.slug + '.mdx';
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*\.(?:md|mdx)$/.test(filename) &&
    ![legacyLabFile, runbookFile].includes(filename)) {
    throw new Error('CMS slug cannot become a safe content filename.');
  }
  const destination = join(root, folder, filename);
  const temporary = destination + '.cms-tmp';
  await mkdir(join(root, folder), { recursive: true });
  await writeFile(temporary, matter.stringify(entry.bodyMarkdown.trim(), entry.payload).trimEnd() + '\n', 'utf8');
  await rename(temporary, destination);
  const keep = keepByType.get(folder) || new Set();
  keep.add(filename);
  keepByType.set(folder, keep);
}

for (const folder of new Set(Object.values(contentFolders))) {
  const keep = keepByType.get(folder) || new Set();
  const directory = join(root, folder);
  const names = await readdir(directory).catch((error) => {
    if (error?.code === 'ENOENT') return [];
    throw error;
  });
  for (const filename of names) {
    if (folder === 'docs/source' && filename !== legacyLabFile && filename !== runbookFile) continue;
    if (!filename.endsWith('.mdx') && !(folder === 'docs/source' && [legacyLabFile, runbookFile].includes(filename))) continue;
    if (folder === 'docs/source' && filename === legacyLabFile) {
      if (!keep.has(filename)) {
        const path = join(directory, filename);
        const source = matter(await readFile(path, 'utf8'));
        source.data.published = false;
        source.data.publishedEn = false;
        await writeFile(path, matter.stringify(source.content, source.data), 'utf8');
      }
      continue;
    }
    if (!keep.has(filename)) await unlink(join(directory, filename));
  }
}

console.log('Exported ' + byKey.size + ' published CMS records across Vietnamese and English; unpublished files were removed from the build workspace.');
