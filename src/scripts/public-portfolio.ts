import DOMPurify from 'dompurify';
import hljs from 'highlight.js/lib/common';
import { marked } from 'marked';
import type { ContentLocale, PortfolioContentType } from '../lib/portfolio-content-api';
import { PORTFOLIO_CONTENT_API_URL } from '../lib/portfolio-content-api';
import ubuntuAliases from '../data/ubuntuServerAliases.json';

interface PublicEntry {
  id: string;
  contentId: string;
  contentType: PortfolioContentType;
  slug: string;
  locale: ContentLocale;
  payload: Record<string, unknown>;
  bodyMarkdown: string;
  sortOrder: number;
  missingTranslationKeys?: string[];
}
interface PublicRedirect {
  sourcePath: string;
  destinationPath: string;
}

const base = import.meta.env.BASE_URL.replace(/\/$/, '');
const siteOrigin = 'https://daovanhung-dev.github.io';
const root = document.querySelector<HTMLElement>('[data-dynamic-public]');
const contentTypes = new Set([
  'profile', 'projects', 'experiences', 'cases', 'articles', 'capabilities', 'labs',
  'education', 'contact', 'ubuntu-server', 'evidence', 'repositories', 'ubuntu-guides',
  'site-copy', 'site-settings',
]);
let locale: ContentLocale = 'vi';
let copy: Record<string, string> = {};
let activeEntries: PublicEntry[] = [];
let vietnameseEntries: PublicEntry[] = [];
let redirects: PublicRedirect[] = [];
let translationFallbackUsed = false;
let publicSettings: Record<string, unknown> = {};

function path(value: string): string {
  const clean = '/' + value.replace(/^\/+|\/+$/g, '');
  return clean === '/' ? base + '/' : base + clean + '/';
}

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
}

