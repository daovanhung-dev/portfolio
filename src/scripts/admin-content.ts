import DOMPurify from 'dompurify';
import type { Editor, JSONContent } from '@tiptap/core';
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
} from '../lib/portfolio-content-api';

const initialized = new WeakSet<HTMLElement>();
const typeLabels: Record<PortfolioContentType, string> = {
  profile: 'Hồ sơ cá nhân',
  projects: 'Dự án',
  experiences: 'Kinh nghiệm',
  cases: 'Case study',
  capabilities: 'Năng lực',
  labs: 'Labs và bài viết',
  education: 'Học vấn',
  contact: 'Liên hệ',
  'ubuntu-server': 'Ubuntu Server',
};
const titleFields: Partial<Record<PortfolioContentType, string>> = {
  profile: 'name', projects: 'title', experiences: 'role', cases: 'title',
  capabilities: 'label', labs: 'title', education: 'institution',
  contact: 'email', 'ubuntu-server': 'title',
};
const summaryFields: Partial<Record<PortfolioContentType, string>> = {
  profile: 'summary', projects: 'summary', experiences: 'summary', cases: 'context',
  capabilities: 'summary', labs: 'description', education: 'field', 'ubuntu-server': 'description',
};
const summaryLabels: Partial<Record<PortfolioContentType, string>> = {
  profile: 'Tóm tắt hồ sơ', projects: 'Tóm tắt dự án', experiences: 'Mô tả vai trò',
  cases: 'Bối cảnh', capabilities: 'Mô tả ngắn', labs: 'Mô tả', education: 'Chuyên ngành', 'ubuntu-server': 'Mô tả tài liệu',
};

