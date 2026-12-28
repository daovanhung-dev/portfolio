const relationshipTargets = {
  projects: { caseSlugs: 'cases' },
  experiences: { projectSlugs: 'projects' },
  cases: { projectSlugs: 'projects', relatedCaseSlugs: 'cases' },
  capabilities: { projectSlugs: 'projects' },
  profile: { aboutProjectSlugs: 'projects' },
};

export function createCmsRouteAliases(entries) {
  const aliases = new Map();
  for (const entry of entries) {
    const candidates = [entry.slug, entry.payload?.slug, entry.payload?.id]
      .filter((value) => typeof value === 'string' && value.length > 0);
    for (const alias of candidates) {
      addCmsRouteAlias(aliases, entry.contentType, alias, entry.slug);
    }
  }
  return aliases;
}

export function addCmsRouteAlias(aliases, contentType, alias, currentSlug) {
  if (typeof alias !== 'string' || !alias.length) return;
  const key = contentType + '/' + alias;
  const existing = aliases.get(key);
  if (existing && existing !== currentSlug) {
    throw new Error('CMS route alias is ambiguous: ' + key + '.');
  }
  aliases.set(key, currentSlug);
}

export function normalizeCmsRelationships(entry, aliases) {
  const fields = relationshipTargets[entry.contentType];
  if (!fields) return entry;

  const payload = { ...entry.payload };
  for (const [field, targetType] of Object.entries(fields)) {
    if (!Array.isArray(payload[field])) continue;
    payload[field] = payload[field].map((value) =>
      typeof value === 'string' ? aliases.get(targetType + '/' + value) ?? value : value);
  }
  return { ...entry, payload };
}