function array(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function textArray(value: unknown): string[] {
  return array(value).filter((item): item is string => typeof item === 'string');
}

function label(key: string, fallback: string): string {
  return copy[key] || fallback;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  content?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}

function asset(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  if (/^https:\/\//i.test(value)) return value;
  if (/^\/(?!\/)/.test(value)) return base + value;
  return base + '/' + value.replace(/^\/+/, '');
}

function href(labelText: string, destination: string, className = 'text-link'): HTMLAnchorElement {
  const anchor = el('a', className, labelText);
  const [route, query] = destination.split('?');
  anchor.href = /^(https:|mailto:)/i.test(destination) ? destination : path(route) + (query ? '?' + query : '');
  if (/^https:/i.test(destination)) {
    anchor.target = '_blank';
    anchor.rel = 'noreferrer';
  }
  return anchor;
}

function contentHref(type: 'projects' | 'experiences' | 'cases' | 'articles' | 'labs' | 'ubuntu-guides', slug: string): string {
  const segment = type === 'experiences' ? 'experience'
    : type === 'cases' ? 'case-studies'
      : type === 'ubuntu-guides' ? 'ubuntu-server' : type;
  return (locale === 'en' ? 'en/' : '') + segment + '/?slug=' + encodeURIComponent(slug);
}

function find(type: PortfolioContentType, slug?: string, from = activeEntries): PublicEntry[] | PublicEntry | undefined {
  const found = from.filter((item) => item.contentType === type && (!slug || item.slug === slug
    || text(item.payload.id) === slug || item.contentId === slug));
  return slug ? found[0] : found;
}

function list(type: PortfolioContentType): PublicEntry[] {
  const rows = (find(type) as PublicEntry[] | undefined) || [];
  if (locale !== 'en') return rows;
  const english = rows.map((item) => item.locale === 'vi'
    ? { ...item, missingTranslationKeys: translatableFields }
    : mergeTranslation(item, vietnameseEntries.find((candidate) =>
      candidate.contentType === type && candidate.contentId === item.contentId,
    )));
  const translatedIds = new Set(rows.map((item) => item.contentId));
  const fallbackOnly = vietnameseEntries.filter((item) => item.contentType === type && !translatedIds.has(item.contentId))
    .map((item) => ({ ...item, missingTranslationKeys: translatableFields }));
  return [...english, ...fallbackOnly];
}

function all(type: PortfolioContentType): PublicEntry[] {
  return [...list(type)].sort((a, b) => a.sortOrder - b.sortOrder || a.slug.localeCompare(b.slug));
}

function entry(type: PortfolioContentType, slug: string): { data?: PublicEntry; missingTranslation: boolean } {
  const found = find(type, slug) as PublicEntry | undefined;
  const vi = (found
    ? vietnameseEntries.find((item) => item.contentType === type && item.contentId === found.contentId)
    : find(type, slug, vietnameseEntries)) as PublicEntry | undefined;
  if (!found) return { data: vi, missingTranslation: true };
  if (locale === 'vi' || !vi) return { data: found, missingTranslation: false };
  if (found.locale === 'vi') {
    return { data: { ...found, missingTranslationKeys: translatableFields }, missingTranslation: true };
  }
  const merged = mergeTranslation(found, vi);
  return { data: merged, missingTranslation: Boolean(merged.missingTranslationKeys?.length || !found.bodyMarkdown.trim()) };
}

const translatableFields = [
  'name', 'shortName', 'role', 'headline', 'supportingStatement', 'availability', 'summary',
  'responsibilityStatement', 'organization', 'title', 'label', 'description', 'context', 'category',
  'institution', 'field', 'graduation', 'caption', 'note',
];

function mergeTranslation(english: PublicEntry, vietnamese?: PublicEntry): PublicEntry {
  if (!vietnamese) return english;
  const missingTranslationKeys = translatableFields.filter((key) => {
    const englishValue = english.payload[key + 'En'] ?? english.payload[key];
    return (englishValue === undefined || englishValue === null || englishValue === '')
      && vietnamese.payload[key] !== undefined && vietnamese.payload[key] !== null && vietnamese.payload[key] !== '';
  });
  return {
    ...vietnamese,
    ...english,
    payload: { ...vietnamese.payload, ...english.payload },
    bodyMarkdown: english.bodyMarkdown.trim() || vietnamese.bodyMarkdown,
    missingTranslationKeys: missingTranslationKeys.length || !english.bodyMarkdown.trim() ? missingTranslationKeys : [],
  };
}

function field(item: PublicEntry | undefined, key: string, fallback = ''): string {
  return text(item?.payload[key], fallback);
}

function translated(item: PublicEntry | undefined, key: string, fallbackKey?: string): string {
  if (!item) return '';
  const translationKey = locale === 'en' ? key + 'En' : key;
  const translatedValue = text(item.payload[translationKey]).trim();
  if (translatedValue) return translatedValue;
  if (locale === 'en' && item.missingTranslationKeys?.includes(key)) translationFallbackUsed = true;
  return fallbackKey ? text(item.payload[fallbackKey]) : text(item.payload[key]);
}

function translationNotice(): HTMLElement {
  const notice = el('p', 'translation-fallback', 'Bản tiếng Việt đang được hiển thị cho nội dung chưa có bản dịch tiếng Anh.');
  const link = el('a', 'text-link', 'Xem trang tiếng Việt');
  const local = location.pathname.slice(base.length).replace(/^\/en(?=\/|$)/, '') || '/';
  link.href = base + (local.startsWith('/') ? local : '/' + local) + location.search;
  link.lang = 'vi';
  notice.append(document.createTextNode(' '), link);
  return notice;
}

function ordered(type: PortfolioContentType, include: (item: PublicEntry) => boolean = () => true): PublicEntry[] {
  return all(type).filter(include);
}

async function body(markdown: string): Promise<HTMLElement> {
  const article = el('article', 'prose');
  if (!markdown.trim()) return article;
  const renderer = new marked.Renderer();
  const headingCounts = new Map<string, number>();
  renderer.heading = ({ text: title, depth }) => {
    const plainTitle = title.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
    const stem = plainTitle.toLocaleLowerCase('vi').replace(/[\\/]/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'section';
    const count = headingCounts.get(stem) || 0;
    headingCounts.set(stem, count + 1);
    const id = count ? `${stem}-${count + 1}` : stem;
    return `<h${depth} id="${id}">${title}</h${depth}>`;
  };
  renderer.code = ({ text: code, lang }) => {
    const language = (lang || '').trim().split(/\s+/, 1)[0].toLowerCase();
    const highlighted = language && hljs.getLanguage(language)
      ? hljs.highlight(code, { language }).value
      : hljs.highlightAuto(code).value;
    const languageClass = /^[a-z0-9_+-]+$/.test(language) ? ` language-${language}` : '';
    return `<pre><code class="hljs${languageClass}">${highlighted}</code></pre>`;
  };
  const html = marked.parse(markdown, { async: false, gfm: true, renderer });
  article.innerHTML = DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    ADD_ATTR: ['target', 'rel'],
    FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form', 'input'],
  });
  article.querySelectorAll<HTMLAnchorElement>('a[href]').forEach((anchor) => {
    if (/^https:/i.test(anchor.href)) {
      anchor.target = '_blank';
      anchor.rel = 'noreferrer';
    }
  });
  return article;
}

function image(item: PublicEntry | undefined, key: string): HTMLImageElement | undefined {
  const media = record(item?.payload[key]);
  const src = asset(media.file);
  if (!src) return undefined;
  const img = el('img');
  img.src = src;
  img.alt = text(locale === 'en' ? media.altEn : media.alt, text(media.alt));
  img.loading = 'lazy';
  img.decoding = 'async';
  if (Number(media.width) > 0) img.width = Number(media.width);
  if (Number(media.height) > 0) img.height = Number(media.height);
  return img;
}

function pageIntro(eyebrow: string, title: string, description: string): HTMLElement {
  const header = el('header', 'page-intro');
  header.append(el('span', 'eyebrow', eyebrow), el('h1', 'page-title', title), el('p', 'page-lede', description));
  return header;
}

function detailHeader(title: string, description: string, details: string[] = []): HTMLElement {
  const header = el('header', 'detail-header');
  header.append(el('h1', undefined, title));
  if (description) header.append(el('p', 'page-lede', description));
  const values = details.filter(Boolean);
  if (values.length) {
    const meta = el('div', 'detail-header__meta');
    values.forEach((value) => meta.append(el('span', undefined, value)));
    header.append(meta);
  }
  return header;
}

function statusBadge(item: PublicEntry): HTMLElement {
  const status = text(item.payload.status, 'updating');
  const names: Record<string, [string, string]> = {
    implemented: ['Đã triển khai', 'Implemented'],
    partial: ['Một phần', 'Partial'],
    placeholder: ['Bản giữ chỗ', 'Placeholder'],
    'source-only': ['Chỉ có source', 'Source only'],
    design: ['Thiết kế', 'Design'],
    'deployed-verified': ['Đã kiểm chứng bản phát hành', 'Release verified'],
    historical: ['Lịch sử', 'Historical'],
    'user-attested': ['Theo thông tin cá nhân', 'User attested'],
    unverified: ['Chưa kiểm chứng', 'Unverified'],
  };
  const badge = el('span', 'status-badge', names[status]?.[locale === 'en' ? 1 : 0] || status);
  badge.dataset.status = status;
  return badge;
}

function evidenceList(ids: string[], compact = false, includeHeading = true): HTMLElement {
  const section = includeHeading
    ? el('section', compact ? 'content-panel evidence-panel' : 'detail-section evidence-section')
    : el('ul', 'evidence-list');
  if (includeHeading) section.append(el('h2', undefined, label('project.referenceSources', locale === 'en' ? 'References' : 'Nguồn tham khảo')));
  const list = el('ul', 'evidence-list');
  const records = (find('evidence') as PublicEntry[] | undefined) || [];
  for (const id of ids) {
    const source = records.find((item) => item.slug === id);
    if (!source) continue;
    const title = text(source.payload.title, text(source.payload.label, id));
    const url = text(source.payload.url);
    const item = el('li');
    if (/^https:\/\//i.test(url)) item.append(href(title, url));
    else item.append(el('span', undefined, title));
    const pathText = text(source.payload.path);
    if (pathText) item.append(el('small', undefined, pathText));
    list.append(item);
  }
  if (!list.childElementCount) section.remove();
  else if (includeHeading) section.append(list);
  else return list;
  return section;
}

function heading(eyebrow: string, title: string, route: string, action: string): HTMLElement {
  const node = el('div', 'section-heading editorial-section-heading');
  const copyNode = el('div');
  copyNode.append(el('span', 'eyebrow', eyebrow), el('h2', undefined, title));
  node.append(copyNode, href(action + ' →', route));
  return node;
}

function projectCard(item: PublicEntry): HTMLElement {
  const data = item.payload;
  const card = el('article', 'project-card');
  card.dataset.projectCard = '';
  card.dataset.projectId = item.slug;
  card.dataset.category = text(data.filterGroup);
  const brand = image(item, 'brandLogo');
  const cover = image(item, 'coverImage');
  if (!brand && cover) {
    const anchor = href('', contentHref('projects', item.slug), 'project-card__cover');
    anchor.append(cover);
    card.append(anchor);
  }
  const top = el('div', 'project-card__top');
  if (brand) { brand.className = 'project-card__logo'; brand.alt = ''; top.append(brand); }
  top.append(el('span', 'eyebrow', translated(item, 'category')));
  if (data.period) top.append(el('span', 'project-card__period', text(data.period)));
  const title = el('h2');
  title.append(href(translated(item, 'title'), contentHref('projects', item.slug), ''));
  card.append(top, title);
  if (data.role) card.append(el('p', 'project-card__role', translated(item, 'role')));
  card.append(el('p', undefined, translated(item, 'summary')));
  const tags = el('div', 'tag-list');
  textArray(data.stack).slice(0, 4).forEach((value) => tags.append(el('span', 'tag', value)));
  if (tags.childElementCount) card.append(tags);
  const bottom = el('div', 'project-card__bottom');
  bottom.append(href(label('project.view', locale === 'en' ? 'View project' : 'Xem dự án') + ' →', contentHref('projects', item.slug)));
  const storeUrl = text(data.storeUrl);
  if (storeUrl) bottom.append(href('Google Play ↗', storeUrl));
  card.append(bottom);
  return card;
}

function contentCard(item: PublicEntry, type: 'cases' | 'articles' | 'labs' = 'articles'): HTMLElement {
  const card = el('article', 'case-card');
  card.dataset.articleKind = type;
  card.append(
    el('span', 'eyebrow', type === 'cases' ? 'Case study' : type === 'labs' ? label('labs.label', 'Ghi chú kỹ thuật') : 'Bài viết'),
    el('h2', undefined, translated(item, 'title', 'label')),
    el('p', undefined, translated(item, type === 'labs' ? 'description' : 'context')),
    href(label('common.readMore', locale === 'en' ? 'Read more' : 'Đọc tiếp'), contentHref(type, item.slug)),
  );
  return card;
}

function home(): HTMLElement {
  const page = el('div', 'home-page');
  const sections = new Map<string, HTMLElement>();
  const profile = ordered('profile')[0];
  const featured = ordered('projects', (item) => item.payload.featuredOnHome === true);
  const cases = ordered('cases', (item) => item.payload.featured === true).slice(0, 2);
  const experiences = ordered('experiences', (item) => item.payload.displayOnExperiencePage === true).slice(0, 3);
  const hero = el('section', 'hero editorial-hero');
  const textNode = el('div', 'hero__left editorial-hero__copy');
  textNode.append(
    el('p', 'eyebrow', label('home.eyebrow', 'HỒ SƠ KỸ THUẬT')),
    el('h1', 'hero-title', translated(profile, 'name') || 'Đào Văn Hùng'),
    el('p', 'editorial-hero__role', translated(profile, 'role')),
    el('p', 'hero__lede', translated(profile, 'headline')),
    el('p', undefined, translated(profile, 'supportingStatement')),
  );
  const availability = translated(profile, 'availability');
  if (availability) textNode.append(el('p', 'eyebrow', availability));
  const actions = el('div', 'hero__actions');
  actions.append(
    href(label('home.projectCta', 'Xem dự án') + ' ↗', (locale === 'en' ? 'en/' : '') + 'projects', 'button button--primary'),
    href(label('home.contactCta', 'Liên hệ') + ' →', (locale === 'en' ? 'en/' : '') + 'contact', 'button button--quiet'),
  );
  textNode.append(actions);
  const figure = el('figure', 'editorial-hero__portrait');
  const frame = el('div', 'editorial-hero__portrait-frame');
  const portrait = asset(field(profile, 'portraitFile', 'AVT.jpg'));
  if (portrait) { const img = el('img'); img.src = portrait; img.alt = label('profile.portraitAlt', ''); img.width = 960; img.height = 958; img.fetchPriority = 'high'; frame.append(img); }
  figure.append(frame, el('figcaption', undefined, translated(profile, 'role')));
  hero.append(textNode, figure);
  sections.set('hero', hero);

  const projectSection = el('section', 'section work-section');
  projectSection.append(heading(label('home.projectsEyebrow', 'DỰ ÁN'), label('home.projectsTitle', 'Dự án tiêu biểu'), (locale === 'en' ? 'en/' : '') + 'projects', label('common.allProjects', 'Tất cả dự án')));
  const projectGrid = el('div', 'grid project-grid editorial-project-grid');
  featured.slice(0, 3).forEach((item) => projectGrid.append(projectCard(item)));
  projectSection.append(projectGrid);
  sections.set('projects', projectSection);

  const experienceSection = el('section', 'section experience-preview');
  experienceSection.append(heading(label('home.experienceEyebrow', 'KINH NGHIỆM'), label('home.experienceTitle', 'Kinh nghiệm'), (locale === 'en' ? 'en/' : '') + 'experience', label('home.allExperience', 'Xem toàn bộ kinh nghiệm')));
  const timeline = el('ol', 'home-experience-list');
  experiences.forEach((item) => {
    const row = el('li');
    const details = el('div');
    details.append(el('h3', undefined, translated(item, 'organization')), el('p', undefined, translated(item, 'role')));
    row.append(el('span', 'home-experience-list__period', text(item.payload.period)), details);
    if (item.payload.detailPage === true) row.append(href(label('home.experienceDetail', 'Chi tiết') + ' →', contentHref('experiences', item.slug)));
    timeline.append(row);
  });
  experienceSection.append(timeline);
  sections.set('experience', experienceSection);

  const expertise = el('section', 'section expertise-section');
  expertise.append(heading(label('home.expertiseEyebrow', 'CÁCH LÀM VIỆC'), label('home.expertiseTitle', 'Nguyên tắc'), (locale === 'en' ? 'en/' : '') + 'skills', label('home.viewSkills', 'Xem năng lực')));
  const principles = locale === 'en' ? array(profile?.payload.principlesEn) : array(profile?.payload.principles);
  const listNode = el('ol', 'expertise-list');
  principles.forEach((raw, index) => {
    const item = record(raw);
    const row = el('li');
    const copyNode = el('div');
    copyNode.append(el('h3', undefined, text(item.title)), el('p', undefined, text(item.description)));
    row.append(el('span', undefined, text(item.number, String(index + 1))), copyNode);
    listNode.append(row);
  });
  expertise.append(listNode);
  sections.set('expertise', expertise);

  const articleSection = el('section', 'section writing-section');
  articleSection.append(heading(label('home.caseEyebrow', 'GHI CHÚ'), label('home.caseTitle', 'Bài viết và phân tích'), (locale === 'en' ? 'en/' : '') + 'articles', label('home.allCases', 'Tất cả bài viết')));
  const articleGrid = el('div', 'grid case-grid editorial-case-grid');
  cases.forEach((item) => articleGrid.append(contentCard(item, 'cases')));
  articleSection.append(articleGrid);
  sections.set('articles', articleSection);
  const contactSection = el('section', 'section section--compact final-contact');
  const contactCopy = el('div');
  contactCopy.append(
    el('span', 'eyebrow', label('home.finalEyebrow', 'LIÊN HỆ')),
    el('h2', undefined, label('home.finalTitle', 'Bạn đang tìm người cùng giải quyết một bài toán phần mềm?')),
    el('p', undefined, label('home.finalSummary', 'Trao đổi về kỹ thuật và công việc.')),
  );
  contactSection.append(contactCopy, href(label('home.finalCta', 'Liên hệ') + ' ↗', (locale === 'en' ? 'en/' : '') + 'contact', 'button button--primary'));
  sections.set('contact', contactSection);
  const configured = new Map(array(publicSettings.homeSections).map((raw) => {
    const item = record(raw);
    return [text(item.id), item] as const;
  }));
  const defaults = ['hero', 'projects', 'experience', 'expertise', 'articles', 'contact'];
  const order = defaults.map((id, fallbackOrder) => {
    const setting = configured.get(id);
    const configuredOrder = setting?.order;
    return {
      id,
      visible: setting?.visible !== false,
      order: typeof configuredOrder === 'number' && Number.isInteger(configuredOrder) ? configuredOrder : fallbackOrder,
    };
  }).filter((item) => item.visible).sort((a, b) => a.order - b.order || defaults.indexOf(a.id) - defaults.indexOf(b.id));
  for (const item of order) {
    const section = sections.get(item.id);
    if (section) page.append(section);
  }
  return page;
}

function listPage(kind: 'projects' | 'experiences' | 'skills' | 'cases' | 'articles' | 'labs' | 'about' | 'contact'): HTMLElement {
  const page = el('div', 'page-shell');
  if (kind === 'projects') {
    const projects = all('projects');
    page.append(pageIntro(label('projects.eyebrow', 'DỰ ÁN'), label('projects.heading', 'Dự án'), label('projects.lede', 'Các dự án kỹ thuật.')));
    const groupNames: Record<string, string> = {
      'device-software': label('projects.filterDevice', locale === 'en' ? 'Device software' : 'Phần mềm trên thiết bị'),
      'system-design': label('projects.filterDesign', locale === 'en' ? 'System design' : 'Thiết kế hệ thống'),
      'application-development': label('projects.filterDevelopment', locale === 'en' ? 'Application development' : 'Phát triển ứng dụng'),
    };
    const groups = [...new Set(projects.map((item) => text(item.payload.filterGroup)).filter(Boolean))];
    const filters = el('div', 'project-filter-bar');
    filters.dataset.filterBar = '';
    [['all', label('projects.filterAll', 'Tất cả')], ...groups.map((group) => [group, groupNames[group] || group])].forEach(([id, caption]) => {
      const button = el('button', 'filter-button', caption); button.type = 'button'; button.dataset.projectFilter = id; filters.append(button);
    });
    const grid = el('div', 'grid project-grid project-catalog-grid');
    projects.forEach((item) => grid.append(projectCard(item)));
    const status = el('p', 'project-filter-status'); status.dataset.projectFilterStatus = '';
    const requestedGroup = new URLSearchParams(location.search).get('group') || 'all';
    const group = requestedGroup === 'all' || groups.includes(requestedGroup) ? requestedGroup : 'all';
    const visible = projects.filter((item) => group === 'all' || text(item.payload.filterGroup) === group).length;
    status.textContent = label('projects.filterStatus', locale === 'en' ? 'Showing {count} projects.' : 'Đang hiển thị {count} dự án.').replace('{count}', String(visible));
    filters.querySelectorAll<HTMLButtonElement>('[data-project-filter]').forEach((button) => {
      const selected = (button.dataset.projectFilter || 'all') === group;
      button.setAttribute('aria-pressed', String(selected));
    });
    grid.querySelectorAll<HTMLElement>('[data-project-card]').forEach((card) => {
      card.hidden = group !== 'all' && card.dataset.category !== group;
    });
    page.append(filters, status, grid); return page;
  }
  if (kind === 'experiences') {
    page.append(pageIntro(label('experience.eyebrow', 'KINH NGHIỆM'), label('experience.heading', 'Kinh nghiệm'), label('experience.lede', 'Vai trò và trách nhiệm.')));
    const listNode = el('ol', 'timeline-list');
    ordered('experiences', (item) => item.payload.displayOnExperiencePage === true).forEach((item) => {
      const row = el('li', 'timeline-entry');
      row.dataset.experienceEntry = '';
      row.dataset.experienceId = item.slug;
      row.append(el('time', 'timeline-entry__date', text(item.payload.period)));
      const content = el('article', 'timeline-entry__content');
      content.append(el('h2', undefined, translated(item, 'organization')), el('h3', undefined, translated(item, 'role')), el('p', undefined, translated(item, 'summary')));
      const media = record(item.payload.companyMedia);
      const photo = record(array(media.photos)[0]);
      const photoSrc = asset(photo.file);
      if (photoSrc) { const figure = el('figure', 'experience-company-photo'); const img = el('img'); img.dataset.experiencePhoto = ''; img.src = photoSrc; img.alt = text(photo.alt); img.loading = 'lazy'; figure.append(img, el('figcaption', undefined, text(photo.caption))); content.append(figure); }
      const technologies = textArray(item.payload.technologies);
      if (technologies.length) content.append(el('p', undefined, technologies.join(' · ')));
      if (item.payload.detailPage === true) {
        const detailLink = href(label('home.experienceDetail', 'Chi tiết') + ' →', contentHref('experiences', item.slug));
        detailLink.dataset.experienceDetailLink = '';
        content.append(detailLink);
      }
      row.append(content); listNode.append(row);
    });
    page.append(listNode); return page;
  }
  if (kind === 'skills') {
    page.append(pageIntro(label('skills.eyebrow', 'NĂNG LỰC'), label('skills.heading', 'Năng lực'), label('skills.lede', 'Năng lực kỹ thuật.')));
    const grid = el('div', 'capability-grid');
    all('capabilities').forEach((item) => { const card = el('article', 'capability-card'); card.append(el('h2', undefined, translated(item, 'label')), el('p', undefined, translated(item, 'summary'))); grid.append(card); });
    page.append(grid); return page;
  }
  if (kind === 'cases') {
    page.append(pageIntro(label('cases.eyebrow', 'CASE STUDY'), label('cases.heading', 'Case study'), label('cases.lede', 'Bối cảnh, quyết định và phạm vi kiểm chứng.')));
    const grid = el('div', 'grid case-grid');
    all('cases').forEach((item) => grid.append(contentCard(item, 'cases')));
    page.append(grid); return page;
  }
  if (kind === 'articles') {
    page.append(pageIntro(label('articles.eyebrow', 'BÀI VIẾT'), label('articles.heading', 'Bài viết và phân tích'), label('articles.lede', 'Case study và bài viết kỹ thuật.')));
    const controls = el('div', 'project-filter-bar');
    [['all', label('projects.filterAll', 'Tất cả')], ['cases', 'Case study'], ['articles', 'Bài viết']].forEach(([id, caption]) => {
      const button = el('button', 'filter-button', caption); button.type = 'button'; button.dataset.articleFilter = id; controls.append(button);
    });
    const articles = [...all('cases'), ...all('articles')].sort((a, b) => a.sortOrder - b.sortOrder || a.slug.localeCompare(b.slug));
    const grid = el('div', 'grid case-grid');
    articles.forEach((item) => grid.append(contentCard(item, item.contentType === 'cases' ? 'cases' : 'articles')));
    page.append(controls, grid); return page;
  }
  if (kind === 'labs') {
    const header = pageIntro(label('labs.eyebrow', 'GHI CHÚ KỸ THUẬT'), label('labs.heading', 'Labs'), label('labs.lede', 'Tài liệu và hướng dẫn kỹ thuật.'));
    header.append(href('Ubuntu Server: ' + label('runbook.link', 'cài đặt và triển khai ứng dụng') + ' ↗', 'ubuntu-server', 'text-link lab-runbook-link'));
    page.append(header);
    const grid = el('div', 'grid case-grid');
    all('labs').forEach((item) => grid.append(contentCard(item, 'labs')));
    page.append(grid); return page;
  }
  if (kind === 'about') {
    const profile = all('profile')[0];
    page.className = 'page-shell about-page';
    const hero = el('header', 'page-intro page-intro--profile about-hero');
    const heroCopy = el('div', 'page-intro__content about-hero__content');
    heroCopy.append(el('span', 'eyebrow', label('about.eyebrow', 'HỒ SƠ')),
      el('h1', 'page-title', translated(profile, 'name')),
      el('p', 'page-lede', translated(profile, 'summary')));
    const actions = el('div', 'about-hero__actions');
    actions.append(href(label('about.projectCta', 'Xem dự án') + ' →', (locale === 'en' ? 'en/' : '') + 'projects', 'button button--primary'),
      href(label('common.contact', 'Liên hệ') + ' →', (locale === 'en' ? 'en/' : '') + 'contact', 'button button--quiet'));
    heroCopy.append(actions);
    const portraitFrame = el('div', 'profile-portrait-frame profile-portrait--about about-hero__portrait');
    const portrait = asset(field(profile, 'portraitFile', 'AVT.jpg'));
    if (portrait) { const img = el('img', 'profile-portrait'); img.src = portrait; img.alt = label('profile.portraitAlt', 'Ảnh chân dung Đào Văn Hùng'); img.width = 960; img.height = 958; img.loading = 'lazy'; img.decoding = 'async'; portraitFrame.append(img); }
    hero.append(heroCopy, portraitFrame); page.append(hero);

    const selectedProjects = textArray(profile?.payload.aboutProjectSlugs);
    const projectSection = el('section', 'section section--compact about-projects');
    const projectsHeading = el('h2', undefined, label('about.projectsTitle', 'Công việc tôi đã tham gia'));
    projectsHeading.id = 'about-projects-title';
    projectSection.setAttribute('aria-labelledby', 'about-projects-title');
    const sectionHead = el('div', 'section-heading');
    const sectionText = el('div');
    sectionText.append(el('span', 'eyebrow', label('about.projectsEyebrow', 'DỰ ÁN')), projectsHeading);
    sectionHead.append(sectionText, href(label('common.allProjects', 'Tất cả dự án') + ' →', (locale === 'en' ? 'en/' : '') + 'projects'));
    const projectList = el('ul', 'about-project-list');
    for (const slug of selectedProjects) {
      const project = entry('projects', slug).data;
      if (!project) continue;
      const row = el('li');
      const link = contentHref('projects', project.slug);
      const title = el('h3'); title.append(href(translated(project, 'title'), link));
      row.append(title);
      row.append(el('p', undefined, translated(project, 'role')),
        href(label('home.experienceDetail', 'Xem chi tiết') + ' →', link));
      projectList.append(row);
    }
    projectSection.append(sectionHead, projectList); page.append(projectSection);

    const responsibility = el('section', 'section section--compact about-responsibility');
    const responsibilityTitle = el('h2', undefined, label('about.workTitle', 'Từ yêu cầu đến bàn giao'));
    responsibilityTitle.id = 'about-responsibility-title';
    responsibility.setAttribute('aria-labelledby', 'about-responsibility-title');
    const responsibilityHeading = el('div', 'section-heading');
    responsibilityHeading.append(responsibilityTitle);
    responsibility.append(responsibilityHeading);
    responsibility.append(el('p', 'about-responsibility__statement', translated(profile, 'responsibilityStatement')));
    page.append(responsibility);

    const education = all('education')[0];
    if (education) {
      const section = el('section', 'about-education');
      const educationTitle = el('h2', undefined, translated(education, 'institution'));
      educationTitle.id = 'about-education-title';
      section.setAttribute('aria-labelledby', 'about-education-title');
      const title = el('div'); title.append(el('span', 'eyebrow', label('about.education', 'Học vấn')), educationTitle);
      section.append(title, el('p', undefined, [translated(education, 'field'), text(education.payload.cohort), translated(education, 'graduation')].filter(Boolean).join(' · ')));
      page.append(section);
    }
    const focus = textArray(locale === 'en' ? profile?.payload.focusAreasEn : profile?.payload.focusAreas);
    if (focus.length) {
      const section = el('section', 'section section--compact'); section.append(el('h2', undefined, label('about.focus', 'Trọng tâm')));
      const ul = el('ul'); focus.forEach((value) => ul.append(el('li', undefined, value))); section.append(ul); page.append(section);
    }
    return page;
  }
  const contact = all('contact')[0];
  page.append(pageIntro(label('contact.eyebrow', 'LIÊN HỆ'), label('contact.heading', 'Liên hệ'), label('contact.lede', 'Kết nối qua các kênh sau.')));
  if (contact) {
    const card = el('section', 'contact-card');
    card.append(el('h2', undefined, translated(all('profile')[0], 'name')));
    const channels = el('div', 'contact-links');
    const email = text(contact.payload.email);
    if (email) channels.append(href(label('contact.email', 'Gửi email'), 'mailto:' + email));
    array(contact.payload.links).forEach((raw) => { const item = record(raw); const url = text(item.url); if (/^(https:|mailto:)/i.test(url)) channels.append(href(text(item.label), url)); });
    card.append(channels); page.append(card);
  }
  return page;
}

async function detailPage(type: 'projects' | 'experiences' | 'cases' | 'articles' | 'labs', slug: string): Promise<HTMLElement> {
  const result = entry(type, slug);
  const item = result.data;
  if (!item) return notFound();
  const page = el('div', 'page-shell');
  if (result.missingTranslation && locale === 'en') {
    const notice = el('p', 'language-fallback', 'Bản dịch tiếng Anh chưa có đầy đủ. Nội dung dưới đây bằng tiếng Việt.');
    notice.lang = 'vi'; page.append(notice);
  }
  if (type === 'projects') {
    page.classList.add('project-detail-page');
    page.dataset.projectId = item.slug;
    const header = el('header', `detail-header${item.slug === 'study2work' ? ' detail-header--study2work' : ''}`);
    header.append(href(label('project.back', locale === 'en' ? 'All projects' : 'Tất cả dự án'), (locale === 'en' ? 'en/' : '') + 'projects', 'eyebrow-link'));
    header.append(el('span', 'eyebrow', translated(item, 'category')),
      el('h1', undefined, translated(item, 'title')),
      el('p', 'page-lede', translated(item, 'summary')));
    const meta = el('div', 'detail-header__meta');
    [translated(item, 'role'), text(item.payload.period)].filter(Boolean).forEach((value) => meta.append(el('span', undefined, value)));
    header.append(meta);
    const statusRow = el('div', 'detail-header__meta'); statusRow.append(statusBadge(item));
    if (text(item.payload.availability) && item.payload.availability !== 'unknown') {
      statusRow.append(el('span', undefined, `${label('project.availability', locale === 'en' ? 'Availability' : 'Tính sẵn có')}: ${text(item.payload.availability)}`));
    }
    header.append(statusRow);
    const storeUrl = text(item.payload.storeUrl);
    if (storeUrl) {
      const actions = el('div', 'detail-header__actions');
      actions.append(href(label('project.storeCta', locale === 'en' ? 'Open public listing' : 'Tải ứng dụng trên Google Play') + ' ↗', storeUrl, 'button button--primary'));
      header.append(actions);
    }
    page.append(header);
    const layout = el('div', `detail-body${item.slug === 'study2work' ? ' detail-body--study2work' : ''}`);
    const prose = await body(item.bodyMarkdown);
    prose.classList.add('project-prose');
    if (item.slug === 'study2work') prose.classList.add('study2work-prose');
    const gallery = array(item.payload.gallery);
    if (gallery.length) {
      const section = el('section', 'project-gallery');
      section.dataset.projectGallery = '';
      const sectionTitle = el('h2', undefined, translated(item, 'title'));
      sectionTitle.id = 'project-gallery-title';
      section.setAttribute('aria-labelledby', sectionTitle.id);
      section.append(sectionTitle);
      const grid = el('div', 'project-gallery__grid');
      gallery.forEach((raw) => { const data = record(raw); const src = asset(data.file); if (!src) return; const figure = el('figure'); const img = el('img'); img.dataset.projectScreenshot = ''; img.src = src; img.alt = text(data.alt, text(data.altEn)); img.loading = 'lazy'; img.decoding = 'async'; figure.append(img, el('figcaption', undefined, text(data.caption, text(data.captionEn)))); grid.append(figure); });
      section.append(grid); prose.append(section);
    }
    const relatedCases = textArray(item.payload.caseSlugs).map((caseSlug) => entry('cases', caseSlug).data).filter((record): record is PublicEntry => Boolean(record));
    if (relatedCases.length) {
      const section = el('section', 'detail-section'); section.append(el('h2', undefined, label('project.relatedCases', locale === 'en' ? 'Related case studies' : 'Case study liên quan')));
      const grid = el('div', 'grid case-grid'); relatedCases.forEach((record) => grid.append(contentCard(record, 'cases')));
      section.append(grid); prose.append(section);
    }
    const aside = el('aside', 'detail-sidebar');
    aside.setAttribute('aria-label', label('project.detailsAria', locale === 'en' ? 'Project details' : 'Thông tin dự án'));
    if (item.slug === 'study2work') {
      const statusPanel = el('section', 'content-panel study2work-status-panel');
      statusPanel.append(el('p', 's2w-kicker', label('project.liveCheck', 'Kiểm tra ngày {date}').replace('{date}', label('project.liveCheckDate', '30/10/2026'))),
        el('h2', undefined, label('project.liveCheckTitle', 'Phạm vi triển khai hiện tại')),
        el('p', undefined, label('project.liveCheckSummary', '')),
        el('p', undefined, label('project.liveCheckLimit', '')));
      const repo = href(label('project.openRepository', locale === 'en' ? 'Open repository' : 'Mở repository') + ' ↗', 'https://github.com/daovanhung-dev/Study2Work', 's2w-repo-link');
      statusPanel.append(repo); aside.append(statusPanel);
    }
    const technology = el('section', 'content-panel');
    technology.append(el('h2', undefined, label('project.mainTechnology', locale === 'en' ? 'Key technologies' : 'Công nghệ chính')));
    const tags = el('div', 'tag-list'); textArray(item.payload.stack).forEach((value) => tags.append(el('span', 'tag', value)));
    technology.append(tags); aside.append(technology);
    const scope = el('section', 'content-panel');
    scope.append(el('h2', undefined, label('project.verificationScope', locale === 'en' ? 'Verification scope' : 'Phạm vi kiểm chứng')), statusBadge(item));
    const limitations = textArray(item.payload.limitations);
    if (limitations.length) { const list = el('ul', 'project-limitations'); limitations.forEach((value) => list.append(el('li', undefined, value))); scope.append(list); }
    aside.append(scope);
    if (array(item.payload.featureProofs).length) {
      const features = el('section', 'content-panel');
      features.append(el('h2', undefined, label('project.featureStatus', locale === 'en' ? 'Feature status' : 'Trạng thái tính năng')));
      const list = el('ul');
      array(item.payload.featureProofs).forEach((raw) => { const feature = record(raw); const row = el('li'); row.append(el('strong', undefined, text(feature.label))); if (feature.state) row.append(document.createTextNode(' · ' + text(feature.state))); if (feature.limitation) row.append(el('p', undefined, text(feature.limitation))); list.append(row); });
      features.append(list); aside.append(features);
    }
    const references = evidenceList(textArray(item.payload.evidenceIds), true);
    aside.append(references);
    if (textArray(item.payload.repositoryIds).includes('restricted-project')) {
      const scopePanel = el('section', 'content-panel'); scopePanel.append(el('h2', undefined, label('project.publicScope', locale === 'en' ? 'Public scope' : 'Phạm vi công khai')), el('p', undefined, label('project.publicScopeNote', ''))); aside.append(scopePanel);
    }
    layout.append(prose, aside); page.append(layout); return page;
  }
  if (type === 'experiences') {
    page.className = 'page-shell experience-detail-page';
    page.classList.add(`experience-detail-page--${item.slug}`);
    page.dataset.experienceId = item.slug;
    page.append(href(label('experience.allBack', locale === 'en' ? 'All experience' : 'Tất cả kinh nghiệm'), (locale === 'en' ? 'en/' : '') + 'experience', 'eyebrow-link'));
    const hasMedia = array(record(item.payload.companyMedia).photos).length > 0;
    const hero = el('header', 'experience-detail-hero' + (hasMedia ? ' experience-detail-hero--media' : ''));
    const heroCopy = el('div', 'experience-detail-hero__copy');
    heroCopy.append(el('span', 'eyebrow experience-detail__company', translated(item, 'organization')),
      el('h1', undefined, translated(item, 'role')),
      el('p', 'page-lede', translated(item, 'summary')));
    const meta = el('div', 'detail-header__meta');
    [text(item.payload.period), textArray(item.payload.technologies).join(' · ')].filter(Boolean).forEach((value) => meta.append(el('span', undefined, value)));
    heroCopy.append(meta); hero.append(heroCopy);
    const photos = array(record(item.payload.companyMedia).photos);
    const photo = record(photos[0]); const src = asset(photo.file);
    const media = record(item.payload.companyMedia);
    const logo = record(media.logo);
    if (src) {
      const figure = el('figure', 'experience-detail__photo'); const img = el('img'); img.src = src; img.alt = text(photo.alt); img.width = Number(photo.width) || 0; img.height = Number(photo.height) || 0; figure.append(img);
      const caption = el('figcaption', 'experience-detail__caption');
      const logoUrl = asset(logo.file);
      if (logoUrl && text(logo.sourceUrl)) {
        const logoLink = href('', text(logo.sourceUrl), 'experience-detail__logo');
        logoLink.setAttribute('aria-label', label('experience.companyLogoSource', locale === 'en' ? 'Organization logo source' : 'Nguồn logo đơn vị'));
        const logoImg = el('img'); logoImg.src = logoUrl; logoImg.alt = text(logo.alt); if (Number(logo.width)) logoImg.width = Number(logo.width); if (Number(logo.height)) logoImg.height = Number(logo.height); logoLink.append(logoImg); caption.append(logoLink);
      }
      const captionText = el('span', 'experience-detail__caption-copy');
      captionText.append(document.createTextNode(text(photo.caption)));
      if (text(photo.sourceUrl)) captionText.append(document.createTextNode(' · '), href(label('experience.photoSource', locale === 'en' ? 'Photo source' : 'Nguồn ảnh') + ' ↗', text(photo.sourceUrl)));
      caption.append(captionText); figure.append(caption); hero.append(figure);
    }
    page.append(hero);
    const layout = el('div', 'detail-body experience-detail-body');
    const prose = await body(item.bodyMarkdown); prose.classList.add('experience-detail-prose');
    if (locale === 'en') {
      const contributions = textArray(item.payload.contributions);
      if (contributions.length) { const section = el('section'); section.append(el('h2', undefined, label('experience.contributions', 'Contributions'))); const list = el('ul'); contributions.forEach((value) => list.append(el('li', undefined, value))); section.append(list); prose.append(section); }
    }
    const aside = el('aside', 'detail-sidebar experience-detail__facts');
    aside.setAttribute('aria-label', label('experience.roleFacts', locale === 'en' ? 'Role details' : 'Thông tin vai trò'));
    const facts = el('section', 'content-panel');
    facts.append(el('span', 'eyebrow', label('experience.roleFacts', locale === 'en' ? 'Role details' : 'Thông tin vai trò')),
      el('h2', undefined, translated(item, 'role')));
    const dl = el('dl');
    for (const [term, value] of [[label('experience.organization', locale === 'en' ? 'Organization' : 'Tổ chức'), translated(item, 'organization')], [label('experience.time', locale === 'en' ? 'Period' : 'Thời gian'), text(item.payload.period)], [label('experience.technologies', locale === 'en' ? 'Technologies' : 'Công nghệ'), textArray(item.payload.technologies).join(' · ')]]) {
      dl.append(el('dt', undefined, term), el('dd', undefined, value));
    }
    facts.append(dl); aside.append(facts);
    const contextId = item.slug === 'fpt' ? 'experience.fpt.context' : item.slug === 'vnua-study' ? 'experience.vnua.context' : item.slug === 'maiatech' ? 'experience.maiatech.context' : '';
    const contextLabel = contextId ? label(contextId + 'Label', '') : '';
    const contextUrl = contextId ? label(contextId + 'Url', '') : '';
    const contextLink = contextId ? label(contextId + 'Link', '') : '';
    if (contextLabel && contextUrl) { const context = el('section', 'content-panel experience-detail__company-facts'); context.append(el('span', 'eyebrow', label('experience.organizationInfo', locale === 'en' ? 'Organization information' : 'Thông tin đơn vị')), el('h2', undefined, contextLabel), href(contextLink + ' ↗', contextUrl)); aside.append(context); }
    const related = textArray(item.payload.projectSlugs).map((projectSlug) => entry('projects', projectSlug).data).filter((record): record is PublicEntry => Boolean(record));
    if (related.length) { const panel = el('section', 'content-panel'); panel.append(el('span', 'eyebrow', label('experience.relatedProjectsLabel', locale === 'en' ? 'Related projects' : 'Dự án liên quan'))); const list = el('ul'); related.forEach((project) => { const row = el('li'); row.append(href(translated(project, 'title') + ' →', contentHref('projects', project.slug))); list.append(row); }); panel.append(list); aside.append(panel); }
    layout.append(prose, aside); page.append(layout); return page;
  }
  if (type === 'cases' || type === 'articles') {
    const isCase = type === 'cases';
    const header = el('header', 'detail-header');
    header.append(href(label(isCase ? 'case.all' : 'article.all', locale === 'en' ? 'All writing' : 'Tất cả bài viết'), (locale === 'en' ? 'en/' : '') + (isCase ? 'case-studies' : 'articles'), 'eyebrow-link'));
    header.append(el('span', 'eyebrow', isCase ? label('case.analysis', 'PHÂN TÍCH') : text(item.payload.category, label('articles.eyebrow', 'BÀI VIẾT'))),
      el('h1', undefined, translated(item, 'title', 'label')),
      el('p', 'page-lede', translated(item, isCase ? 'context' : 'summary') || translated(item, 'summary')));
    const meta = el('div', 'detail-header__meta');
    [translated(item, 'role')].filter(Boolean).forEach((value) => meta.append(el('span', undefined, value)));
    if (isCase) meta.append(statusBadge(item));
    header.append(meta); page.append(header);
    if (type === 'cases') {
      const sections: Array<[string, string]> = [
        ['context', label('case.context', locale === 'en' ? 'Context' : 'Bối cảnh')],
        ['constraints', label('case.constraints', locale === 'en' ? 'Constraints' : 'Ràng buộc')],
        ['role', label('case.role', locale === 'en' ? 'Role' : 'Vai trò')],
        ['approach', label('case.approach', locale === 'en' ? 'Approach' : 'Cách tiếp cận')],
        ...(array(item.payload.decisions).length ? [['decisions', label('case.decisions', locale === 'en' ? 'Decisions' : 'Quyết định')] as [string, string]] : []),
        ['verification', label('case.verification', locale === 'en' ? 'Verification' : 'Kiểm chứng')],
        ['result', label('case.result', locale === 'en' ? 'Result' : 'Kết quả')],
        ['limitations', label('case.limitations', locale === 'en' ? 'Limitations' : 'Giới hạn')],
        ...(textArray(item.payload.evidenceIds).length ? [['evidence', label('case.references', locale === 'en' ? 'References' : 'Nguồn tham khảo')] as [string, string]] : []),
      ];
      const layout = el('div', 'case-layout section');
      const toc = el('nav', 'case-toc'); toc.setAttribute('aria-label', label('case.tocAria', locale === 'en' ? 'In this case study' : 'Trong case study'));
      toc.append(el('h2', undefined, label('case.tocTitle', locale === 'en' ? 'In this case' : 'Trong bài')));
      const links = el('ul'); sections.forEach(([id, caption]) => { const row = el('li'); row.append(href(caption, '#' + id)); links.append(row); }); toc.append(links);
      const content = el('article', 'case-content');
      for (const [key, caption] of sections) {
        const section = el('section'); section.id = key; section.append(el('h2', undefined, caption));
        const value = item.payload[key];
        if (key === 'role') section.append(el('p', undefined, translated(item, 'role')));
        else if (key === 'decisions') {
          const list = el('ul'); array(value).forEach((raw) => { const decision = record(raw); const row = el('li'); row.append(el('strong', undefined, text(decision.decision))); if (text(decision.rationale)) row.append(document.createTextNode(' — ' + text(decision.rationale))); list.append(row); }); section.append(list);
        } else if (Array.isArray(value)) {
          const list = el(key === 'approach' ? 'ol' : 'ul'); textArray(value).forEach((line) => list.append(el('li', undefined, line))); section.append(list);
        } else if (typeof value === 'string' && value.trim()) section.append(el('p', undefined, value));
        else if (key === 'evidence') section.append(evidenceList(textArray(item.payload.evidenceIds), false, false));
        content.append(section);
      }
      const bodyContent = await body(item.bodyMarkdown);
      while (bodyContent.firstChild) content.append(bodyContent.firstChild);
      const relatedProjects = textArray(item.payload.projectSlugs).map((projectSlug) => entry('projects', projectSlug).data).filter((record): record is PublicEntry => Boolean(record));
      if (relatedProjects.length) {
        const related = el('section');
        related.append(el('h2', undefined, label('case.relatedProjects', locale === 'en' ? 'Related projects' : 'Dự án liên quan')));
        const grid = el('div', 'grid project-grid');
        relatedProjects.forEach((project) => grid.append(projectCard(project)));
        related.append(grid); content.append(related);
      }
      const relatedCases = textArray(item.payload.relatedCaseSlugs).map((caseSlug) => entry('cases', caseSlug).data).filter((record): record is PublicEntry => Boolean(record));
      if (relatedCases.length) {
        const related = el('section');
        related.append(el('h2', undefined, label('case.relatedCases', locale === 'en' ? 'Related case studies' : 'Case study liên quan')));
        const relatedList = el('ul');
        relatedCases.forEach((caseEntry) => { const row = el('li'); row.append(href(translated(caseEntry, 'title') + ' →', contentHref('cases', caseEntry.slug))); relatedList.append(row); });
        related.append(relatedList); content.append(related);
      }
      layout.append(toc, content); page.append(layout); return page;
    }
    const bodyContent = await body(item.bodyMarkdown); bodyContent.classList.add('article-content');
    const cover = image(item, 'coverImage'); if (cover) { const figure = el('figure', 'article-cover'); figure.append(cover); page.append(figure); }
    page.append(bodyContent); return page;
  }
  page.append(href(label('labs.back', 'Tất cả ghi chú'), (locale === 'en' ? 'en/' : '') + 'labs', 'eyebrow-link'));
  page.append(detailHeader(translated(item, 'title'), translated(item, 'description'), textArray(item.payload.topics)));
  const labBody = await body(item.bodyMarkdown);
  labBody.classList.add('lab-report');
  page.append(labBody); return page;
}

async function runbook(slug?: string): Promise<HTMLElement> {
  const page = el('div', 'page-shell ubuntu-page ubuntu-page--runbook');
  const item = all('ubuntu-server')[0];
  if (locale === 'en' && item?.missingTranslationKeys?.length) translationFallbackUsed = true;
  const guides = all('ubuntu-guides');
  if (slug) {
    const guide = guides.find((row) => row.slug === slug);
    if (guide) {
      page.append(href(label('labs.back', locale === 'en' ? 'All technical notes' : 'Tất cả ghi chú'), 'ubuntu-server', 'eyebrow-link'));
      page.append(detailHeader(translated(guide, 'title'), translated(guide, 'summary'), [text(guide.payload.level), text(guide.payload.risk), text(guide.payload.minutes) ? `${text(guide.payload.minutes)} phút` : '']));
      const note = text(guide.payload.note);
      if (note) { const aside = el('p', 'ubuntu-runbook-safety', note); page.append(aside); }
      array(guide.payload.commands).forEach((raw) => {
        const data = record(raw);
        const panel = el('section', 'content-panel ubuntu-guide-command');
        panel.append(el('h2', undefined, text(data.title)));
        const pre = el('pre');
        const code = el('code', text(data.lang) ? `language-${text(data.lang)}` : undefined, text(data.code));
        pre.append(code);
        panel.append(pre, el('p', undefined, text(data.why)));
        panel.querySelectorAll<HTMLButtonElement>('[data-copy-command]').forEach((button) => button.remove());
        const copyButton = el('button', 'button button--quiet', label('runbook.copyAction', 'Sao chép câu lệnh'));
        copyButton.type = 'button';
        copyButton.addEventListener('click', async () => {
          try { await navigator.clipboard.writeText(text(data.code)); copyButton.textContent = label('runbook.copied', 'Đã sao chép ✓'); }
          catch { copyButton.textContent = label('runbook.copyFailed', 'Không thể sao chép'); }
        });
        panel.append(copyButton); page.append(panel);
      });
      return page;
    }
    return notFound();
  }

  const breadcrumb = el('nav', 'ubuntu-breadcrumb');
  breadcrumb.setAttribute('aria-label', label('runbook.breadcrumb', 'Đường dẫn'));
  breadcrumb.append(href(label('nav.labs', 'Labs'), 'labs'), el('span', undefined, '/'));
  const current = el('span', undefined, 'Ubuntu Server'); current.setAttribute('aria-current', 'page'); breadcrumb.append(current);
  page.append(breadcrumb);

  const article = await body(item?.bodyMarkdown || '');
  article.classList.add('ubuntu-runbook-body');
  article.id = 'ubuntu-runbook-content';
  const title = article.querySelector('h1')?.textContent?.trim() || text(item?.payload.title, 'Ubuntu Server');
  const chapters = [...article.querySelectorAll<HTMLHeadingElement>(':scope > h2')]
    .filter((heading) => /^\d{2}\./.test(heading.textContent?.trim() || ''));

  const hero = el('header', 'ubuntu-runbook-hero');
  const kicker = el('p', 'ubuntu-runbook-kicker');
  kicker.append(document.createTextNode('UBUNTU SERVER '), el('span', undefined, '/'), document.createTextNode(' RUNBOOK'));
  hero.append(kicker, el('h1', undefined, title), el('p', 'ubuntu-runbook-lede', text(item?.payload.description)));
  const badges = el('div', 'ubuntu-runbook-badges');
  badges.append(
    el('span', undefined, label('runbook.stepsCount', '{count} bước thao tác').replace('{count}', String(chapters.length))),
    el('span', undefined, text(item?.payload.status)),
    el('span', undefined, `v${text(item?.payload.version)} · ${label('runbook.reviewed', 'rà soát')} ${text(item?.payload.verified_on)}`),
  );
  hero.append(badges);
  const start = el('a', 'ubuntu-runbook-start', label('runbook.start', 'Bắt đầu từ bước 1') + ' ↓');
  start.href = chapters[0] ? '#' + chapters[0].id : '#ubuntu-runbook-content';
  hero.append(start);
  page.append(hero);

  const aliasKey = new URLSearchParams(location.search).get('legacy');
  const alias = ubuntuAliases.find((candidate) => candidate.slug === aliasKey);
  const legacyNote = el('div', 'ubuntu-legacy-topic-note');
  legacyNote.id = 'ubuntu-legacy-topic-note'; legacyNote.setAttribute('role', 'note'); legacyNote.setAttribute('aria-live', 'polite'); legacyNote.hidden = true;
  if (alias?.notice) {
    const copyNode = el('div'); copyNode.append(el('strong', undefined, label('runbook.legacyTitle', 'URL hướng dẫn cũ')), el('p', undefined, alias.notice));
    const open = href(label('runbook.legacyOpen', 'Mở phần liên quan'), '#ubuntu-runbook-content');
    const hide = el('button', undefined, label('runbook.legacyHide', 'Ẩn')); hide.type = 'button'; hide.setAttribute('aria-label', label('runbook.hideNotice', 'Ẩn thông báo'));
    hide.addEventListener('click', () => { legacyNote.hidden = true; });
    legacyNote.append(copyNode, open, hide); legacyNote.hidden = false;
  }
  page.append(legacyNote);

  const workspace = el('div', 'ubuntu-runbook-workspace');
  const sidebar = el('aside', 'ubuntu-runbook-sidebar');
  sidebar.setAttribute('aria-label', label('runbook.sidebar', 'Điều hướng runbook'));
  const toc = el('nav', 'ubuntu-runbook-toc');
  toc.setAttribute('aria-label', label('runbook.toc', 'Các bước trong runbook'));
  toc.append(el('p', 'ubuntu-runbook-overline', label('runbook.contents', 'MỤC LỤC')));
  const chapterList = el('ol');
  chapters.forEach((chapter) => {
    const row = el('li');
    const link = el('a'); link.href = '#' + chapter.id;
    const number = chapter.textContent?.match(/^(\d{2})\./)?.[1] || '';
    link.append(el('span', undefined, number), el('span', undefined, (chapter.textContent || '').replace(/^\d{2}\.\s*/, '')));
    row.append(link); chapterList.append(row);
  });
  toc.append(chapterList); sidebar.append(toc);
  const safety = el('p', 'ubuntu-runbook-safety');
  safety.append(el('strong', undefined, label('runbook.safetyTitle', 'Trước khi chạy lệnh:')), document.createTextNode(' ' + label('runbook.safety', 'kiểm tra đúng máy, user, IP và giữ một đường truy cập dự phòng.')));
  sidebar.append(safety);

  const main = el('div', 'ubuntu-runbook-main');
  const searchbox = el('div', 'ubuntu-runbook-searchbox');
  const searchLabel = el('label', 'ubuntu-runbook-search');
  const search = el('input'); search.type = 'search'; search.id = 'ubuntu-runbook-search'; search.autocomplete = 'off';
  search.placeholder = label('runbook.searchPlaceholder', 'Tìm SSH, DNS, PostgreSQL, systemd…');
  search.setAttribute('aria-label', label('runbook.searchLabel', 'Tìm trong runbook Ubuntu Server'));
  search.setAttribute('aria-controls', 'ubuntu-runbook-search-results');
  searchLabel.append(search, el('kbd', undefined, '/')); searchbox.append(searchLabel);
  const status = el('span', 'ubuntu-runbook-search-status'); status.id = 'ubuntu-runbook-search-status'; status.setAttribute('aria-live', 'polite');
  const results = el('div', 'ubuntu-runbook-search-results'); results.id = 'ubuntu-runbook-search-results'; results.hidden = true;
  results.append(el('p', 'ubuntu-runbook-overline', label('runbook.resultLabel', 'KẾT QUẢ')));
  const resultList = el('ol'); results.append(resultList); searchbox.append(status, results);
  main.append(searchbox, article); workspace.append(sidebar, main); page.append(workspace);

  const normalize = (value: string) => value.toLocaleLowerCase('vi').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
  const headings = [...article.querySelectorAll<HTMLHeadingElement>('h2, h3, h4')];
  const searchIndex = headings.map((heading) => {
    const level = Number(heading.tagName.slice(1));
    const parts = [heading.textContent || ''];
    let sibling = heading.nextElementSibling;
    while (sibling) {
      const siblingHeading = /^H([1-6])$/.exec(sibling.tagName);
      if (siblingHeading && Number(siblingHeading[1]) <= level) break;
      parts.push(sibling.textContent || ''); sibling = sibling.nextElementSibling;
    }
    const content = parts.join(' ');
    return { heading, normalized: normalize(content) };
  });
  const renderSearch = () => {
    const term = normalize(search.value.trim()); resultList.replaceChildren();
    if (!term) { results.hidden = true; status.textContent = ''; return; }
    const matches = searchIndex.filter((candidate) => candidate.normalized.includes(term));
    matches.slice(0, 20).forEach((match) => { const row = el('li'); const link = el('a', undefined, match.heading.textContent || 'Mục trong runbook'); link.href = '#' + match.heading.id; row.append(link); resultList.append(row); });
    results.hidden = false;
    status.textContent = matches.length
      ? label('runbook.resultCount', '{count} mục phù hợp').replace('{count}', String(matches.length))
      : label('runbook.resultEmpty', 'Không tìm thấy nội dung phù hợp');
    if (!matches.length) resultList.append(el('li', undefined, label('runbook.searchTip', 'Thử từ khóa như SSH, PostgreSQL hoặc systemd.')));
  };
  search.addEventListener('input', renderSearch);
  resultList.addEventListener('click', (event) => {
    if ((event.target as HTMLElement).closest('a')) { search.value = ''; renderSearch(); }
  });
  document.addEventListener('keydown', (event) => {
    if (!page.isConnected || event.altKey) return;
    const target = event.target as HTMLElement | null;
    const editing = Boolean(target?.closest('input,textarea,[contenteditable]'));
    if (((event.key === '/' && !editing) || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k'))) { event.preventDefault(); search.focus(); }
    if (event.key === 'Escape' && document.activeElement === search) { search.blur(); search.value = ''; renderSearch(); }
  });
  article.querySelectorAll<HTMLElement>('blockquote').forEach((quote) => {
    if (/DỪNG|RỦI RO|KHÔNG ĐƯỢC|NGUY HIỂM|PHẠM VI/i.test(quote.textContent || '')) quote.classList.add('ubuntu-runbook-warning');
  });
  article.querySelectorAll<HTMLPreElement>('pre').forEach((pre) => {
    const code = pre.querySelector('code'); if (!code) return;
    pre.tabIndex = 0;
    const language = code.className.match(/language-([\w-]+)/)?.[1] || 'text';
    const wrapper = el('div', 'ubuntu-runbook-code'); const toolbar = el('div', 'ubuntu-runbook-code__bar');
    toolbar.append(el('span', undefined, language.toUpperCase()));
    const button = el('button', 'ubuntu-runbook-copy', label('runbook.copy', 'Sao chép khối mã'));
    button.type = 'button'; button.setAttribute('aria-label', `${label('runbook.copy', 'Sao chép khối mã')} ${language}`);
    button.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(code.innerText); button.textContent = label('runbook.copied', 'Đã sao chép ✓'); }
      catch { button.textContent = label('runbook.copyFailed', 'Không thể sao chép'); }
    });
    toolbar.append(button); pre.before(wrapper); wrapper.append(toolbar, pre);
  });
  return page;
}

function notFound(): HTMLElement {
  const node = el('section', 'not-found');
  node.append(el('span', 'not-found__code', '404 / NOT FOUND'), el('h1', undefined, label('404.heading', 'Không tìm thấy trang này.')), el('p', undefined, label('404.lede', 'Nội dung chưa được xuất bản hoặc liên kết không còn tồn tại.')), href(label('404.home', 'Về trang chủ') + ' →', locale === 'en' ? 'en' : '/', 'button button--primary'));
  return node;
}

function updateHead(title: string, description: string, canonicalPath: string, missing: boolean): void {
  document.title = title;
  for (const [selector, value] of [['meta[name="description"]', description], ['meta[property="og:title"]', title], ['meta[property="og:description"]', description], ['meta[property="og:url"]', new URL(canonicalPath, siteOrigin).href], ['meta[name="twitter:title"]', title], ['meta[name="twitter:description"]', description]]) {
    const meta = document.querySelector<HTMLMetaElement>(selector);
    if (meta) meta.content = value;
  }
  let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!canonical) { canonical = el('link'); canonical.rel = 'canonical'; document.head.append(canonical); }
  canonical.href = new URL(canonicalPath, siteOrigin).href;
  const seo = record(publicSettings.seo);
  const socialImage = asset(seo.socialImageFile);
  if (socialImage) {
    const image = document.querySelector<HTMLMetaElement>('meta[property="og:image"]');
    if (image) image.content = socialImage;
    const twitterImage = document.querySelector<HTMLMetaElement>('meta[name="twitter:image"]');
    if (twitterImage) twitterImage.content = socialImage;
  }
  const faviconPath = asset(record(publicSettings.branding).faviconFile);
  if (faviconPath) {
    const favicon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (favicon) favicon.href = faviconPath;
  }
  let robots = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
  if (missing) {
    if (!robots) { robots = el('meta'); robots.name = 'robots'; document.head.append(robots); }
    robots.content = 'noindex, nofollow';
  }
}