const templates: Record<PortfolioContentType, Record<string, unknown>> = {
  profile: {
    name: '', shortName: '', role: '', headline: '', supportingStatement: '', availability: '', summary: '',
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
  labs: { id: '', title: '', description: '', topics: [], evidenceIds: [], state: 'learning', limitations: [] },
  education: { institution: '', field: '', cohort: '', graduation: '', evidenceIds: [] },
  contact: { email: '', links: [], evidenceIds: [] },
  'ubuntu-server': {
    title: '', description: '', date: '', tags: [], category: '', status: 'draft', version: '1.0',
    verified_on: '', content_type: 'runbook', source_policy: '',
  },
};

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

  let locale: ContentLocale = 'vi';
  let records: PortfolioContentEntry[] = [];
  let selected: PortfolioContentEntry | null = null;
  let editor: Editor | null = null;
  let editorGeneration = 0;
  let unsaved = false;
  let selectedMedia: { publicUrl: string; altText: string } | null = null;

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
    const [core, imageExtension, tableExtension, tableCellExtension, tableHeaderExtension, tableRowExtension, starterKitExtension] = await Promise.all([
      import('@tiptap/core'),
      import('@tiptap/extension-image'),
      import('@tiptap/extension-table'),
      import('@tiptap/extension-table-cell'),
      import('@tiptap/extension-table-header'),
      import('@tiptap/extension-table-row'),
      import('@tiptap/starter-kit'),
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
        starterKitExtension.default.configure({ link: { openOnClick: false, autolink: true, defaultProtocol: 'https' } }),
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
    const counts = {
      published: all.filter((item) => item.status === 'published' && !item.deletedAt).length,
      draft: all.filter((item) => item.status === 'draft' && !item.deletedAt).length,
      archived: all.filter((item) => item.status === 'archived' || item.deletedAt).length,
      translated: all.filter((item) => item.locale === 'en' && !item.deletedAt).length,
    };
    const cells = [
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
  }

  function renderList(): void {
    recordList.replaceChildren();
    if (records.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'content-load-message';
      empty.textContent = 'Chưa có nội dung trong phân hệ này.';
      recordList.append(empty);
      return;
    }
    for (const entry of records) {
      const row = document.createElement('article');
      row.className = 'admin-record';
      const text = document.createElement('div');
      text.className = 'admin-record__text';
      const heading = document.createElement('h3');
      heading.textContent = entryTitle(entry);
      const meta = document.createElement('p');
      meta.className = 'admin-record__meta';
      meta.textContent = `${typeLabels[entry.contentType]} · ${entry.locale.toUpperCase()} · ${statusName(entry.status)} · v${entry.version}` +
        (entry.deletedAt ? ' · Đã ẩn' : '');
      text.append(heading, meta);
      const actions = document.createElement('div');
      actions.className = 'admin-record__actions';
      const edit = document.createElement('button');
      edit.type = 'button'; edit.className = 'button button--quiet'; edit.textContent = 'Biên tập';
      edit.addEventListener('click', () => openEditor(entry));
      actions.append(edit);
      const hide = document.createElement('button');
      hide.type = 'button'; hide.className = 'button button--quiet';
      hide.textContent = entry.deletedAt ? 'Khôi phục' : 'Ẩn';
      hide.addEventListener('click', () => void toggleArchived(entry));
      actions.append(hide);
      row.append(text, actions);
      recordList.append(row);
    }
  }

  async function loadAll(): Promise<PortfolioContentEntry[]> {
    const all = await request<PortfolioContentEntry[]>('/content?includeDeleted=true');
    renderOverview(all);
    return all;
  }

  async function refreshList(): Promise<void> {
    notice('Đang tải nội dung…');
    const params = new URLSearchParams({ type: typeSelect.value, locale });
    if (statusFilter.value) params.set('status', statusFilter.value);
    if (showDeleted.checked) params.set('includeDeleted', 'true');
    records = await request<PortfolioContentEntry[]>('/content?' + params.toString());
    renderList();
    await loadAll();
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

  function openEditor(entry?: PortfolioContentEntry): void {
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
    if (slugInput && entry) slugInput.readOnly = true;
    editorFields.append(slugField);
    payloadInput.value = JSON.stringify(entry?.payload || templates[typeSelect.value as PortfolioContentType], null, 2);
    const saveButton = requiredElement<HTMLButtonElement>(root, '[data-admin-save]');
    saveButton.disabled = true;
    void createEditor(entry).then(() => { saveButton.disabled = false; }).catch((error: unknown) => {
      saveButton.disabled = false;
      notice(error instanceof Error ? error.message : 'Không tải được trình soạn thảo.', true);
    });
    recordForm.hidden = false;
    requiredElement<HTMLButtonElement>(root, '[data-admin-copy-preview]').hidden = !entry;
    const publishButton = requiredElement<HTMLButtonElement>(root, '[data-admin-publish]');
    publishButton.hidden = !entry;
    publishButton.textContent = entry?.status === 'published' ? 'Xuất bản lại' : 'Xuất bản và dựng site';
    clearUnsaved();
    if (entry) void refreshRevisions(entry).catch((error: unknown) => notice(error instanceof Error ? error.message : 'Không tải được lịch sử.', true));
    else revisions.replaceChildren();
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
    const type = typeSelect.value as PortfolioContentType;
    const titleKey = titleFields[type];
    const summaryKey = type === 'capabilities' && locale === 'en' ? 'summaryEn' : summaryFields[type];
    const titleInput = recordForm.elements.namedItem('entryTitle');
    const summaryInput = recordForm.elements.namedItem('entrySummary');
    if (titleKey && titleInput instanceof HTMLInputElement) payload[titleKey] = titleInput.value.trim();
    if (summaryKey && summaryInput instanceof HTMLInputElement && summaryInput.value.trim()) payload[summaryKey] = summaryInput.value.trim();
    const idInput = recordForm.elements.namedItem('slug');
    if (type === 'projects' || type === 'experiences' || type === 'cases' || type === 'capabilities' || type === 'labs') {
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
      sortOrder: selected?.sortOrder || 0,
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
      notice('Đang xuất bản và yêu cầu build…');
      const result = await request<{ publicationId: string; status: string; workflowUrl?: string; message?: string }>(
        '/content/' + encodeURIComponent(entry.id) + '/publish', { method: 'POST' },
      );
      clearUnsaved();
      notice(result.message || 'Đã đưa phiên bản vào hàng đợi triển khai.');
      if (result.workflowUrl) window.open(result.workflowUrl, '_blank', 'noopener,noreferrer');
      await refreshList();
      await refreshPublications();
      notice(result.message || 'Đã đưa phiên bản vào hàng đợi triển khai.');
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

  function publicUrl(entry: PortfolioContentEntry): string {
    const base = locale === 'en' ? '/en/' : '/';
    const routes: Record<PortfolioContentType, string> = {
      profile: 'about/', projects: 'projects/', experiences: 'experience/', cases: 'case-studies/',
      capabilities: 'skills/', labs: 'labs/', education: 'about/', contact: 'contact/', 'ubuntu-server': 'ubuntu-server/',
    };
    return base + routes[entry.contentType] + (['projects', 'experiences', 'cases', 'labs', 'ubuntu-server'].includes(entry.contentType)
      ? entry.slug + '/' : '');
  }

  async function refreshMedia(): Promise<void> {
    const items = await request<Array<{ id: string; publicUrl: string; altText: string; credit?: string; byteSize: number }>>('/media');
    mediaList.replaceChildren();
    if (!items.length) {
      const empty = document.createElement('p'); empty.textContent = 'Chưa có ảnh trong thư viện.'; mediaList.append(empty); return;
    }
    for (const item of items) {
      const card = document.createElement('article'); card.className = 'admin-media-card';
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
      actions.append(use, copy); card.append(image, alt, meta, actions); mediaList.append(card);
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
      root.querySelectorAll<HTMLButtonElement>('[data-admin-locale]').forEach((item) => item.setAttribute('aria-selected', String(item === button)));
      void refreshList().catch((error: unknown) => notice(error instanceof Error ? error.message : 'Không tải được danh sách.', true));
    });
  });
  typeSelect.addEventListener('change', () => {
    const previous = selected?.contentType || (typeSelect.dataset.previous as PortfolioContentType | undefined) || 'projects';
    if (!closeEditor()) { typeSelect.value = previous; return; }
    typeSelect.dataset.previous = typeSelect.value;
    void refreshList().catch((error: unknown) => notice(error instanceof Error ? error.message : 'Không tải được danh sách.', true));
  });
  typeSelect.dataset.previous = typeSelect.value;
  statusFilter.addEventListener('change', () => void refreshList().catch((error: unknown) => notice(error instanceof Error ? error.message : 'Không tải được danh sách.', true)));
  showDeleted.addEventListener('change', () => void refreshList().catch((error: unknown) => notice(error instanceof Error ? error.message : 'Không tải được danh sách.', true)));
  root.querySelector<HTMLButtonElement>('[data-admin-create]')?.addEventListener('click', () => openEditor());
  root.querySelector<HTMLButtonElement>('[data-admin-close]')?.addEventListener('click', closeEditor);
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
