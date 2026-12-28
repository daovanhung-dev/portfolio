import DOMPurify from 'dompurify';
import type { Editor, JSONContent } from '@tiptap/core';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import {
  authClient,
  getAuthToken,
  portfolioApi,
  PortfolioApiError,
  PORTFOLIO_CONTENT_API_URL,
  type ContentLocale,
  type PortfolioContentEntry,
  type PortfolioContentRevision,
  type PortfolioPublication,
  type PortfolioContentType,
  type ContentStatus,
} from '../lib/portfolio-content-api';

const initialized = new WeakSet<HTMLElement>();
const typeLabels: Record<PortfolioContentType, string> = {
  profile: 'Hồ sơ cá nhân',
  projects: 'Dự án',
  experiences: 'Kinh nghiệm',
  cases: 'Case study',
  articles: 'Bài viết',
  capabilities: 'Năng lực',
  labs: 'Labs và bài viết',
  education: 'Học vấn',
  contact: 'Liên hệ',
  'ubuntu-server': 'Ubuntu Server',
  evidence: 'Bằng chứng công khai',
  repositories: 'Kho mã nguồn',
  'ubuntu-guides': 'Chương runbook',
  'site-copy': 'Nội dung giao diện công khai',
  'site-settings': 'Cấu hình chung',
};
const titleFields: Partial<Record<PortfolioContentType, string>> = {
  profile: 'name', projects: 'title', experiences: 'role', cases: 'title',
  capabilities: 'label', labs: 'title', education: 'institution',
  contact: 'email', 'ubuntu-server': 'title', evidence: 'id', repositories: 'name', 'ubuntu-guides': 'title',
  articles: 'title', 'site-settings': 'name',
};
const summaryFields: Partial<Record<PortfolioContentType, string>> = {
  profile: 'summary', projects: 'summary', experiences: 'summary', cases: 'context',
  capabilities: 'summary', labs: 'description', education: 'field', 'ubuntu-server': 'description',
  evidence: 'note', 'ubuntu-guides': 'summary',
};
const summaryLabels: Partial<Record<PortfolioContentType, string>> = {
  profile: 'Tóm tắt hồ sơ', projects: 'Tóm tắt dự án', experiences: 'Mô tả vai trò',
  cases: 'Bối cảnh', capabilities: 'Mô tả ngắn', labs: 'Mô tả', education: 'Chuyên ngành', 'ubuntu-server': 'Mô tả tài liệu',
};

const templates: Record<PortfolioContentType, Record<string, unknown>> = {
  profile: {
    name: '', shortName: '', portraitFile: 'AVT.jpg', brandImageFile: 'AVT2.jpg', role: '', headline: '', supportingStatement: '', availability: '', summary: '',
    responsibilityStatement: '', aboutProjectSlugs: [], principles: [], workflow: [], focusAreas: [], evidenceIds: [],
  },
  projects: {
    id: '', title: '', category: '', filterGroup: '', role: '', period: '', summary: '', status: 'source-only',
    repositoryIds: [], evidenceIds: [], featureProofs: [], stack: [], availability: 'unknown', limitations: [], caseSlugs: [],
    featured: false, featuredOnHome: false,
  },
  experiences: {
    id: '', organization: '', role: '', period: '', order: 1, displayOnExperiencePage: true, detailPage: true,
    summary: '', technologies: [], evidenceIds: [], projectSlugs: [], attribution: 'mixed',
  },
  cases: {
    id: '', title: '', projectSlugs: [], context: '', constraints: [], role: '', roleAttribution: 'mixed',
    approach: [], decisions: [], verification: '', result: '', evidenceIds: [], status: 'source-only', limitations: [], featured: false,
  },
  capabilities: { id: '', label: '', summary: '', projectSlugs: [], evidenceIds: [], state: 'partial' },
  articles: { id: '', title: '', category: '', summary: '', tags: [], featured: false, status: 'draft' },
  labs: { id: '', title: '', description: '', topics: [], evidenceIds: [], state: 'learning', limitations: [] },
  education: { institution: '', field: '', cohort: '', graduation: '', evidenceIds: [] },
  contact: { email: '', links: [], evidenceIds: [] },
  'ubuntu-server': {
    title: '', description: '', date: '', tags: [], category: '', status: 'draft', version: '1.0',
    verified_on: '', content_type: 'runbook', source_policy: '',
  },
  evidence: { id: '', kind: 'unverified', repoId: '', path: '', commitSha: '', branch: '', url: '', observedAt: '', note: '', publicSafe: true },
  repositories: { id: '', name: '', url: '', state: 'available' },
  'ubuntu-guides': { id: '', slug: '', group: 'setup', order: 1, title: '', summary: '', level: '', risk: 'low', minutes: 1, tags: [], commands: [], note: '' },
  'site-copy': { strings: {} },
  'site-settings': { name: '', navigation: [], footer: {}, branding: {}, seo: {}, homeSections: [] },
};
const objectArrayFields = new Set(['principles', 'principlesEn', 'featureProofs', 'decisions', 'decisionsEn', 'links', 'gallery', 'photos', 'commands']);
const spreadsheetHeaders = ['id', 'contentId', 'contentType', 'slug', 'locale', 'status', 'sortOrder', 'version', 'updatedAt', 'title', 'summary', 'bodyMarkdown', 'markdownFile', 'payloadJson'];

interface ImportRow {
  id?: string;
  expectedVersion?: number;
  entry: {
    contentType: PortfolioContentType;
    slug: string;
    locale: ContentLocale;
    payload: Record<string, unknown>;
    bodyMarkdown: string;
    bodyFormat: 'markdown' | 'tiptap';
    status: ContentStatus;
    sortOrder: number;
  };
  markdownFile?: string;
}

function requiredElement<T extends Element>(root: HTMLElement, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error('Missing admin element: ' + selector);
  return element;
}

function field(labelText: string, name: string, value = '', options: { required?: boolean; help?: string } = {}): HTMLLabelElement {
  const label = document.createElement('label');
  label.className = 'admin-field';
  label.append(document.createTextNode(labelText));
  const input = document.createElement('input');
  input.name = name;
  input.value = value;
  input.autocomplete = 'off';
  if (options.required) input.required = true;
  label.append(input);
  if (options.help) {
    const help = document.createElement('small');
    help.textContent = options.help;
    label.append(help);
  }
  return label;
}

function humanizeField(key: string): string {
  return key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/^./, (letter) => letter.toUpperCase());
}

function slugFromTitle(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'd')
    .toLocaleLowerCase('en').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 90);
}

function downloadFile(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function parseMarkdownFile(source: string): { metadata: Record<string, unknown>; markdown: string } {
  const normalized = source.replace(/^\uFEFF/, '');
  if (!normalized.startsWith('---\n') && !normalized.startsWith('---\r\n')) {
    return { metadata: {}, markdown: normalized };
  }
  const match = normalized.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) throw new Error('YAML front matter chưa có dấu kết thúc --- hợp lệ.');
  const metadata = parseYaml(match[1]);
  if (metadata !== undefined && (typeof metadata !== 'object' || metadata === null || Array.isArray(metadata))) {
    throw new Error('YAML front matter phải là object.');
  }
  return { metadata: (metadata || {}) as Record<string, unknown>, markdown: normalized.slice(match[0].length) };
}

function safeSpreadsheetText(value: unknown, row: number, column: string, allowFormulaLikeText = false): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') {
    const item = value as Record<string, unknown>;
    if ('formula' in item || 'sharedFormula' in item) {
      throw new Error(`Dòng ${row}, cột ${column}: không nhập ô có công thức Excel.`);
    }
    if (Array.isArray(item.richText)) {
      return item.richText.map((part) => typeof part === 'object' && part && 'text' in part ? String(part.text) : '').join('');
    }
    if ('text' in item && typeof item.text === 'string') return item.text;
    throw new Error(`Dòng ${row}, cột ${column}: kiểu ô không được hỗ trợ.`);
  }
  const textValue = String(value);
  if (typeof value === 'string' && !allowFormulaLikeText && /^[\s=+\-@]/.test(textValue)) {
    throw new Error(`Dòng ${row}, cột ${column}: giá trị bắt đầu bằng ký hiệu công thức Excel.`);
  }
  return textValue;
}

function appendPayloadField(parent: HTMLElement, key: string, value: unknown, path: string[], omit: Set<string>): void {
  if (omit.has(key)) return;
  const labelText = humanizeField(key);
  if (Array.isArray(value)) {
    const label = document.createElement('label');
    label.className = 'admin-field admin-field--structured-array';
    label.append(document.createTextNode(labelText));
    const textarea = document.createElement('textarea');
    textarea.rows = Math.max(3, Math.min(10, value.length + 1));
    textarea.spellcheck = false;
    textarea.dataset.payloadPath = JSON.stringify([...path, key]);
    textarea.dataset.payloadType = objectArrayFields.has(key) || value.some((item) => typeof item === 'object' && item !== null)
      ? 'json-array' : 'string-array';
    textarea.value = objectArrayFields.has(key) || value.some((item) => typeof item === 'object' && item !== null)
      ? JSON.stringify(value, null, 2)
      : value.map((item) => String(item)).join('\n');
    label.append(textarea);
    const help = document.createElement('small');
    help.textContent = textarea.dataset.payloadType === 'json-array'
      ? 'Danh sách đối tượng có cấu trúc; sửa từng mục trong mảng JSON.'
      : 'Mỗi dòng là một mục. Xóa dòng để bỏ mục khỏi danh sách.';
    label.append(help);
    parent.append(label);
    return;
  }
  if (typeof value === 'object' && value !== null) {
    const group = document.createElement('fieldset');
    group.className = 'admin-fieldset';
    const legend = document.createElement('legend');
    legend.textContent = labelText;
    group.append(legend);
    for (const [childKey, childValue] of Object.entries(value)) {
      appendPayloadField(group, childKey, childValue, [...path, key], new Set());
    }
    parent.append(group);
    return;
  }
  const label = document.createElement('label');
  label.className = 'admin-field';
  label.append(document.createTextNode(labelText));
  let control: HTMLInputElement | HTMLTextAreaElement;
  if (typeof value === 'boolean') {
    const checkboxLabel = document.createElement('span');
    checkboxLabel.className = 'admin-checkbox-field';
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = value;
    control = checkbox;
    checkboxLabel.append(checkbox, document.createTextNode('Bật'));
    label.append(checkboxLabel);
  } else if (typeof value === 'number') {
    const input = document.createElement('input');
    input.type = 'number';
    input.value = String(value);
    control = input;
    label.append(input);
  } else {
    const stringValue = typeof value === 'string' ? value : '';
    if (stringValue.length > 110 || stringValue.includes('\n')) {
      const textarea = document.createElement('textarea');
      textarea.rows = stringValue.includes('\n') ? 5 : 3;
      textarea.value = stringValue;
      control = textarea;
      label.append(textarea);
    } else {
      const input = document.createElement('input');
      input.type = 'text';
      input.value = stringValue;
      control = input;
      label.append(input);
    }
  }
  control.dataset.payloadPath = JSON.stringify([...path, key]);
  control.dataset.payloadType = typeof value;
  parent.append(label);
}