function updateNavigation(): void {
  const nav = document.querySelector<HTMLElement>('[data-primary-nav]');
  if (!nav) return;
  const settings = publicSettings;
  const branding = record(settings.branding);
  const profile = all('profile')[0];
  const brandName = text(branding.name) || translated(profile, 'name') || label('common.brand', 'Đào Văn Hùng');
  const brandImage = asset(branding.markFile || profile?.payload.brandImageFile);
  const brand = document.querySelector<HTMLAnchorElement>('[data-site-brand]');
  const brandNameNode = document.querySelector<HTMLElement>('[data-site-brand-name]');
  const brandImageNode = document.querySelector<HTMLImageElement>('[data-site-brand-image]');
  if (brand) {
    brand.href = path(locale === 'en' ? 'en' : '');
    brand.setAttribute('aria-label', label('common.home', 'Trang chủ'));
  }
  if (brandNameNode) brandNameNode.textContent = brandName;
  if (brandImageNode && brandImage) brandImageNode.src = brandImage;
  const footer = record(settings.footer);
  const footerCopyright = document.querySelector<HTMLElement>('[data-site-footer-copyright]');
  const footerNote = document.querySelector<HTMLElement>('[data-site-footer-note]');
  const footerContact = document.querySelector<HTMLAnchorElement>('[data-site-footer-contact]');
  if (footerCopyright) footerCopyright.textContent = `© ${new Date().getFullYear()} ${brandName}`;
  const footerNoteValue = locale === 'en' ? text(footer.noteEn) : text(footer.note);
  if (footerNote) footerNote.textContent = footerNoteValue || label('footer.note', '');
  if (footerContact) {
    footerContact.href = path((locale === 'en' ? 'en/' : '') + text(footer.contactHref, 'contact').replace(/^\/+/, ''));
    footerContact.firstChild!.textContent = (locale === 'en' ? text(footer.contactTextEn) : text(footer.contactText)) || label('common.contact', 'Liên hệ');
  }
  const language = nav.querySelector<HTMLAnchorElement>('.language-switch');
  const theme = nav.querySelector('.theme-toggle');
  nav.replaceChildren();
  const configured = array(settings.navigation);
  const defaults = [
    { label: label('nav.about', 'Giới thiệu'), href: '/about' },
    { label: label('nav.experience', 'Kinh nghiệm'), href: '/experience' },
    { label: label('nav.projects', 'Dự án'), href: '/projects' },
    { label: label('nav.skills', 'Năng lực'), href: '/skills' },
    { label: label('nav.cases', 'Bài viết'), href: '/articles' },
    { label: label('nav.labs', 'Labs'), href: '/labs' },
    { label: label('common.contact', 'Liên hệ'), href: '/contact' },
  ];
  (configured.length ? configured : defaults).forEach((raw) => {
    const item = record(raw);
    const destination = text(item.href).replace(/^\/+/, '');
    if (!destination || destination.startsWith('admin/')) return;
    const anchor = href(text(item.label), (locale === 'en' ? 'en/' : '') + destination);
    anchor.className = 'primary-nav__link';
    nav.append(anchor);
  });
  if (language) {
    const local = location.pathname.replace(base, '').replace(/^\/+/, '').replace(/^en\/?/, '').replace(/\/+$/, '');
    language.href = path((locale === 'en' ? '' : 'en/') + local) + location.search;
    language.lang = locale === 'en' ? 'vi' : 'en';
    const short = language.querySelector('span');
    if (short) short.textContent = locale === 'en' ? 'VI' : 'EN';
    nav.append(language);
  }
  if (theme) nav.append(theme);
}

