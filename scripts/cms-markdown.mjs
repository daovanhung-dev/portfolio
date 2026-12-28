const markupTags = 'section|div|span|strong|p|article|h2|h3|ul|li|code|table|caption|thead|tbody|tr|th|td';
const markupPattern = new RegExp(
  '&lt;(\\/?)(' + markupTags + ')\\b([\\s\\S]*?)&gt;|<(\\/?)(' + markupTags + ')\\b([^>]*)>',
  'gi',
);

function attributeValue(attributes, name) {
  const pattern = new RegExp('(?:^|\\s)' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i');
  const match = attributes.match(pattern);
  return match?.[1] ?? match?.[2] ?? match?.[3] ?? null;
}

function safeTag(name, attributes, closing) {
  if (closing) return '</' + name + '>';

  const safeAttributes = [];
  const className = attributeValue(attributes, 'class');
  if (className && /^[A-Za-z0-9 _-]+$/.test(className)) safeAttributes.push('class="' + className.trim() + '"');

  const id = attributeValue(attributes, 'id');
  if (id && /^[A-Za-z][A-Za-z0-9_-]*$/.test(id)) safeAttributes.push('id="' + id + '"');

  const label = attributeValue(attributes, 'aria-label');
  if (label && /^[\p{L}\p{N}\s._:,-]+$/u.test(label)) safeAttributes.push('aria-label="' + label.trim() + '"');

  const labelledBy = attributeValue(attributes, 'aria-labelledby');
  if (labelledBy && /^[A-Za-z][A-Za-z0-9_-]*(?:\s+[A-Za-z][A-Za-z0-9_-]*)*$/.test(labelledBy)) {
    safeAttributes.push('aria-labelledby="' + labelledBy.trim() + '"');
  }

  const scope = name === 'th' ? attributeValue(attributes, 'scope') : null;
  if (scope === 'row' || scope === 'col') safeAttributes.push('scope="' + scope + '"');

  return '<' + name + (safeAttributes.length ? ' ' + safeAttributes.join(' ') : '') + '>';
}

export function safeCmsMarkdown(value) {
  const preservedCode = [];
  const preserve = (code) => {
    const marker = '\uE000CMS_SAFE_CODE_' + preservedCode.length + '\uE001';
    preservedCode.push([marker, code]);
    return marker;
  };

  // Keep literal code intact. CMS Markdown is rendered through an HTML-capable
  // renderer, so prose still needs sanitizing, but shell/Python/config examples
  // must retain characters such as <, { and } to remain runnable.
  const protectedCode = String(value || '')
    .replace(/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\1[ \t]*$/gm, preserve)
    .replace(/(`+)[^\n]*?\1/g, preserve);
  const preservedMarkup = [];
  const source = protectedCode.replace(markupPattern, (...args) => {
    const encodedSlash = args[1];
    const encodedName = args[2];
    const encodedAttributes = args[3];
    const rawSlash = args[4];
    const rawName = args[5];
    const rawAttributes = args[6];
    const name = (encodedName || rawName).toLowerCase();
    const closing = Boolean(encodedSlash || rawSlash);
    const safeMarkup = safeTag(name, encodedAttributes || rawAttributes || '', closing);
    const marker = '\uE000CMS_SAFE_HTML_' + preservedMarkup.length + '\uE001';
    preservedMarkup.push([marker, safeMarkup]);
    return marker;
  });

  let markdown = source
    .replace(/\]\(\s*(?:javascript|data|vbscript):[^)]*\)/gi, '](#)')
    .replace(/(^|[^\\])</g, '$1&lt;')
    .replace(/\\?\{/g, '&#123;')
    .replace(/\\?\}/g, '&#125;');

  for (const [marker, safeMarkup] of preservedMarkup) markdown = markdown.replace(marker, safeMarkup);
  for (const [marker, code] of preservedCode) markdown = markdown.replace(marker, code);
  return markdown;
}