function renderPayloadFields(parent: HTMLElement, payload: Record<string, unknown>, omit: Set<string>): void {
  for (const [key, value] of Object.entries(payload)) {
    if (omit.has(key)) continue;
    if (key === 'navigation' && Array.isArray(value)) {
      const label = document.createElement('label');
      label.className = 'admin-field admin-field--structured-array';
      label.append(document.createTextNode('Liên kết điều hướng'));
      const textarea = document.createElement('textarea');
      textarea.rows = Math.max(4, Math.min(10, value.length + 1));
      textarea.spellcheck = false;
      textarea.dataset.payloadPath = JSON.stringify(['navigation']);
      textarea.dataset.payloadType = 'navigation-list';
      textarea.value = value.map((raw) => {
        const item = typeof raw === 'object' && raw !== null ? raw as Record<string, unknown> : {};
        return String(item.label || '') + ' | ' + String(item.href || '');
      }).join('\n');
      label.append(textarea);
      const help = document.createElement('small');
      help.textContent = 'Mỗi dòng ghi một nhãn và đường dẫn cùng website, theo dạng: Dự án | /projects';
      label.append(help);
      parent.append(label);
      continue;
    }
    if (key === 'homeSections' && Array.isArray(value)) {
      const group = document.createElement('fieldset');
      group.className = 'admin-fieldset';
      const legend = document.createElement('legend');
      legend.textContent = 'Các phần hiển thị trên trang chủ';
      group.append(legend);
      const names: Record<string, string> = {
        hero: 'Giới thiệu chính', projects: 'Dự án nổi bật', experience: 'Kinh nghiệm',
        expertise: 'Nguyên tắc làm việc', articles: 'Bài viết và phân tích',
      };
      for (const [fallbackOrder, id] of Object.keys(names).entries()) {
        const setting = value.find((raw) => typeof raw === 'object' && raw !== null && (raw as Record<string, unknown>).id === id) as Record<string, unknown> | undefined;
        const row = document.createElement('div');
        row.className = 'admin-home-section-setting';
        const checkLabel = document.createElement('label');
        checkLabel.className = 'admin-checkbox-field';
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.checked = setting?.visible !== false;
        checkbox.dataset.homeSection = id;
        checkLabel.append(checkbox, document.createTextNode(names[id]));
        const order = document.createElement('label');
        order.className = 'admin-field admin-field--compact';
        order.append(document.createTextNode('Thứ tự'));
        const orderInput = document.createElement('input');
        orderInput.type = 'number';
        orderInput.step = '1';
        orderInput.value = String(typeof setting?.order === 'number' ? setting.order : fallbackOrder);
        orderInput.dataset.homeSectionOrder = id;
        order.append(orderInput);
        row.append(checkLabel, order);
        group.append(row);
      }
      parent.append(group);
      continue;
    }
    appendPayloadField(parent, key, value, [], omit);
  }
}

function writePayloadPath(target: Record<string, unknown>, path: string[], value: unknown): void {
  let record: Record<string, unknown> = target;
  for (const key of path.slice(0, -1)) {
    const child = record[key];
    if (typeof child !== 'object' || child === null || Array.isArray(child)) return;
    record = child as Record<string, unknown>;
  }
  const key = path[path.length - 1];
  if (key) record[key] = value;
}

function statusName(status: PortfolioContentEntry['status']): string {
  return ({ draft: 'Bản nháp', published: 'Đã xuất bản', archived: 'Đã lưu trữ' })[status];
}

function entryTitle(entry: PortfolioContentEntry): string {
  const key = titleFields[entry.contentType];
  const value = key ? entry.payload[key] : null;
  return typeof value === 'string' && value.trim() ? value : entry.slug;
}

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh',
  }).format(date);
}

function defaultDocument(markdown: string): JSONContent {
  const content = markdown.trim()
    ? [{ type: 'paragraph', content: [{ type: 'text', text: markdown }] }]
    : [{ type: 'paragraph' }];
  return { type: 'doc', content };
}

