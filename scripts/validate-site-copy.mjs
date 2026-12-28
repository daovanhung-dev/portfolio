import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

const copy = JSON.parse(await readFile(new URL('../src/data/site-copy.json', import.meta.url), 'utf8'));
const locales = ['vi', 'en'];
const localeKeys = Object.fromEntries(locales.map((locale) => [locale, Object.keys(copy[locale] || {}).sort()]));
if (JSON.stringify(localeKeys.vi) !== JSON.stringify(localeKeys.en)) {
  throw new Error('Public site copy must define the same keys in Vietnamese and English.');
}
for (const locale of locales) {
  for (const [key, value] of Object.entries(copy[locale])) {
    if (!key || typeof value !== 'string' || !value.trim()) {
      throw new Error('Public site copy contains an empty label in ' + locale + '.');
    }
  }
}

async function filesUnder(directory) {
  const output = [];
  for (const item of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, item.name);
    if (item.isDirectory()) output.push(...await filesUnder(path));
    else if (item.name.endsWith('.astro') || item.name.endsWith('.ts')) output.push(path);
  }
  return output;
}

const publicFiles = [
  ...await filesUnder(new URL('../src/pages/', import.meta.url).pathname),
  ...await filesUnder(new URL('../src/components/', import.meta.url).pathname),
];
const missing = new Set();
for (const path of publicFiles) {
  if (path.endsWith('/AdminWorkspace.astro')) continue;
  const source = await readFile(path, 'utf8');
  for (const match of source.matchAll(/siteCopy\((?:'vi'|'en'|locale),\s*['"]([^'"]+)['"]/g)) {
    if (!copy.vi[match[1]]) missing.add(match[1]);
  }
}
if (missing.size) throw new Error('Public site copy is missing keys: ' + [...missing].join(', '));
console.log('Public site copy validated: ' + localeKeys.vi.length + ' bilingual labels.');