function bindInteractions(): void {
  root?.querySelectorAll<HTMLButtonElement>('[data-project-filter]').forEach((button) => {
    button.addEventListener('click', () => {
      const filter = button.dataset.projectFilter || 'all';
      root.querySelectorAll<HTMLElement>('[data-project-card]').forEach((card) => { card.hidden = filter !== 'all' && card.dataset.category !== filter; });
      root.querySelectorAll('[data-project-filter]').forEach((item) => item.setAttribute('aria-pressed', String(item === button)));
      const url = new URL(location.href);
      if (filter === 'all') url.searchParams.delete('group'); else url.searchParams.set('group', filter);
      history.replaceState({}, '', url);
      const visible = [...root.querySelectorAll<HTMLElement>('[data-project-card]')].filter((card) => !card.hidden).length;
      const status = root.querySelector<HTMLElement>('[data-project-filter-status]');
      if (status) status.textContent = label('projects.filterStatus', locale === 'en' ? 'Showing {count} projects.' : 'Đang hiển thị {count} dự án.').replace('{count}', String(visible));
    });
  });
  root?.querySelectorAll<HTMLButtonElement>('[data-article-filter]').forEach((button) => {
    button.addEventListener('click', () => {
      const filter = button.dataset.articleFilter || 'all';
      root.querySelectorAll<HTMLElement>('[data-article-kind]').forEach((card) => { card.hidden = filter !== 'all' && card.dataset.articleKind !== filter; });
      root.querySelectorAll('[data-article-filter]').forEach((item) => item.setAttribute('aria-pressed', String(item === button)));
    });
  });
  root?.querySelectorAll<HTMLButtonElement>('[data-retry]').forEach((button) => button.addEventListener('click', () => void boot()));
}