function makeAdminContent(): void {
  const rootNode = document.querySelector<HTMLElement>('[data-admin-root]');
  if (!rootNode || initialized.has(rootNode)) return;
  const root: HTMLElement = rootNode;
  if (initialized.has(root)) return;
  initialized.add(root);

  const loginPanel = requiredElement<HTMLElement>(root, '[data-admin-login]');
  const loginForm = requiredElement<HTMLFormElement>(root, '[data-admin-login-form]');
  const loginMessage = requiredElement<HTMLElement>(root, '[data-admin-login-message]');
  const workspace = requiredElement<HTMLElement>(root, '[data-admin-workspace]');
  const workspaceMessage = requiredElement<HTMLElement>(root, '[data-admin-workspace-message]');
  const overview = requiredElement<HTMLElement>(root, '[data-admin-overview]');
  const recordList = requiredElement<HTMLElement>(root, '[data-admin-record-list]');
  const recordForm = requiredElement<HTMLFormElement>(root, '[data-admin-record-form]');
  const editorFields = requiredElement<HTMLElement>(root, '[data-admin-editor-fields]');
  const editorContent = requiredElement<HTMLElement>(root, '[data-admin-editor-content]');
  const editorPreview = requiredElement<HTMLElement>(root, '[data-admin-preview]');
  const payloadInput = requiredElement<HTMLTextAreaElement>(root, '[name="payload"]');
  const typeSelect = requiredElement<HTMLSelectElement>(root, '[data-admin-type]');
  const statusFilter = requiredElement<HTMLSelectElement>(root, '[data-admin-status]');
  const showDeleted = requiredElement<HTMLInputElement>(root, '[data-admin-show-deleted]');
  const mediaList = requiredElement<HTMLElement>(root, '[data-admin-media-list]');
  const mediaMessage = requiredElement<HTMLElement>(root, '[data-admin-media-message]');
  const publications = requiredElement<HTMLElement>(root, '[data-admin-publications]');
  const revisions = requiredElement<HTMLElement>(root, '[data-admin-revisions]');
  const searchInput = requiredElement<HTMLInputElement>(root, '[data-admin-search]');
  const importPreview = requiredElement<HTMLElement>(root, '[data-admin-import-preview]');
  const importSummary = requiredElement<HTMLElement>(root, '[data-admin-import-summary]');
  const importRows = requiredElement<HTMLOListElement>(root, '[data-admin-import-rows]');
  const importFileInput = requiredElement<HTMLInputElement>(root, '[data-admin-xlsx-import]');
  const sidecarInput = requiredElement<HTMLInputElement>(root, '[data-admin-xlsx-sidecar]');
  const sortSelect = requiredElement<HTMLSelectElement>(root, '[data-admin-sort]');

  let locale: ContentLocale = 'vi';
  let records: PortfolioContentEntry[] = [];
  let allRecords: PortfolioContentEntry[] = [];
  let selected: PortfolioContentEntry | null = null;
  let editor: Editor | null = null;
  let editorGeneration = 0;
  let unsaved = false;
  let selectedMedia: { publicUrl: string; altText: string } | null = null;
  const selectedIds = new Set<string>();
  let currentPage = 1;
  const pageSize = 20;
  let pendingImport: ImportRow[] = [];
  let sidecarMarkdown = new Map<string, string>();

  function setActiveModule(type: PortfolioContentType): void {
    requiredElement<HTMLElement>(root, '[data-admin-module-title]').textContent = typeLabels[type];
    requiredElement<HTMLElement>(root, '[data-admin-breadcrumb-current]').textContent = typeLabels[type];
    root.querySelector<HTMLButtonElement>('[data-admin-nav-dashboard]')?.removeAttribute('aria-current');
    root.querySelectorAll<HTMLButtonElement>('[data-admin-nav-type]').forEach((button) => {
      if (button.dataset.adminNavType === type) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
  }

  function notice(message: string, isError = false): void {
    workspaceMessage.textContent = message;
    workspaceMessage.classList.toggle('is-error', isError);
  }

  function login(text = ''): void {
    workspace.hidden = true;
    loginPanel.hidden = false;
    loginMessage.textContent = text;
    loginForm.reset();
  }

  async function token(): Promise<string> {
    return getAuthToken();
  }

  async function request<T = unknown>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
    try {
      return await portfolioApi<T>(path, { ...options, token: await token() });
    } catch (error) {
      if (error instanceof PortfolioApiError && error.status === 401) {
        await authClient.signOut();
        login('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
      }
      throw error;
    }
  }

  async function rawUpload(path: string, body: FormData): Promise<unknown> {
    const response = await fetch(PORTFOLIO_CONTENT_API_URL + path, {
      method: 'POST',
      headers: { authorization: 'Bearer ' + await token(), accept: 'application/json' },
      body,
    });
    const payload = await response.json().catch(() => null) as { error?: string } | null;
    if (!response.ok) throw new Error(payload?.error || 'Không tải được ảnh.');
    return payload;
  }

  function markUnsaved(): void {
    unsaved = true;
    recordForm.dataset.dirty = 'true';
  }

  function clearUnsaved(): void {
    unsaved = false;
    recordForm.dataset.dirty = 'false';
  }

  function confirmDiscard(): boolean {
    return !unsaved || window.confirm('Nội dung chưa lưu sẽ bị mất. Tiếp tục?');
  }

  function disposeEditor(): void {
    editorGeneration += 1;
    editor?.destroy();
    editor = null;
    editorContent.replaceChildren();
    editorPreview.replaceChildren();
    editorPreview.hidden = true;
    requiredElement<HTMLButtonElement>(root, '[data-admin-preview-toggle]').textContent = 'Xem trước';
  }

  function updatePreview(): void {
    if (!editor) return;
    editorPreview.innerHTML = DOMPurify.sanitize(editor.getHTML(), {
      USE_PROFILES: { html: true },
      ADD_ATTR: ['target', 'rel'],
    });
  }

  async function createEditor(entry?: PortfolioContentEntry): Promise<void> {
    disposeEditor();
    const generation = editorGeneration;
    const [core, imageExtension, tableExtension, tableCellExtension, tableHeaderExtension, tableRowExtension, starterKitExtension, codeBlockExtension, lowlightModule] = await Promise.all([
      import('@tiptap/core'),
      import('@tiptap/extension-image'),
      import('@tiptap/extension-table'),
      import('@tiptap/extension-table-cell'),
      import('@tiptap/extension-table-header'),
      import('@tiptap/extension-table-row'),
      import('@tiptap/starter-kit'),
      import('@tiptap/extension-code-block-lowlight'),
      import('lowlight'),
    ]);
    if (generation !== editorGeneration || recordForm.hidden) return;
    const initialDocument = entry?.bodyDocument;
    const initialMarkdown = entry?.bodyMarkdown || '';
    let legacyHtml = '';
    if (!initialDocument && entry?.bodyFormat === 'legacy-mdx' && initialMarkdown) {
      const { marked } = await import('marked');
      legacyHtml = DOMPurify.sanitize(String(marked.parse(initialMarkdown)));
    }
    const initial = initialDocument || (entry?.bodyFormat === 'legacy-mdx' && initialMarkdown
      ? legacyHtml
      : defaultDocument(initialMarkdown));
    if (generation !== editorGeneration || recordForm.hidden) return;
    editor = new core.Editor({
      element: editorContent,
      extensions: [
        starterKitExtension.default.configure({ codeBlock: false, link: { openOnClick: false, autolink: true, defaultProtocol: 'https' } }),
        codeBlockExtension.CodeBlockLowlight.configure({ lowlight: lowlightModule.createLowlight(lowlightModule.common) }),
        imageExtension.default.configure({ inline: false, allowBase64: false }),
        tableExtension.Table.configure({ resizable: true }), tableRowExtension.default,
        tableHeaderExtension.default, tableCellExtension.default,
      ],
      content: initial,
      editorProps: { attributes: { class: 'admin-editor-prose', 'aria-label': 'Nội dung rich text' } },
      onUpdate: () => { markUnsaved(); updatePreview(); },
    });
    updatePreview();
  }

  function titleValue(entry?: PortfolioContentEntry): string {
    const type = typeSelect.value as PortfolioContentType;
    const key = titleFields[type];
    const value = key ? entry?.payload[key] : null;
    return typeof value === 'string' ? value : '';
  }

  function summaryValue(entry?: PortfolioContentEntry): string {
    const type = typeSelect.value as PortfolioContentType;
    const key = type === 'capabilities' && locale === 'en' ? 'summaryEn' : summaryFields[type];
    const value = key ? entry?.payload[key] : null;
    return typeof value === 'string' ? value : '';
  }

  function renderOverview(all: PortfolioContentEntry[]): void {
    const active = all.filter((item) => !item.deletedAt);
    const counts = {
      projects: active.filter((item) => item.contentType === 'projects').length,
      experiences: active.filter((item) => item.contentType === 'experiences').length,
      articles: active.filter((item) => item.contentType === 'articles' || item.contentType === 'cases').length,
      notes: active.filter((item) => ['labs', 'ubuntu-server', 'ubuntu-guides'].includes(item.contentType)).length,
      published: active.filter((item) => item.status === 'published').length,
      draft: active.filter((item) => item.status === 'draft').length,
      archived: all.filter((item) => item.status === 'archived' || item.deletedAt).length,
      translated: all.filter((item) => item.locale === 'en' && !item.deletedAt).length,
    };
    const cells = [
      ['Dự án', counts.projects, 'module'],
      ['Kinh nghiệm', counts.experiences, 'module'],
      ['Bài viết và case study', counts.articles, 'module'],
      ['Ghi chú kỹ thuật', counts.notes, 'module'],
      ['Đã xuất bản', counts.published, 'visible'],
      ['Bản nháp', counts.draft, 'draft'],
      ['Đã lưu trữ', counts.archived, 'archived'],
      ['Bản tiếng Anh', counts.translated, 'translated'],
    ] as const;
    overview.replaceChildren();
    for (const [label, value, kind] of cells) {
      const card = document.createElement('article');
      card.className = 'admin-stat-card admin-stat-card--' + kind;
      const count = document.createElement('strong');
      count.textContent = String(value);
      const caption = document.createElement('span');
      caption.textContent = label;
      card.append(count, caption);
      overview.append(card);
    }
    const recent = [...active].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))[0];
    if (recent) {
      const note = document.createElement('p');
      note.className = 'admin-overview__recent';
      note.textContent = `Cập nhật gần nhất: ${entryTitle(recent)} · ${typeLabels[recent.contentType]} · ${formatDate(recent.updatedAt)}`;
      overview.append(note);
    }
    const shortcuts = document.createElement('nav');
    shortcuts.className = 'admin-quick-actions';
    shortcuts.setAttribute('aria-label', 'Thao tác quản trị nhanh');
    for (const [type, labelText] of [
      ['projects', 'Tạo dự án'], ['experiences', 'Thêm kinh nghiệm'], ['articles', 'Viết bài'],
      ['labs', 'Tạo ghi chú'], ['site-settings', 'Cấu hình website'],
    ] as const) {
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'button button--quiet'; button.textContent = labelText;
      button.addEventListener('click', () => {
        if (typeSelect.value !== type && !closeEditor()) return;
        typeSelect.value = type;
        typeSelect.dataset.previous = type;
        setActiveModule(type);
        selectedIds.clear();
        currentPage = 1;
        clearImportPreview();
        if (typeSelect.value === type) void refreshList().catch((error: unknown) => notice(error instanceof Error ? error.message : 'Không tải được danh sách.', true));
        void openEditor();
      });
      shortcuts.append(button);
    }
    overview.append(shortcuts);
  }

  function matchingRecords(): PortfolioContentEntry[] {
    const query = searchInput.value.trim().toLocaleLowerCase('vi');
    const filtered = records.filter((entry) => !query || [
      entryTitle(entry), entry.slug, entry.bodyMarkdown, JSON.stringify(entry.payload),
    ].join(' ').toLocaleLowerCase('vi').includes(query));
    filtered.sort((left, right) => {
      if (sortSelect.value === 'title') return entryTitle(left).localeCompare(entryTitle(right), 'vi');
      if (sortSelect.value === 'slug') return left.slug.localeCompare(right.slug, 'vi');
      return Date.parse(right.updatedAt) - Date.parse(left.updatedAt);
    });
    return filtered;
  }

  function renderList(): void {
    recordList.replaceChildren();
    const filtered = matchingRecords();
    const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
    currentPage = Math.min(currentPage, pageCount);
    const visible = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
    requiredElement<HTMLElement>(root, '[data-admin-selection-count]').textContent = `${selectedIds.size} mục đã chọn`;
    requiredElement<HTMLButtonElement>(root, '[data-admin-bulk-hide]').disabled = selectedIds.size === 0;
    requiredElement<HTMLButtonElement>(root, '[data-admin-bulk-publish]').disabled = !records.some((entry) => selectedIds.has(entry.id) && !entry.deletedAt && entry.status !== 'published');
    if (filtered.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'content-load-message';
      empty.textContent = records.length ? 'Không có nội dung khớp điều kiện tìm kiếm.' : 'Chưa có nội dung trong phân hệ này.';
      recordList.append(empty);
      return;
    }
    const tableWrap = document.createElement('div'); tableWrap.className = 'admin-table-scroll';
    const table = document.createElement('table'); table.className = 'admin-data-table';
    const head = document.createElement('thead'); const headRow = document.createElement('tr');
    const selectHead = document.createElement('th'); selectHead.scope = 'col';
    const selectPage = document.createElement('input'); selectPage.type = 'checkbox'; selectPage.setAttribute('aria-label', 'Chọn tất cả mục trên trang');
    selectPage.checked = visible.length > 0 && visible.every((entry) => selectedIds.has(entry.id));
    selectPage.addEventListener('change', () => {
      visible.forEach((entry) => selectPage.checked ? selectedIds.add(entry.id) : selectedIds.delete(entry.id));
      renderList();
    });
    selectHead.append(selectPage);
    for (const labelText of ['Nội dung', 'Slug', 'Trạng thái', 'Cập nhật', 'Thao tác']) {
      const th = document.createElement('th'); th.scope = 'col'; th.textContent = labelText; headRow.append(th);
    }
    headRow.insertBefore(selectHead, headRow.firstChild); head.append(headRow); table.append(head);
    const body = document.createElement('tbody');
    for (const entry of visible) {
      const row = document.createElement('tr');
      const selectCell = document.createElement('td');
      const checkbox = document.createElement('input'); checkbox.type = 'checkbox'; checkbox.checked = selectedIds.has(entry.id);
      checkbox.setAttribute('aria-label', `Chọn ${entryTitle(entry)}`);
      checkbox.addEventListener('change', () => {
        if (checkbox.checked) selectedIds.add(entry.id);
        else selectedIds.delete(entry.id);
        renderList();
      });
      selectCell.append(checkbox); row.append(selectCell);
      const titleCell = document.createElement('td');
      const title = document.createElement('strong'); title.textContent = entryTitle(entry);
      const sub = document.createElement('small'); sub.textContent = `${typeLabels[entry.contentType]} · ${entry.locale.toUpperCase()} · v${entry.version}` +
        (entry.publishedVersion ? ` · bản công khai v${entry.publishedVersion}` : '');
      const hasCounterpart = allRecords.some((candidate) => candidate.contentId === entry.contentId
        && candidate.locale !== entry.locale && !candidate.deletedAt);
      if (!hasCounterpart) sub.textContent += ` · Chưa có bản ${entry.locale === 'vi' ? 'EN' : 'VI'}`;
      titleCell.append(title, sub); row.append(titleCell);
      const slugCell = document.createElement('td'); slugCell.textContent = entry.slug; row.append(slugCell);
      const statusCell = document.createElement('td');
      const status = document.createElement('span'); status.className = 'admin-status admin-status--' + (entry.deletedAt ? 'archived' : entry.status);
      status.textContent = entry.deletedAt ? 'Đã ẩn' : statusName(entry.status); statusCell.append(status); row.append(statusCell);
      const updatedCell = document.createElement('td'); updatedCell.textContent = formatDate(entry.updatedAt); row.append(updatedCell);
      const actionsCell = document.createElement('td'); actionsCell.className = 'admin-table-actions';
      const edit = document.createElement('button'); edit.type = 'button'; edit.className = 'button button--quiet'; edit.textContent = 'Biên tập';
      edit.addEventListener('click', () => void openEditor(entry));
      const hide = document.createElement('button'); hide.type = 'button'; hide.className = 'button button--quiet';
      hide.textContent = entry.deletedAt ? 'Khôi phục' : 'Ẩn'; hide.addEventListener('click', () => void toggleArchived(entry));
      actionsCell.append(edit);
      if (!['profile', 'contact', 'site-copy', 'site-settings', 'evidence', 'repositories'].includes(entry.contentType)) {
        const duplicate = document.createElement('button'); duplicate.type = 'button'; duplicate.className = 'button button--quiet'; duplicate.textContent = 'Nhân bản';
        duplicate.addEventListener('click', () => void duplicateEntry(entry));
        actionsCell.append(duplicate);
      }
      actionsCell.append(hide); row.append(actionsCell); body.append(row);
    }
    table.append(body); tableWrap.append(table); recordList.append(tableWrap);
    const pagination = document.createElement('nav'); pagination.className = 'admin-pagination'; pagination.setAttribute('aria-label', 'Phân trang danh sách nội dung');
    const previous = document.createElement('button'); previous.type = 'button'; previous.className = 'button button--quiet'; previous.textContent = '← Trước'; previous.disabled = currentPage <= 1;
    previous.addEventListener('click', () => { currentPage -= 1; renderList(); });
    const pageLabel = document.createElement('span'); pageLabel.textContent = `Trang ${currentPage}/${pageCount} · ${filtered.length} mục`;
    const next = document.createElement('button'); next.type = 'button'; next.className = 'button button--quiet'; next.textContent = 'Tiếp →'; next.disabled = currentPage >= pageCount;
    next.addEventListener('click', () => { currentPage += 1; renderList(); });
    pagination.append(previous, pageLabel, next); recordList.append(pagination);
  }

  async function loadAll(): Promise<PortfolioContentEntry[]> {
    const all = await request<PortfolioContentEntry[]>('/content?includeDeleted=true');
    allRecords = all;
    renderOverview(all);
    return all;
  }

  async function refreshList(): Promise<void> {
    notice('Đang tải nội dung…');
    const params = new URLSearchParams({ type: typeSelect.value, locale });
    if (statusFilter.value) params.set('status', statusFilter.value);
    if (showDeleted.checked) params.set('includeDeleted', 'true');
    records = await request<PortfolioContentEntry[]>('/content?' + params.toString());
    await loadAll();
    renderList();
    notice('Đã tải ' + records.length + ' mục.');
  }

  async function refreshRevisions(entry: PortfolioContentEntry): Promise<void> {
    const history = await request<PortfolioContentRevision[]>('/content/' + encodeURIComponent(entry.id) + '/revisions');
    revisions.replaceChildren();
    const heading = document.createElement('h3');
    heading.textContent = 'Lịch sử phiên bản';
    revisions.append(heading);
    if (!history.length) {
      const empty = document.createElement('p'); empty.textContent = 'Chưa có phiên bản lưu.'; revisions.append(empty); return;
    }
    const list = document.createElement('ol'); list.className = 'admin-revision-list';
    for (const revision of history) {
      const item = document.createElement('li');
      const description = document.createElement('span');
      description.textContent = `v${revision.version} · ${statusName(revision.status)} · ${formatDate(revision.createdAt)}`;
      item.append(description);
      if (revision.version !== entry.version) {
        const restore = document.createElement('button');
        restore.type = 'button'; restore.className = 'text-link'; restore.textContent = 'Khôi phục';
        restore.addEventListener('click', () => void restoreVersion(entry, revision.version));
        item.append(restore);
      }
      list.append(item);
    }
    revisions.append(list);
  }

  async function openEditor(entry?: PortfolioContentEntry): Promise<void> {
    if (!confirmDiscard()) return;
    selected = entry || null;
    editorFields.replaceChildren();
    const heading = document.createElement('h3');
    heading.textContent = entry ? 'Biên tập nội dung' : 'Tạo nội dung mới';
    const type = document.createElement('p');
    type.className = 'admin-editor-type';
    type.textContent = `${typeLabels[typeSelect.value as PortfolioContentType]} · ${locale.toUpperCase()}`;
    editorFields.append(heading, type);
    const titleKey = titleFields[typeSelect.value as PortfolioContentType];
    if (titleKey) editorFields.append(field('Tên nội dung', 'entryTitle', titleValue(entry), { required: true }));
    const summaryKey = typeSelect.value === 'capabilities' && locale === 'en'
      ? 'summaryEn'
      : summaryFields[typeSelect.value as PortfolioContentType];
    if (summaryKey) editorFields.append(field(summaryLabels[typeSelect.value as PortfolioContentType] || 'Mô tả', 'entrySummary', summaryValue(entry)));
    const slugField = field('Đường dẫn nội bộ', 'slug', entry?.slug || '', { required: true, help: 'Dùng chữ thường, số và dấu gạch ngang.' });
    const slugInput = slugField.querySelector('input');
    if (slugInput) {
      slugInput.pattern = '[a-z0-9]+(?:-[a-z0-9]+)*';
      slugInput.maxLength = 90;
    }
    editorFields.append(slugField);
    const orderField = field('Thứ tự hiển thị', 'entrySortOrder', String(entry?.sortOrder || 0));
    const orderInput = orderField.querySelector('input');
    if (orderInput) { orderInput.type = 'number'; orderInput.step = '1'; }
    editorFields.append(orderField);
    const typeValue = typeSelect.value as PortfolioContentType;
    const initialPayload = entry?.payload || templates[typeValue];
    payloadInput.value = JSON.stringify(initialPayload, null, 2);
    const omitted = new Set([titleKey, summaryKey, ...(['projects', 'experiences', 'cases', 'capabilities', 'labs', 'evidence', 'repositories', 'ubuntu-guides'].includes(typeValue) ? ['id'] : [])].filter((key): key is string => Boolean(key)));
    const structuredHeading = document.createElement('h4');
    structuredHeading.className = 'admin-structured-heading';
    structuredHeading.textContent = typeValue === 'site-copy' ? 'Nội dung công khai theo ngôn ngữ' : 'Thông tin có cấu trúc';
    editorFields.append(structuredHeading);
    const payloadFields = document.createElement('div');
    payloadFields.className = 'admin-payload-fields';
    renderPayloadFields(payloadFields, initialPayload, omitted);
    if (!entry && slugInput) {
      let slugEdited = false;
      slugInput.addEventListener('input', () => { slugEdited = true; });
      const titleInput = recordForm.elements.namedItem('entryTitle');
      if (titleInput instanceof HTMLInputElement) {
        titleInput.addEventListener('input', () => { if (!slugEdited) slugInput.value = slugFromTitle(titleInput.value); });
      }
    }
    editorFields.append(payloadFields);
    if (typeValue === 'site-copy') {
      const searchLabel = document.createElement('label');
      searchLabel.className = 'admin-field admin-copy-search';
      searchLabel.textContent = 'Tìm trường nội dung';
      const searchInput = document.createElement('input');
      searchInput.type = 'search';
      searchInput.placeholder = 'Tìm theo tên khóa hoặc nội dung…';
      searchInput.autocomplete = 'off';
      searchLabel.append(searchInput);
      editorFields.insertBefore(searchLabel, payloadFields);
      searchInput.addEventListener('input', () => {
        const query = searchInput.value.trim().toLocaleLowerCase('vi');
        for (const control of editorFields.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('[data-payload-path]')) {
          const container = control.closest<HTMLElement>('.admin-field');
          if (container) {
            const value = (container.textContent || '') + ' ' + control.value;
            container.hidden = Boolean(query) && !value.toLocaleLowerCase('vi').includes(query);
          }
        }
      });
    }
    const saveButton = requiredElement<HTMLButtonElement>(root, '[data-admin-save]');
    saveButton.disabled = true;
    recordForm.hidden = false;
    requiredElement<HTMLButtonElement>(root, '[data-admin-copy-preview]').hidden = !entry;
    const publishButton = requiredElement<HTMLButtonElement>(root, '[data-admin-publish]');
    publishButton.hidden = !entry;
    publishButton.textContent = entry?.status === 'published' ? 'Xuất bản lại' : 'Xuất bản ngay';
    clearUnsaved();
    try {
      await createEditor(entry);
      saveButton.disabled = false;
    } catch (error) {
      saveButton.disabled = false;
      notice(error instanceof Error ? error.message : 'Không tải được trình soạn thảo.', true);
    }
    if (entry) void refreshRevisions(entry).catch((error: unknown) => notice(error instanceof Error ? error.message : 'Không tải được lịch sử.', true));
    else revisions.replaceChildren();
    requiredElement<HTMLButtonElement>(root, '[data-admin-markdown-export]').disabled = !entry;
    recordForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function closeEditor(): boolean {
    if (!confirmDiscard()) return false;
    selected = null;
    disposeEditor();
    recordForm.hidden = true;
    editorFields.replaceChildren();
    revisions.replaceChildren();
    clearUnsaved();
    return true;
  }

  function buildPayload(): Record<string, unknown> {
    const parsed: unknown = JSON.parse(payloadInput.value || '{}');
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new Error('Dữ liệu JSON phải là một object.');
    }
    const payload = { ...(parsed as Record<string, unknown>) };
    for (const control of recordForm.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('[data-payload-path]')) {
      const path = JSON.parse(control.dataset.payloadPath || '[]') as string[];
      const kind = control.dataset.payloadType;
      let value: unknown = control.value;
      if (kind === 'boolean' && control instanceof HTMLInputElement) value = control.checked;
      else if (kind === 'number') value = control.value === '' ? 0 : Number(control.value);
      else if (kind === 'string-array') value = control.value.split('\n').map((item) => item.trim()).filter(Boolean);
      else if (kind === 'navigation-list') {
        value = control.value.split('\n').map((line) => line.trim()).filter(Boolean).map((line, index) => {
          const separator = line.indexOf('|');
          const label = separator >= 0 ? line.slice(0, separator).trim() : '';
          const href = separator >= 0 ? line.slice(separator + 1).trim() : '';
          if (!label || !href.startsWith('/') || href.startsWith('//') || /^\/admin(?:\/|$)/i.test(href)) {
            throw new Error(`Liên kết điều hướng dòng ${index + 1} cần có nhãn và đường dẫn nội bộ hợp lệ.`);
          }
          return { label, href };
        });
      }
      else if (kind === 'json-array') {
        try { value = JSON.parse(control.value || '[]') as unknown; }
        catch { throw new Error('Danh sách ' + path.join(' · ') + ' phải là JSON hợp lệ.'); }
        if (!Array.isArray(value)) throw new Error('Danh sách ' + path.join(' · ') + ' phải là một mảng.');
      }
      writePayloadPath(payload, path, value);
    }
    if (typeSelect.value === 'site-settings') {
      payload.homeSections = [...recordForm.querySelectorAll<HTMLInputElement>('[data-home-section]')]
        .map((checkbox) => {
          const id = checkbox.dataset.homeSection || '';
          const orderInput = recordForm.querySelector<HTMLInputElement>(`[data-home-section-order="${CSS.escape(id)}"]`);
          const order = Number(orderInput?.value || '0');
          if (!Number.isInteger(order)) throw new Error('Thứ tự phần trang chủ phải là số nguyên.');
          return { id, visible: checkbox.checked, order };
        });
    }
    const type = typeSelect.value as PortfolioContentType;
    const titleKey = titleFields[type];
    const summaryKey = type === 'capabilities' && locale === 'en' ? 'summaryEn' : summaryFields[type];
    const titleInput = recordForm.elements.namedItem('entryTitle');
    const summaryInput = recordForm.elements.namedItem('entrySummary');
    if (titleKey && titleInput instanceof HTMLInputElement) payload[titleKey] = titleInput.value.trim();
    if (summaryKey && summaryInput instanceof HTMLInputElement && summaryInput.value.trim()) payload[summaryKey] = summaryInput.value.trim();
    const idInput = recordForm.elements.namedItem('slug');
    if (type === 'projects' || type === 'experiences' || type === 'cases' || type === 'articles' || type === 'capabilities' || type === 'labs' || type === 'evidence' || type === 'repositories' || type === 'ubuntu-guides') {
      if (idInput instanceof HTMLInputElement) payload.id = idInput.value.trim();
    }
    return payload;
  }

  async function persistRecord(): Promise<PortfolioContentEntry> {
    if (!editor) throw new Error('Trình soạn thảo chưa sẵn sàng.');
    const data = new FormData(recordForm);
    const slug = String(data.get('slug') || '').trim();
    const type = typeSelect.value as PortfolioContentType;
    const payload = buildPayload();
    const entry = {
      contentType: type,
      slug,
      locale,
      payload,
      bodyDocument: editor.getJSON(),
      bodyFormat: 'tiptap',
      status: 'draft',
      sortOrder: Number((recordForm.elements.namedItem('entrySortOrder') as HTMLInputElement | null)?.value || 0),
    };
    const saved = selected
      ? await request<PortfolioContentEntry>('/content/' + encodeURIComponent(selected.id), {
        method: 'PUT', body: { expectedVersion: selected.version, entry },
      })
      : await request<PortfolioContentEntry>('/content', { method: 'POST', body: entry });
    selected = saved;
    clearUnsaved();
    await refreshList();
    await refreshRevisions(saved);
    requiredElement<HTMLButtonElement>(root, '[data-admin-publish]').hidden = false;
    requiredElement<HTMLButtonElement>(root, '[data-admin-copy-preview]').hidden = false;
    return saved;
  }

  async function saveRecord(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    try {
      const saved = await persistRecord();
      notice('Đã lưu bản nháp v' + saved.version + '.');
    } catch (error) {
      notice(error instanceof Error ? error.message : 'Không lưu được nội dung.', true);
    }
  }

  async function publish(entry: PortfolioContentEntry): Promise<void> {
    try {
      notice('Đang cập nhật nội dung công khai từ Neon…');
      const result = await request<{ publicationId: string; status: string; workflowUrl?: string; message?: string }>(
        '/content/' + encodeURIComponent(entry.id) + '/publish', { method: 'POST' },
      );
      clearUnsaved();
      notice(result.message || 'Nội dung đã được xuất bản. Tải lại trang công khai để kiểm tra.');
      if (result.workflowUrl) window.open(result.workflowUrl, '_blank', 'noopener,noreferrer');
      await refreshList();
      const refreshed = records.find((item) => item.id === entry.id);
      if (refreshed) {
        selected = refreshed;
        await refreshRevisions(refreshed);
      }
      await refreshPublications();
      notice(result.message || 'Nội dung đã được xuất bản.');
    } catch (error) {
      notice(error instanceof Error ? error.message : 'Không thể xuất bản nội dung.', true);
      await refreshPublications().catch(() => undefined);
    }
  }

  async function restoreVersion(entry: PortfolioContentEntry, version: number): Promise<void> {
    if (!confirmDiscard()) return;
    if (!window.confirm(`Khôi phục phiên bản v${version}? Phiên bản hiện tại vẫn được giữ trong lịch sử.`)) return;
    try {
      const restored = await request<PortfolioContentEntry>(
        '/content/' + encodeURIComponent(entry.id) + '/revisions/' + version + '/restore', { method: 'POST' },
      );
      selected = restored;
      clearUnsaved();
      openEditor(restored);
      await refreshList();
      notice('Đã khôi phục phiên bản v' + version + ' thành bản v' + restored.version + '.');
    } catch (error) {
      notice(error instanceof Error ? error.message : 'Không thể khôi phục phiên bản.', true);
    }
  }

  async function toggleArchived(entry: PortfolioContentEntry): Promise<void> {
    const restore = Boolean(entry.deletedAt);
    if (!restore && !window.confirm(`Ẩn “${entryTitle(entry)}” khỏi bản công khai?`)) return;
    try {
      await request('/content/' + encodeURIComponent(entry.id) + (restore ? '/restore' : ''), {
        method: restore ? 'POST' : 'DELETE',
      });
      if (selected?.id === entry.id) closeEditor();
      await refreshList();
      notice(restore ? 'Đã khôi phục nội dung.' : 'Đã ẩn nội dung khỏi bản công khai.');
    } catch (error) {
      notice(error instanceof Error ? error.message : 'Không cập nhật được trạng thái.', true);
    }
  }

  async function duplicateEntry(entry: PortfolioContentEntry): Promise<void> {
    if (!window.confirm(`Tạo bản nháp mới từ “${entryTitle(entry)}”?`)) return;
    const titleKey = titleFields[entry.contentType];
    const payload = structuredClone(entry.payload);
    const title = titleKey && typeof payload[titleKey] === 'string' ? String(payload[titleKey]) : entry.slug;
    if (titleKey) payload[titleKey] = title + ' (bản sao)';
    let slug = slugFromTitle(title + '-ban-sao');
    if (!slug || slug === entry.slug) slug = entry.slug.slice(0, 80) + '-copy';
    let suffix = 2;
    while (records.some((item) => item.contentType === entry.contentType && item.locale === entry.locale && item.slug === slug)) {
      slug = slug.replace(/-\d+$/, '') + '-' + suffix;
      suffix += 1;
    }
    payload.id = slug;
    const duplicate = await request<PortfolioContentEntry>('/content', {
      method: 'POST',
      body: {
        contentType: entry.contentType, slug, locale: entry.locale, payload,
        bodyMarkdown: entry.bodyMarkdown, bodyFormat: entry.bodyFormat,
        bodyDocument: entry.bodyDocument, status: 'draft', sortOrder: entry.sortOrder + 1,
      },
    });
    selected = duplicate;
    await refreshList();
    await openEditor(duplicate);
    notice('Đã tạo bản nháp từ nội dung đã chọn.');
  }

  function publicUrl(entry: PortfolioContentEntry): string {
    const base = import.meta.env.BASE_URL.replace(/\/$/, '') + '/';
    const prefix = locale === 'en' ? 'en/' : '';
    const routes: Partial<Record<PortfolioContentType, string>> = {
      profile: 'about/', projects: 'projects/?slug=', experiences: 'experience/?slug=', cases: 'case-studies/?slug=',
      capabilities: 'skills/', labs: 'labs/?slug=', education: 'about/', contact: 'contact/',
      'ubuntu-server': 'ubuntu-server/', 'ubuntu-guides': 'ubuntu-server/?slug=',
      evidence: '', repositories: '', 'site-copy': '', articles: 'articles/?slug=', 'site-settings': '',
    };
    const route = routes[entry.contentType] || '';
    return base + prefix + route + (route.endsWith('?slug=') ? encodeURIComponent(entry.slug) : '');
  }

  function spreadsheetRow(entry: PortfolioContentEntry, markdownFile = '', markdownBody = entry.bodyMarkdown): unknown[] {
    const titleKey = titleFields[entry.contentType];
    const summaryKey = entry.contentType === 'capabilities' && entry.locale === 'en' ? 'summaryEn' : summaryFields[entry.contentType];
    return [entry.id, entry.contentId, entry.contentType, entry.slug, entry.locale, entry.status, entry.sortOrder,
      entry.version, entry.updatedAt, titleKey ? entry.payload[titleKey] || '' : '',
      summaryKey ? entry.payload[summaryKey] || '' : '', markdownBody, markdownFile, JSON.stringify(entry.payload)];
  }

  async function writeSpreadsheet(entries: PortfolioContentEntry[], template = false): Promise<void> {
    const exceljs = await import('exceljs');
    const workbook = new exceljs.Workbook();
    workbook.creator = 'Portfolio CMS';
    workbook.created = new Date();
    const worksheet = workbook.addWorksheet('Portfolio content');
    worksheet.addRow(spreadsheetHeaders);
    worksheet.views = [{ state: 'frozen', ySplit: 1 }];
    worksheet.autoFilter = { from: 'A1', to: `N${Math.max(entries.length + 1, 1)}` };
    worksheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    worksheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF23424A' } };
    worksheet.columns = [
      { width: 34 }, { width: 38 }, { width: 20 }, { width: 42 }, { width: 10 }, { width: 15 }, { width: 12 },
      { width: 12 }, { width: 25 }, { width: 36 }, { width: 48 }, { width: 60 }, { width: 48 }, { width: 80 },
    ];
    const sidecars: Record<string, Uint8Array> = {};
    if (!template) {
      for (const entry of entries) {
        const tooLong = entry.bodyMarkdown.length > 32_000;
        const markdownFile = tooLong ? `markdown/${entry.contentType}-${entry.slug}-${entry.locale}.md` : '';
        if (tooLong) sidecars[markdownFile] = strToU8(entry.bodyMarkdown);
        worksheet.addRow(spreadsheetRow(entry, markdownFile, tooLong ? '' : entry.bodyMarkdown));
      }
    }
    const buffer = new Uint8Array(await workbook.xlsx.writeBuffer());
    const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    downloadFile(`${typeSelect.value}-${locale}${template ? '-template' : ''}.xlsx`, new Blob([buffer], { type }));
    if (Object.keys(sidecars).length) {
      sidecars['README.txt'] = strToU8('Markdown nội dung dài đi kèm tệp Excel. Không đổi tên thư mục markdown/ hoặc các tệp được tham chiếu trong cột markdownFile.');
      downloadFile(`${typeSelect.value}-${locale}-markdown.zip`, new Blob([zipSync(sidecars)], { type: 'application/zip' }));
    }
  }

  function clearImportPreview(): void {
    pendingImport = [];
    sidecarMarkdown.clear();
    importFileInput.value = '';
    sidecarInput.value = '';
    importPreview.hidden = true;
    requiredElement<HTMLButtonElement>(root, '[data-admin-xlsx-confirm]').hidden = true;
    requiredElement<HTMLButtonElement>(root, '[data-admin-xlsx-cancel]').hidden = true;
  }

  function renderImportPreview(): void {
    importRows.replaceChildren();
    if (!pendingImport.length) { clearImportPreview(); return; }
    const missingSidecars = pendingImport.filter((row) => row.markdownFile && !row.entry.bodyMarkdown);
    importSummary.textContent = `${pendingImport.length} dòng · ${pendingImport.filter((row) => row.id).length} cập nhật · ${pendingImport.filter((row) => !row.id).length} thêm mới` +
      (missingSidecars.length ? ` · Cần nạp ${missingSidecars.length} tệp Markdown đi kèm` : ' · Các thay đổi sẽ được áp dụng nguyên tử');
    pendingImport.slice(0, 20).forEach((row) => {
      const item = document.createElement('li');
      item.textContent = `${row.id ? 'Cập nhật' : 'Thêm'} · ${row.entry.slug} · ${row.entry.status}` +
        (row.markdownFile ? ` · ${row.markdownFile}` : '');
      importRows.append(item);
    });
    importPreview.hidden = false;
    requiredElement<HTMLButtonElement>(root, '[data-admin-xlsx-confirm]').hidden = false;
    requiredElement<HTMLButtonElement>(root, '[data-admin-xlsx-confirm]').disabled = missingSidecars.length > 0;
    requiredElement<HTMLButtonElement>(root, '[data-admin-xlsx-cancel]').hidden = false;
  }

  async function parseSpreadsheet(file: File): Promise<void> {
    if (file.size > 20 * 1024 * 1024) throw new Error('Tệp Excel phải nhỏ hơn 20 MB.');
    const exceljs = await import('exceljs');
    const workbook = new exceljs.Workbook();
    await workbook.xlsx.load(await file.arrayBuffer());
    const worksheet = workbook.worksheets[0];
    if (!worksheet) throw new Error('Tệp Excel không có sheet dữ liệu.');
    const headerRow = worksheet.getRow(1);
    const headers = new Map<string, number>();
    headerRow.eachCell((cell, column) => {
      const header = safeSpreadsheetText(cell.value, 1, `cột ${column}`).trim();
      if (header) headers.set(header, column);
    });
    for (const name of ['contentType', 'slug', 'locale', 'payloadJson']) {
      if (!headers.has(name)) throw new Error(`Tệp Excel thiếu cột bắt buộc: ${name}.`);
    }
    const read = (rowNumber: number, row: import('exceljs').Row, key: string, allowFormulaLikeText = false): string => {
      const column = headers.get(key);
      return column ? safeSpreadsheetText(row.getCell(column).value, rowNumber, key, allowFormulaLikeText) : '';
    };
    const parsedRows: ImportRow[] = [];
    for (let rowNumber = 2; rowNumber <= worksheet.rowCount; rowNumber += 1) {
      const row = worksheet.getRow(rowNumber);
      let hasValue = false;
      for (let column = 1; column <= worksheet.columnCount; column += 1) {
        const value = row.getCell(column).value;
        if (value !== null && value !== undefined && value !== '') { hasValue = true; break; }
      }
      if (!hasValue) continue;
      const rowType = read(rowNumber, row, 'contentType') as PortfolioContentType;
      const rowLocale = read(rowNumber, row, 'locale') as ContentLocale;
      const slug = read(rowNumber, row, 'slug').trim();
      if (rowType !== typeSelect.value || rowLocale !== locale) {
        throw new Error(`Dòng ${rowNumber} không thuộc phân hệ ${typeLabels[typeSelect.value as PortfolioContentType]} · ${locale.toUpperCase()}.`);
      }
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new Error(`Dòng ${rowNumber} có slug không hợp lệ.`);
      const payloadText = read(rowNumber, row, 'payloadJson');
      let payload: Record<string, unknown>;
      try {
        const raw: unknown = JSON.parse(payloadText);
        if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new Error();
        payload = raw as Record<string, unknown>;
      } catch {
        throw new Error(`Dòng ${rowNumber} có payloadJson không phải object JSON hợp lệ.`);
      }
      const titleKey = titleFields[rowType];
      const summaryKey = rowType === 'capabilities' && rowLocale === 'en' ? 'summaryEn' : summaryFields[rowType];
      if (titleKey && read(rowNumber, row, 'title')) payload[titleKey] = read(rowNumber, row, 'title');
      if (summaryKey && read(rowNumber, row, 'summary')) payload[summaryKey] = read(rowNumber, row, 'summary');
      const rawStatus = read(rowNumber, row, 'status') || 'draft';
      if (!['draft', 'published', 'archived'].includes(rawStatus)) throw new Error(`Dòng ${rowNumber} có trạng thái không hợp lệ.`);
      const rowId = read(rowNumber, row, 'id').trim() || undefined;
      const versionText = read(rowNumber, row, 'version').trim();
      const expectedVersion = versionText ? Number(versionText) : undefined;
      if (rowId && (!expectedVersion || !Number.isInteger(expectedVersion) || expectedVersion < 1)) {
        throw new Error(`Dòng ${rowNumber} thiếu version hợp lệ để kiểm tra xung đột.`);
      }
      const orderText = read(rowNumber, row, 'sortOrder').trim();
      const sortOrder = orderText ? Number(orderText) : 0;
      if (!Number.isInteger(sortOrder)) throw new Error(`Dòng ${rowNumber} có sortOrder không hợp lệ.`);
      const markdownFile = read(rowNumber, row, 'markdownFile').trim();
      if (markdownFile && !/^markdown\/[a-z0-9-]+\.(md|markdown)$/i.test(markdownFile)) {
        throw new Error(`Dòng ${rowNumber} có đường dẫn Markdown đi kèm không hợp lệ.`);
      }
      const bodyMarkdown = read(rowNumber, row, 'bodyMarkdown', true);
      if (bodyMarkdown.length > 150_000) throw new Error(`Dòng ${rowNumber} vượt quá giới hạn 150 KB Markdown.`);
      parsedRows.push({
        ...(rowId ? { id: rowId, expectedVersion } : {}),
        entry: {
          contentType: rowType,
          slug,
          locale: rowLocale,
          payload,
          bodyMarkdown,
          bodyFormat: 'markdown',
          status: rawStatus as ContentStatus,
          sortOrder,
        },
        ...(markdownFile ? { markdownFile } : {}),
      });
    }
    if (!parsedRows.length) throw new Error('Tệp Excel không có dòng nội dung để nhập.');
    if (parsedRows.length > 30) throw new Error('Mỗi lần nhập tối đa 30 dòng để giữ transaction gọn.');
    pendingImport = parsedRows;
    renderImportPreview();
  }

  async function loadMarkdownSidecar(file: File): Promise<void> {
    if (file.size > 20 * 1024 * 1024) throw new Error('Tệp Markdown đi kèm phải nhỏ hơn 20 MB.');
    const files = unzipSync(new Uint8Array(await file.arrayBuffer()));
    const totalSize = Object.values(files).reduce((total, bytes) => total + bytes.byteLength, 0);
    if (totalSize > 20 * 1024 * 1024) throw new Error('Tổng dung lượng sau giải nén vượt quá 20 MB.');
    sidecarMarkdown = new Map(Object.entries(files).map(([name, bytes]) => [name, strFromU8(bytes)]));
    for (const row of pendingImport) {
      if (row.markdownFile) {
        const content = sidecarMarkdown.get(row.markdownFile);
        if (content === undefined) throw new Error(`Không tìm thấy ${row.markdownFile} trong tệp ZIP.`);
        row.entry.bodyMarkdown = content;
      }
    }
    renderImportPreview();
  }

  async function confirmSpreadsheetImport(): Promise<void> {
    if (!pendingImport.length) return;
    if (pendingImport.some((row) => row.markdownFile && !row.entry.bodyMarkdown)) {
      throw new Error('Hãy chọn đúng tệp Markdown đi kèm trước khi xác nhận.');
    }
    const response = await request<{ imported: number }>('/content/import', {
      method: 'POST',
      body: { sourceFormat: 'xlsx', contentType: typeSelect.value, locale, rows: pendingImport.map(({ markdownFile: _file, ...row }) => row) },
    });
    clearImportPreview();
    selectedIds.clear();
    await refreshList();
    notice(`Đã nhập ${response.imported} dòng trong một transaction.`);
  }

  function exportMarkdown(): void {
    if (!selected) return;
    if (unsaved) throw new Error('Lưu bản nháp trước khi xuất Markdown để không bỏ sót thay đổi.');
    const frontMatter = stringifyYaml({
      id: selected.id,
      contentId: selected.contentId,
      contentType: selected.contentType,
      slug: selected.slug,
      locale: selected.locale,
      status: selected.status,
      sortOrder: selected.sortOrder,
      version: selected.version,
      updatedAt: selected.updatedAt,
      payload: selected.payload,
    });
    const output = `---\n${frontMatter}---\n\n${selected.bodyMarkdown}`;
    downloadFile(`${selected.slug}.${selected.locale}.md`, new Blob([output], { type: 'text/markdown;charset=utf-8' }));
  }

  async function refreshMedia(): Promise<void> {
    const items = await request<Array<{ id: string; publicUrl: string; altText: string; credit?: string; byteSize: number }>>('/media');
    mediaList.replaceChildren();
    if (!items.length) {
      const empty = document.createElement('p'); empty.textContent = 'Chưa có ảnh trong thư viện.'; mediaList.append(empty); return;
    }
    for (const item of items) {
      const card = document.createElement('article'); card.className = 'admin-media-card';
      card.dataset.mediaId = item.id;
      const image = document.createElement('img'); image.src = item.publicUrl; image.alt = item.altText; image.loading = 'lazy';
      const alt = document.createElement('p'); alt.textContent = item.altText;
      const meta = document.createElement('small'); meta.textContent = `${Math.ceil(item.byteSize / 1024)} KB${item.credit ? ' · ' + item.credit : ''}`;
      const actions = document.createElement('div'); actions.className = 'admin-record__actions';
      const use = document.createElement('button'); use.type = 'button'; use.className = 'button button--quiet'; use.textContent = 'Chọn ảnh';
      use.addEventListener('click', () => {
        selectedMedia = { publicUrl: item.publicUrl, altText: item.altText };
        notice('Đã chọn ảnh. Mở một mục rồi bấm “Chèn ảnh đã chọn”.');
        const insert = requiredElement<HTMLButtonElement>(root, '[data-admin-insert-media]');
        insert.hidden = false;
      });
      const copy = document.createElement('button'); copy.type = 'button'; copy.className = 'button button--quiet'; copy.textContent = 'Sao chép URL';
      copy.addEventListener('click', () => void navigator.clipboard.writeText(item.publicUrl).then(() => { mediaMessage.textContent = 'Đã sao chép URL ảnh.'; }));
      const hide = document.createElement('button'); hide.type = 'button'; hide.className = 'button button--quiet'; hide.textContent = 'Ẩn khỏi thư viện';
      hide.addEventListener('click', async () => {
        if (!window.confirm(`Ẩn ảnh “${item.altText}” khỏi thư viện? Nội dung đang dùng URL này vẫn giữ nguyên.`)) return;
        hide.disabled = true;
        try {
          await request('/media/' + encodeURIComponent(item.id), { method: 'DELETE' });
          if (selectedMedia?.publicUrl === item.publicUrl) {
            selectedMedia = null;
            requiredElement<HTMLButtonElement>(root, '[data-admin-insert-media]').hidden = true;
          }
          mediaMessage.classList.remove('is-error');
          mediaMessage.textContent = 'Đã ẩn ảnh khỏi thư viện.';
          await refreshMedia();
        } catch (error) {
          hide.disabled = false;
          mediaMessage.textContent = error instanceof Error ? error.message : 'Không thể ẩn ảnh.';
          mediaMessage.classList.add('is-error');
        }
      });
      actions.append(use, copy, hide); card.append(image, alt, meta, actions); mediaList.append(card);
    }
  }

  async function refreshPublications(): Promise<void> {
    try {
      const rows = await request<PortfolioPublication[]>('/publications');
      publications.replaceChildren();
      if (!rows.length) { const p = document.createElement('p'); p.textContent = 'Chưa có lần xuất bản.'; publications.append(p); return; }
      const list = document.createElement('ol'); list.className = 'admin-publication-list';
      for (const row of rows) {
        const item = document.createElement('li');
        const info = document.createElement('div');
        const title = document.createElement('strong'); title.textContent = ({ queued: 'Đang chờ', running: 'Đang dựng', succeeded: 'Đã triển khai', failed: 'Thất bại' })[row.status];
        const description = document.createElement('p'); description.textContent = `${formatDate(row.createdAt)} · ${row.message}`;
        info.append(title, description); item.append(info);
        if (row.workflowUrl) { const link = document.createElement('a'); link.className = 'text-link'; link.href = row.workflowUrl; link.target = '_blank'; link.rel = 'noreferrer'; link.textContent = 'Mở workflow ↗'; item.append(link); }
        list.append(item);
      }
      publications.append(list);
    } catch (error) {
      publications.textContent = error instanceof Error ? error.message : 'Không tải được lịch sử xuất bản.';
    }
  }

  async function enableWorkspace(): Promise<void> {
    try {
      const session = await authClient.getSession();
      if (!session.data?.session) return;
      await request('/content?includeDeleted=true');
      const account = session.data.user;
      requiredElement<HTMLElement>(root, '[data-admin-account]').textContent = account?.name || account?.email || 'Admin';
      setActiveModule(typeSelect.value as PortfolioContentType);
      loginPanel.hidden = true;
      workspace.hidden = false;
      await Promise.all([refreshList(), refreshMedia(), refreshPublications()]);
    } catch (error) {
      if (error instanceof PortfolioApiError && error.status === 403) {
        await authClient.signOut(); login('Tài khoản này chưa được cấp quyền quản trị.'); return;
      }
      if (loginPanel.hidden) login('Không kiểm tra được quyền quản trị. Vui lòng thử lại.');
      else loginMessage.textContent = error instanceof Error ? error.message : 'Không kiểm tra được quyền quản trị.';
    }
  }

  loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    loginMessage.textContent = 'Đang xác thực…';
    const data = new FormData(loginForm);
    try {
      const result = await authClient.signIn.email({
        email: String(data.get('email') || '').trim(),
        password: String(data.get('password') || ''),
      });
      if (result.error || !result.data?.user) throw new Error('Email hoặc mật khẩu không đúng.');
      await enableWorkspace();
    } catch (error) {
      loginMessage.textContent = error instanceof Error ? error.message : 'Không đăng nhập được.';
    }
  });

  recordForm.addEventListener('submit', (event) => void saveRecord(event as SubmitEvent));
  recordForm.addEventListener('input', (event) => {
    if ((event.target as HTMLElement).closest('[data-admin-editor-content]')) return;
    markUnsaved();
  });
  root.querySelectorAll<HTMLButtonElement>('[data-admin-locale]').forEach((button) => {
    button.addEventListener('click', () => {
      if (!closeEditor()) return;
      locale = button.dataset.adminLocale === 'en' ? 'en' : 'vi';
      selectedIds.clear(); currentPage = 1; clearImportPreview();
      root.querySelectorAll<HTMLButtonElement>('[data-admin-locale]').forEach((item) => item.setAttribute('aria-selected', String(item === button)));
      void refreshList().catch((error: unknown) => notice(error instanceof Error ? error.message : 'Không tải được danh sách.', true));
    });
  });
  typeSelect.addEventListener('change', () => {
    const previous = selected?.contentType || (typeSelect.dataset.previous as PortfolioContentType | undefined) || 'projects';
    if (!closeEditor()) { typeSelect.value = previous; return; }
    selectedIds.clear(); currentPage = 1; clearImportPreview();
    typeSelect.dataset.previous = typeSelect.value;
    setActiveModule(typeSelect.value as PortfolioContentType);
    void refreshList().catch((error: unknown) => notice(error instanceof Error ? error.message : 'Không tải được danh sách.', true));
  });
  typeSelect.dataset.previous = typeSelect.value;
  statusFilter.addEventListener('change', () => void refreshList().catch((error: unknown) => notice(error instanceof Error ? error.message : 'Không tải được danh sách.', true)));
  showDeleted.addEventListener('change', () => void refreshList().catch((error: unknown) => notice(error instanceof Error ? error.message : 'Không tải được danh sách.', true)));
  root.querySelector<HTMLButtonElement>('[data-admin-create]')?.addEventListener('click', () => openEditor());
  root.querySelector<HTMLButtonElement>('[data-admin-close]')?.addEventListener('click', closeEditor);
  root.querySelectorAll<HTMLButtonElement>('[data-admin-nav-type]').forEach((button) => {
    button.addEventListener('click', () => {
      const type = button.dataset.adminNavType as PortfolioContentType | undefined;
      if (!type || !(type in typeLabels)) return;
      if (typeSelect.value === type) { void closeEditor(); return; }
      typeSelect.value = type;
      typeSelect.dispatchEvent(new Event('change', { bubbles: true }));
    });
  });
  root.querySelector<HTMLButtonElement>('[data-admin-nav-dashboard]')?.addEventListener('click', () => {
    if (!closeEditor()) return;
    root.querySelectorAll<HTMLButtonElement>('[data-admin-nav-type]').forEach((button) => button.removeAttribute('aria-current'));
    root.querySelector<HTMLButtonElement>('[data-admin-nav-dashboard]')?.setAttribute('aria-current', 'page');
    requiredElement<HTMLElement>(root, '[data-admin-module-title]').textContent = 'Tổng quan';
    requiredElement<HTMLElement>(root, '[data-admin-breadcrumb-current]').textContent = 'Tổng quan';
    overview.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  root.querySelector<HTMLButtonElement>('[data-admin-sidebar-signout]')?.addEventListener('click', () => {
    root.querySelector<HTMLButtonElement>('[data-admin-signout]')?.click();
  });
  root.querySelector<HTMLButtonElement>('[data-admin-publish]')?.addEventListener('click', async () => {
    try {
      const entry = selected ? (unsaved ? await persistRecord() : selected) : null;
      if (entry) await publish(entry);
    } catch (error) {
      notice(error instanceof Error ? error.message : 'Không lưu được nội dung trước khi xuất bản.', true);
    }
  });
  root.querySelector<HTMLButtonElement>('[data-admin-copy-preview]')?.addEventListener('click', () => { if (selected) window.open(publicUrl(selected), '_blank', 'noopener,noreferrer'); });
  root.querySelector<HTMLButtonElement>('[data-admin-signout]')?.addEventListener('click', async () => { await authClient.signOut(); login('Đã đăng xuất.'); });
  root.querySelector<HTMLButtonElement>('[data-admin-refresh-publications]')?.addEventListener('click', () => void refreshPublications());
  searchInput.addEventListener('input', () => { currentPage = 1; renderList(); });
  sortSelect.addEventListener('change', () => { currentPage = 1; renderList(); });
  root.querySelector<HTMLButtonElement>('[data-admin-xlsx-export]')?.addEventListener('click', () => {
    try {
      const entries = selectedIds.size
        ? records.filter((entry) => selectedIds.has(entry.id))
        : matchingRecords();
      if (!entries.length) throw new Error('Không có dòng nào để xuất.');
      void writeSpreadsheet(entries).catch((error: unknown) => notice(error instanceof Error ? error.message : 'Không xuất được Excel.', true));
    } catch (error) { notice(error instanceof Error ? error.message : 'Không xuất được Excel.', true); }
  });
  root.querySelector<HTMLButtonElement>('[data-admin-xlsx-template]')?.addEventListener('click', () => {
    void writeSpreadsheet([], true).catch((error: unknown) => notice(error instanceof Error ? error.message : 'Không tạo được mẫu Excel.', true));
  });
  importFileInput.addEventListener('change', () => {
    const file = importFileInput.files?.[0];
    if (!file) return;
    void parseSpreadsheet(file).then(() => {
      notice('Đã đọc tệp. Hãy kiểm tra phần xem trước trước khi xác nhận.');
      if (sidecarInput.files?.[0]) return loadMarkdownSidecar(sidecarInput.files[0]);
      return undefined;
    }).catch((error: unknown) => {
      clearImportPreview(); notice(error instanceof Error ? error.message : 'Không đọc được Excel.', true);
    });
  });
  sidecarInput.addEventListener('change', () => {
    const file = sidecarInput.files?.[0];
    if (!file || !pendingImport.length) return;
    void loadMarkdownSidecar(file).then(() => notice('Đã nạp Markdown đi kèm.')).catch((error: unknown) => notice(error instanceof Error ? error.message : 'Không nạp được Markdown.', true));
  });
  root.querySelector<HTMLButtonElement>('[data-admin-xlsx-confirm]')?.addEventListener('click', async () => {
    const button = requiredElement<HTMLButtonElement>(root, '[data-admin-xlsx-confirm]');
    button.disabled = true;
    try { await confirmSpreadsheetImport(); }
    catch (error) { button.disabled = false; notice(error instanceof Error ? error.message : 'Không nhập được Excel.', true); }
  });
  root.querySelector<HTMLButtonElement>('[data-admin-xlsx-cancel]')?.addEventListener('click', clearImportPreview);
  root.querySelector<HTMLButtonElement>('[data-admin-select-page]')?.addEventListener('click', () => {
    const start = (currentPage - 1) * pageSize;
    matchingRecords().slice(start, start + pageSize).forEach((entry) => selectedIds.add(entry.id));
    renderList();
  });
  root.querySelector<HTMLButtonElement>('[data-admin-bulk-hide]')?.addEventListener('click', async () => {
    const targets = records.filter((entry) => selectedIds.has(entry.id) && !entry.deletedAt);
    if (!targets.length) { notice('Chọn các mục đang hoạt động để ẩn.', true); return; }
    if (!window.confirm(`Ẩn ${targets.length} mục khỏi trang công khai?`)) return;
    try {
      await Promise.all(targets.map((entry) => request('/content/' + encodeURIComponent(entry.id), { method: 'DELETE' })));
      selectedIds.clear(); await refreshList(); notice(`Đã ẩn ${targets.length} mục.`);
    } catch (error) { notice(error instanceof Error ? error.message : 'Không ẩn được các mục đã chọn.', true); }
  });
  root.querySelector<HTMLButtonElement>('[data-admin-bulk-publish]')?.addEventListener('click', async () => {
    const targets = records.filter((entry) => selectedIds.has(entry.id) && !entry.deletedAt && entry.status !== 'published');
    if (!targets.length) { notice('Chọn các bản nháp cần xuất bản.', true); return; }
    if (!window.confirm(`Xuất bản ${targets.length} mục đã chọn?`)) return;
    try {
      const results = await Promise.allSettled(targets.map((entry) => request('/content/' + encodeURIComponent(entry.id) + '/publish', { method: 'POST' })));
      const failed = results.filter((result) => result.status === 'rejected').length;
      selectedIds.clear();
      await refreshList();
      await refreshPublications();
      notice(failed ? `Đã xuất bản ${targets.length - failed}/${targets.length} mục. ${failed} mục gặp lỗi.` : `Đã xuất bản ${targets.length} mục.` , failed > 0);
    } catch (error) {
      notice(error instanceof Error ? error.message : 'Không thể xuất bản các mục đã chọn.', true);
    }
  });
  root.querySelector<HTMLButtonElement>('[data-admin-markdown-export]')?.addEventListener('click', () => {
    try { exportMarkdown(); }
    catch (error) { notice(error instanceof Error ? error.message : 'Không xuất được Markdown.', true); }
  });
  requiredElement<HTMLInputElement>(root, '[data-admin-markdown-import]').addEventListener('change', (event) => {
    const file = (event.currentTarget as HTMLInputElement).files?.[0];
    if (!file) return;
    void (async () => {
      const { metadata, markdown } = parseMarkdownFile(await file.text());
      const fileType = String(metadata.contentType || typeSelect.value) as PortfolioContentType;
      const fileLocale = String(metadata.locale || locale) as ContentLocale;
      if (fileType !== typeSelect.value || fileLocale !== locale) {
        throw new Error(`Tệp này thuộc ${typeLabels[fileType] || fileType} · ${fileLocale}. Hãy chọn đúng phân hệ và ngôn ngữ trước.`);
      }
      const slug = String(metadata.slug || selected?.slug || '').trim();
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new Error('Front matter phải có slug hợp lệ.');
      const payloadValue = metadata.payload;
      const reserved = new Set(['id', 'contentId', 'contentType', 'slug', 'locale', 'status', 'sortOrder', 'version', 'updatedAt', 'payload']);
      const payloadSource = typeof payloadValue === 'object' && payloadValue !== null && !Array.isArray(payloadValue)
        ? payloadValue as Record<string, unknown>
        : Object.fromEntries(Object.entries(metadata).filter(([key]) => !reserved.has(key)));
      const sourceId = typeof metadata.id === 'string' ? metadata.id : undefined;
      let existing = selected;
      if (sourceId) {
        existing = await request<PortfolioContentEntry>('/content/' + encodeURIComponent(sourceId));
        if (existing.contentType !== fileType || existing.locale !== fileLocale) throw new Error('Front matter không khớp bản ghi đang nhập.');
        const sourceVersion = Number(metadata.version);
        if (!sourceVersion || sourceVersion !== existing.version) {
          throw new Error(`Tệp Markdown xuất từ v${sourceVersion || '?'} nhưng bản hiện tại là v${existing.version}. Hãy xuất bản mới rồi nhập lại để tránh ghi đè thay đổi.`);
        }
      }
      await openEditor(existing || undefined);
      const titleKey = titleFields[fileType];
      const summaryKey = fileType === 'capabilities' && fileLocale === 'en' ? 'summaryEn' : summaryFields[fileType];
      const payload = { ...payloadSource };
      const titleControl = recordForm.elements.namedItem('entryTitle');
      if (titleKey && titleControl instanceof HTMLInputElement) titleControl.value = String(payload[titleKey] || '');
      const summaryControl = recordForm.elements.namedItem('entrySummary');
      if (summaryKey && summaryControl instanceof HTMLInputElement) summaryControl.value = String(payload[summaryKey] || '');
      const slugInput = recordForm.elements.namedItem('slug');
      if (slugInput instanceof HTMLInputElement) slugInput.value = slug;
      payloadInput.value = JSON.stringify(payload, null, 2);
      const payloadFields = requiredElement<HTMLElement>(root, '.admin-payload-fields');
      payloadFields.replaceChildren();
      const omitted = new Set([titleKey, summaryKey, ...(['projects', 'experiences', 'cases', 'articles', 'capabilities', 'labs', 'evidence', 'repositories', 'ubuntu-guides'].includes(fileType) ? ['id'] : [])].filter((key): key is string => Boolean(key)));
      renderPayloadFields(payloadFields, payload, omitted);
      const markedModule = await import('marked');
      const html = markedModule.marked.parse(markdown, { async: false, gfm: true });
      editor?.commands.setContent(html as string);
      markUnsaved();
      notice('Markdown đã nạp vào bản xem trước. Kiểm tra nội dung rồi lưu bản nháp.');
    })().catch((error: unknown) => notice(error instanceof Error ? error.message : 'Không nhập được Markdown.', true));
  });
  root.querySelector<HTMLButtonElement>('[data-admin-preview-toggle]')?.addEventListener('click', (event) => {
    const button = event.currentTarget as HTMLButtonElement;
    const isVisible = !editorPreview.hidden;
    updatePreview(); editorPreview.hidden = isVisible; editorContent.hidden = !isVisible;
    button.textContent = isVisible ? 'Xem trước' : 'Tiếp tục biên tập';
  });
  root.querySelectorAll<HTMLButtonElement>('[data-editor-action]').forEach((button) => {
    button.addEventListener('click', () => {
      if (!editor) return;
      const action = button.dataset.editorAction;
      if (action === 'bold') editor.chain().focus().toggleBold().run();
      if (action === 'italic') editor.chain().focus().toggleItalic().run();
      if (action === 'heading') editor.chain().focus().toggleHeading({ level: 2 }).run();
      if (action === 'bulletList') editor.chain().focus().toggleBulletList().run();
      if (action === 'orderedList') editor.chain().focus().toggleOrderedList().run();
      if (action === 'blockquote') editor.chain().focus().toggleBlockquote().run();
      if (action === 'codeBlock') editor.chain().focus().toggleCodeBlock().run();
      if (action === 'table') editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
      if (action === 'link') {
        const href = window.prompt('Nhập URL https://, mailto: hoặc đường dẫn /portfolio/:');
        if (href) editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
      }
    });
  });

  const mediaForm = requiredElement<HTMLFormElement>(root, '[data-admin-media-form]');
  mediaForm.addEventListener('submit', async (event) => {
    event.preventDefault(); mediaMessage.textContent = 'Đang tải ảnh…';
    try { await rawUpload('/media', new FormData(mediaForm)); mediaForm.reset(); mediaMessage.textContent = 'Đã tải ảnh lên Object Storage.'; await refreshMedia(); }
    catch (error) { mediaMessage.textContent = error instanceof Error ? error.message : 'Không tải được ảnh.'; mediaMessage.classList.add('is-error'); }
  });
  const insertMedia = document.createElement('button');
  insertMedia.type = 'button'; insertMedia.className = 'button button--quiet'; insertMedia.textContent = 'Chèn ảnh đã chọn';
  insertMedia.dataset.adminInsertMedia = ''; insertMedia.hidden = true;
  root.querySelector('.admin-rich-editor__top')?.append(insertMedia);
  insertMedia.addEventListener('click', () => {
    if (!editor || !selectedMedia) return;
    editor.chain().focus().setImage({ src: selectedMedia.publicUrl, alt: selectedMedia.altText }).run();
    markUnsaved();
  });
  window.addEventListener('beforeunload', (event) => {
    if (!unsaved) return;
    event.preventDefault();
  });

  void enableWorkspace();
}

document.addEventListener('astro:page-load', makeAdminContent);
if (document.readyState !== 'loading') makeAdminContent();
else document.addEventListener('DOMContentLoaded', makeAdminContent, { once: true });