function route(): { page: string; slug?: string; type?: PortfolioContentType } {
  const pathname = location.pathname.replace(base, '').replace(/^\/+|\/+$/g, '');
  locale = pathname === 'en' || pathname.startsWith('en/') ? 'en' : 'vi';
  const local = locale === 'en' ? pathname.replace(/^en\/?/, '') : pathname;
  const parts = local.split('/').filter(Boolean);
  const querySlug = new URLSearchParams(location.search).get('slug') || undefined;
  if (!parts.length) return { page: 'home' };
  const section = parts[0];
  const slug = parts[1] || querySlug;
  if (section === 'projects') return { page: slug ? 'project-detail' : 'projects', type: 'projects', slug };
  if (section === 'experience') return { page: slug ? 'experience-detail' : 'experiences', type: 'experiences', slug };
  if (section === 'case-studies') return { page: slug ? 'article-detail' : 'cases', type: 'cases', slug };
  if (section === 'articles') return { page: slug ? 'article-detail' : 'articles', type: 'articles', slug };
  if (section === 'labs') return { page: slug ? 'lab-detail' : 'labs', type: 'labs', slug };
  if (section === 'ubuntu-server') return { page: 'runbook', slug };
  if (['about', 'skills', 'contact'].includes(section)) return { page: section };
  return { page: 'not-found' };
}

async function snapshot(language: ContentLocale): Promise<{ entries: PublicEntry[]; redirects: PublicRedirect[] }> {
  const response = await fetch(PORTFOLIO_CONTENT_API_URL + '/snapshot?locale=' + language, {
    headers: { accept: 'application/json' }, cache: 'no-store', credentials: 'omit', mode: 'cors',
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  const value = await response.json() as { entries?: PublicEntry[]; redirects?: PublicRedirect[] };
  if (!Array.isArray(value.entries)) throw new Error('API không trả về snapshot nội dung.');
  return {
    entries: value.entries.filter((item) => contentTypes.has(item.contentType)),
    redirects: Array.isArray(value.redirects) ? value.redirects : [],
  };
}

async function boot(): Promise<void> {
  if (!root) return;
  root.dataset.liveState = 'loading';
  root.replaceChildren(el('section', 'live-site-state', 'Đang tải nội dung mới nhất…'));
  try {
    const currentRoute = route();
    const current = await snapshot(locale);
    const vietnamese = locale === 'vi' ? current : await snapshot('vi');
    activeEntries = current.entries;
    vietnameseEntries = vietnamese.entries;
    redirects = current.redirects;
    const localPath = location.pathname.slice(base.length) || '/';
    const currentPath = localPath + location.search;
    const redirect = redirects.find((item) => item.sourcePath === currentPath);
    if (redirect) {
      location.replace(base + redirect.destinationPath.replace(/^\/+/, ''));
      return;
    }
    const copyEntry = list('site-copy').find((item) => item.slug === 'public-copy');
    copy = record(copyEntry?.payload.strings) as Record<string, string>;
    publicSettings = record(list('site-settings').find((item) => item.slug === 'public-site')?.payload);
    updateNavigation();
    let content: HTMLElement;
    const seo = record(publicSettings.seo);
    const siteName = text(seo.siteName) || label('meta.siteName', 'Đào Văn Hùng');
    let title = siteName;
    let description = text(seo.defaultDescription) || label('home.description', 'Hồ sơ năng lực kỹ thuật của Đào Văn Hùng.');
    let canonical = location.pathname + location.search;
    let missing = false;
    translationFallbackUsed = false;
    if (currentRoute.page === 'home') {
      content = home(); title = label('home.title', title); description = label('home.description', description); canonical = path(locale === 'en' ? 'en' : '');
    } else if (['projects', 'experiences', 'skills', 'cases', 'articles', 'labs', 'about', 'contact'].includes(currentRoute.page)) {
      content = listPage(currentRoute.page as 'projects' | 'experiences' | 'skills' | 'cases' | 'articles' | 'labs' | 'about' | 'contact');
      const info: Record<string, [string, string, string]> = {
        projects: ['projects.title', 'projects.description', 'projects'],
        experiences: ['experience.title', 'experience.description', 'experience'],
        skills: ['skills.title', 'skills.description', 'skills'],
        cases: ['cases.title', 'cases.description', 'case-studies'],
        articles: ['articles.title', 'articles.description', 'articles'],
        labs: ['labs.title', 'labs.description', 'labs'],
        about: ['about.title', 'about.description', 'about'],
        contact: ['contact.title', 'contact.description', 'contact'],
      };
      const [titleKey, descriptionKey, segment] = info[currentRoute.page];
      title = label(titleKey, title) + ' — ' + title;
      description = label(descriptionKey, description);
      canonical = path((locale === 'en' ? 'en/' : '') + segment) + (['articles', 'projects'].includes(currentRoute.page) && location.search ? location.search : '');
    } else if (currentRoute.type && currentRoute.slug && currentRoute.page.endsWith('-detail')) {
      content = await detailPage(currentRoute.type as 'projects' | 'experiences' | 'cases' | 'articles' | 'labs', currentRoute.slug);
      const selected = entry(currentRoute.type, currentRoute.slug).data;
      missing = content.classList.contains('not-found');
      title = (selected ? translated(selected, currentRoute.type === 'experiences' ? 'organization' : 'title', 'label') : '404') + ' — ' + title;
      description = selected ? translated(selected, currentRoute.type === 'labs' ? 'description' : currentRoute.type === 'experiences' ? 'summary' : 'context', 'summary') : label('404.description', 'Không tìm thấy trang.');
      if (currentRoute.type === 'cases' || currentRoute.type === 'articles' || currentRoute.type === 'projects' || currentRoute.type === 'experiences' || currentRoute.type === 'labs') {
        const segment = currentRoute.type === 'experiences' ? 'experience'
          : currentRoute.type === 'cases' ? 'case-studies' : currentRoute.type;
        canonical = path((locale === 'en' ? 'en/' : '') + segment) + '?slug=' + encodeURIComponent(currentRoute.slug);
      }
    } else if (currentRoute.page === 'runbook') {
      content = await runbook(currentRoute.slug);
      title = 'Ubuntu Server — ' + title;
      description = label('runbook.description', 'Hướng dẫn Ubuntu Server');
      canonical = path((locale === 'en' ? 'en/' : '') + 'ubuntu-server') + (currentRoute.slug ? '?slug=' + encodeURIComponent(currentRoute.slug) : '');
    } else {
      content = notFound(); missing = true; title = '404 — ' + title;
    }
    if (locale === 'en' && translationFallbackUsed) content.prepend(translationNotice());
    root.replaceChildren(content);
    root.dataset.liveState = missing ? 'not-found' : 'ready';
    updateHead(title, description, canonical, missing);
    bindInteractions();
  } catch (error) {
    const state = el('section', 'live-site-state__error');
    state.setAttribute('role', 'alert');
    state.append(el('h1', undefined, label('live.errorTitle', 'Không tải được nội dung')), el('p', undefined, label('live.errorDescription', 'Portfolio chưa kết nối được với kho nội dung. Hãy kiểm tra kết nối rồi thử lại.')));
    const button = el('button', 'button button--primary', label('live.retry', 'Thử tải lại'));
    button.type = 'button'; button.dataset.retry = ''; button.addEventListener('click', () => void boot()); state.append(button);
    const message = el('small', undefined, error instanceof Error ? error.message : 'Lỗi kết nối');
    message.hidden = true; state.append(message);
    root.replaceChildren(state);
    root.dataset.liveState = 'error';
  }
}

void boot();
