import {
  authClient,
  getAuthToken,
  portfolioApi,
  PortfolioApiError,
  type CapabilityRecord,
  type ContentRecord,
  type ContentResource,
  type LabRecord,
} from '../lib/portfolio-content-api';

interface CatalogItem {
  id: string;
  label: string;
}

interface ReferenceCatalog {
  projects: CatalogItem[];
  evidence: CatalogItem[];
}

const stateLabels: Record<string, string> = {
  learning: 'Đang học',
  'source-only': 'Chỉ có tài liệu nguồn',
  planned: 'Theo lộ trình',
  implemented: 'Đã triển khai trong mã nguồn',
  partial: 'Triển khai một phần',
  placeholder: 'Placeholder',
  design: 'Thiết kế / bản mẫu',
  'deployed-verified': 'Đã xác minh triển khai',
  historical: 'Phiên bản lịch sử',
};
const initialized = new WeakSet<HTMLElement>();

function requiredElement<T extends Element>(root: HTMLElement, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error('Thiếu thành phần quản trị: ' + selector);
  return element;
}

function textField(labelText: string, name: string, value = '', options: { multiline?: boolean; required?: boolean; readonly?: boolean; rows?: number } = {}): HTMLElement {
  const label = document.createElement('label');
  label.className = 'admin-field';
  label.append(document.createTextNode(labelText));
  const control = options.multiline
    ? document.createElement('textarea')
    : document.createElement('input');
  control.name = name;
  control.value = value;
  if (options.required) control.required = true;
  if (options.readonly) control.readOnly = true;
  if (options.multiline && control instanceof HTMLTextAreaElement) control.rows = options.rows || 4;
  label.append(control);
  return label;
}

function selectField(labelText: string, name: string, options: string[], selected: string): HTMLElement {
  const label = document.createElement('label');
  label.className = 'admin-field';
  label.append(document.createTextNode(labelText));
  const select = document.createElement('select');
  select.name = name;
  for (const value of options) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = stateLabels[value] || value;
    option.selected = value === selected;
    select.append(option);
  }
  label.append(select);
  return label;
}

function checkField(labelText: string, name: string, choices: CatalogItem[], selected: string[]): HTMLElement {
  const fieldset = document.createElement('fieldset');
  fieldset.className = 'admin-reference-field';
  const legend = document.createElement('legend');
  legend.textContent = labelText;
  const selectedSet = new Set(selected);
  fieldset.append(legend);
  const list = document.createElement('div');
  list.className = 'admin-check-list';
  for (const choice of choices) {
    const label = document.createElement('label');
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.name = name;
    checkbox.value = choice.id;
    checkbox.checked = selectedSet.has(choice.id);
    const text = document.createElement('span');
    text.textContent = choice.label;
    label.append(checkbox, text);
    list.append(label);
  }
  fieldset.append(list);
  return fieldset;
}

function displayTitle(record: ContentRecord): string {
  return 'title' in record ? record.title : record.label;
}

function makeAdminContent(): void {
  const root = document.querySelector<HTMLElement>('[data-admin-root]');
  if (!root || initialized.has(root)) return;
  initialized.add(root);

  const loginPanel = requiredElement<HTMLElement>(root, '[data-admin-login]');
  const loginForm = requiredElement<HTMLFormElement>(root, '[data-admin-login-form]');
  const loginMessage = requiredElement<HTMLElement>(root, '[data-admin-login-message]');
  const workspace = requiredElement<HTMLElement>(root, '[data-admin-workspace]');
  const workspaceMessage = requiredElement<HTMLElement>(root, '[data-admin-workspace-message]');
  const recordList = requiredElement<HTMLElement>(root, '[data-admin-record-list]');
  const recordForm = requiredElement<HTMLFormElement>(root, '[data-admin-record-form]');
  const showDeleted = requiredElement<HTMLInputElement>(root, '[data-admin-show-deleted]');
  const adminEmail = root.dataset.adminEmail;
  const catalog = JSON.parse(root.dataset.referenceCatalog || '{}') as ReferenceCatalog;
  if (!adminEmail) return;

  let resource: ContentResource = 'labs';
  let currentRecords: ContentRecord[] = [];
  let editingId: string | null = null;

  function showLogin(text = ''): void {
    workspace.hidden = true;
    loginPanel.hidden = false;
    loginMessage.textContent = text;
    loginForm.reset();
    const username = loginForm.elements.namedItem('username');
    if (username instanceof HTMLInputElement) username.value = 'admin';
  }

  function workspaceNotice(text: string, isError = false): void {
    workspaceMessage.textContent = text;
    workspaceMessage.classList.toggle('is-error', isError);
  }

  async function token(): Promise<string> {
    return getAuthToken();
  }

  async function request(path: string, options: { method?: string; body?: unknown } = {}): Promise<unknown> {
    try {
      return await portfolioApi(path, { ...options, token: await token() });
    } catch (error) {
      if (error instanceof PortfolioApiError && error.status === 401) {
        await authClient.signOut();
        showLogin('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
      }
      throw error;
    }
  }

  function renderList(): void {
    recordList.replaceChildren();
    if (currentRecords.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'content-load-message';
      empty.textContent = showDeleted.checked ? 'Không có mục nào trong danh sách.' : 'Chưa có mục công khai.';
      recordList.append(empty);
      return;
    }
    for (const record of currentRecords) {
      const row = document.createElement('article');
      row.className = 'admin-record';
      const details = document.createElement('div');
      const heading = document.createElement('h3');
      heading.textContent = displayTitle(record);
      const meta = document.createElement('p');
      meta.className = 'admin-record__meta';
      meta.textContent = record.id + ' · ' + (stateLabels[record.state] || record.state) +
        (record.deletedAt ? ' · Đã ẩn' : '');
      details.append(heading, meta);
      const actions = document.createElement('div');
      actions.className = 'admin-record__actions';
      if (record.deletedAt) {
        const restore = document.createElement('button');
        restore.type = 'button';
        restore.className = 'button button--quiet';
        restore.textContent = 'Khôi phục';
        restore.addEventListener('click', () => void restoreRecord(record));
        actions.append(restore);
      } else {
        const edit = document.createElement('button');
        edit.type = 'button';
        edit.className = 'button button--quiet';
        edit.textContent = 'Sửa';
        edit.addEventListener('click', () => openForm(record));
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'button button--quiet';
        remove.textContent = 'Ẩn';
        remove.addEventListener('click', () => void deleteRecord(record));
        actions.append(edit, remove);
      }
      row.append(details, actions);
      recordList.append(row);
    }
  }

  async function refreshList(): Promise<void> {
    workspaceNotice('Đang tải dữ liệu…');
    const query = showDeleted.checked ? '?includeDeleted=true' : '';
    currentRecords = await request('/' + resource + query) as ContentRecord[];
    renderList();
    workspaceNotice('Đã tải ' + currentRecords.length + ' mục.');
  }

  function openForm(record?: ContentRecord): void {
    editingId = record?.id || null;
    recordForm.replaceChildren();
    const heading = document.createElement('h3');
    heading.textContent = record ? 'Sửa nội dung' : 'Thêm nội dung';
    recordForm.append(heading);
    const idField = textField('ID / đường dẫn', 'id', record?.id || '', {
      readonly: Boolean(record),
    });
    const idHelp = document.createElement('small');
    idHelp.textContent = record ? 'ID giữ nguyên để không đổi đường dẫn.' : 'Tự tạo từ tiêu đề nếu để trống.';
    idField.append(idHelp);
    recordForm.append(idField);

    if (resource === 'labs') {
      const lab = record as LabRecord | undefined;
      recordForm.append(
        textField('Tiêu đề', 'title', lab?.title || '', { required: true }),
        textField('Mô tả ngắn', 'description', lab?.description || '', { multiline: true, required: true, rows: 3 }),
        textField('Chủ đề (mỗi dòng một mục)', 'topics', lab?.topics.join('\n') || '', { multiline: true }),
        selectField('Trạng thái', 'state', ['learning', 'source-only', 'planned'], lab?.state || 'learning'),
        checkField('Bằng chứng công khai', 'evidenceIds', catalog.evidence, lab?.evidenceIds || []),
        textField('Giới hạn (mỗi dòng một mục)', 'limitations', lab?.limitations.join('\n') || '', { multiline: true, required: true }),
        textField('Nội dung Markdown', 'bodyMarkdown', lab?.bodyMarkdown || '', { multiline: true, rows: 16 }),
      );
    } else {
      const capability = record as CapabilityRecord | undefined;
      recordForm.append(
        textField('Tên năng lực', 'label', capability?.label || '', { required: true }),
        textField('Mô tả', 'description', capability?.description || '', { multiline: true, required: true, rows: 6 }),
        selectField('Trạng thái', 'state', [
          'implemented', 'partial', 'placeholder', 'source-only', 'design', 'deployed-verified', 'historical',
        ], capability?.state || 'partial'),
        checkField('Dự án liên quan', 'projectSlugs', catalog.projects, capability?.projectSlugs || []),
        checkField('Bằng chứng công khai', 'evidenceIds', catalog.evidence, capability?.evidenceIds || []),
      );
    }

    const buttons = document.createElement('div');
    buttons.className = 'admin-form-actions';
    const save = document.createElement('button');
    save.type = 'submit';
    save.className = 'button button--primary';
    save.textContent = record ? 'Lưu thay đổi' : 'Tạo mục';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'button button--quiet';
    cancel.textContent = 'Đóng';
    cancel.addEventListener('click', closeForm);
    buttons.append(save, cancel);
    recordForm.append(buttons);
    recordForm.hidden = false;
    recordForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function closeForm(): void {
    editingId = null;
    recordForm.hidden = true;
    recordForm.replaceChildren();
  }

  function checkedValues(name: string): string[] {
    return [...recordForm.querySelectorAll<HTMLInputElement>('input[name="' + name + '"]:checked')]
      .map((input) => input.value);
  }

  function lineValues(value: FormDataEntryValue | null): string[] {
    return String(value || '').split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
  }

  function generatedSlug(value: string): string {
    return value
      .toLowerCase()
      .replace(/đ/g, 'd')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
  }

  async function saveRecord(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const isEditing = Boolean(editingId);
    const data = new FormData(recordForm);
    const title = String(data.get(resource === 'labs' ? 'title' : 'label') || '').trim();
    const id = String(data.get('id') || '').trim() || generatedSlug(title);
    if (!id) {
      workspaceNotice('Hãy nhập tiêu đề hợp lệ để tạo ID.', true);
      return;
    }
    const record: Record<string, unknown> = resource === 'labs'
      ? {
        id,
        title,
        description: String(data.get('description') || '').trim(),
        topics: lineValues(data.get('topics')),
        evidenceIds: checkedValues('evidenceIds'),
        state: String(data.get('state')),
        limitations: lineValues(data.get('limitations')),
        bodyMarkdown: String(data.get('bodyMarkdown') || ''),
      }
      : {
        id,
        label: title,
        description: String(data.get('description') || '').trim(),
        projectSlugs: checkedValues('projectSlugs'),
        evidenceIds: checkedValues('evidenceIds'),
        state: String(data.get('state')),
      };
    const duplicate = currentRecords.some((item) => item.id === id && item.id !== editingId);
    if (duplicate) {
      workspaceNotice('ID này đã tồn tại. Hãy chọn ID khác.', true);
      return;
    }
    try {
      await request(editingId ? '/' + resource + '/' + encodeURIComponent(editingId) : '/' + resource, {
        method: editingId ? 'PUT' : 'POST',
        body: record,
      });
      closeForm();
      await refreshList();
      workspaceNotice(isEditing ? 'Đã lưu thay đổi.' : 'Đã tạo mục mới.');
    } catch (error) {
      workspaceNotice(error instanceof Error ? error.message : 'Không lưu được nội dung.', true);
    }
  }

  async function deleteRecord(record: ContentRecord): Promise<void> {
    if (!window.confirm('Ẩn “' + displayTitle(record) + '” khỏi trang công khai? Bạn có thể khôi phục sau.')) return;
    try {
      await request('/' + resource + '/' + encodeURIComponent(record.id), { method: 'DELETE' });
      await refreshList();
      workspaceNotice('Đã ẩn mục khỏi trang công khai.');
    } catch (error) {
      workspaceNotice(error instanceof Error ? error.message : 'Không thể ẩn mục.', true);
    }
  }

  async function restoreRecord(record: ContentRecord): Promise<void> {
    try {
      await request('/' + resource + '/' + encodeURIComponent(record.id) + '/restore', { method: 'POST' });
      await refreshList();
      workspaceNotice('Đã khôi phục mục.');
    } catch (error) {
      workspaceNotice(error instanceof Error ? error.message : 'Không thể khôi phục mục.', true);
    }
  }

  async function enableWorkspace(): Promise<void> {
    try {
      const loginResult = await authClient.getSession();
      if (!loginResult.data?.session) return;
      const accessToken = await token();
      await portfolioApi('/labs?includeDeleted=true', { token: accessToken });
      loginPanel.hidden = true;
      workspace.hidden = false;
      await refreshList();
    } catch (error) {
      if (error instanceof PortfolioApiError && error.status === 403) {
        await authClient.signOut();
        showLogin('Tài khoản này chưa được cấp quyền quản trị.');
        return;
      }
      if (loginPanel.hidden) {
        showLogin('Không kiểm tra được quyền quản trị. Vui lòng thử lại.');
      } else {
        loginMessage.textContent = error instanceof Error ? error.message : 'Không kiểm tra được quyền quản trị. Vui lòng thử lại.';
      }
    }
  }

  loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    loginMessage.textContent = 'Đang xác thực…';
    const formData = new FormData(loginForm);
    const username = String(formData.get('username') || '').trim();
    const password = String(formData.get('password') || '');
    if (username !== 'admin') {
      loginMessage.textContent = 'Tài khoản hoặc mật khẩu không đúng.';
      return;
    }
    try {
      const result = await authClient.signIn.email({ email: adminEmail, password });
      if (result.error || !result.data?.user) throw new Error('Tài khoản hoặc mật khẩu không đúng.');
      await enableWorkspace();
      if (!workspace.hidden) loginMessage.textContent = '';
    } catch (error) {
      loginMessage.textContent = error instanceof Error ? error.message : 'Không đăng nhập được.';
    }
  });

  recordForm.addEventListener('submit', (event) => void saveRecord(event));
  root.querySelectorAll<HTMLButtonElement>('[data-admin-resource]').forEach((button) => {
    button.addEventListener('click', () => {
      resource = button.dataset.adminResource === 'capabilities' ? 'capabilities' : 'labs';
      root.querySelectorAll<HTMLButtonElement>('[data-admin-resource]').forEach((item) => {
        item.setAttribute('aria-selected', String(item === button));
      });
      closeForm();
      void refreshList().catch((error: unknown) => workspaceNotice(error instanceof Error ? error.message : 'Không tải được danh sách.', true));
    });
  });
  root.querySelector<HTMLButtonElement>('[data-admin-create]')?.addEventListener('click', () => openForm());
  root.querySelector<HTMLButtonElement>('[data-admin-signout]')?.addEventListener('click', async () => {
    await authClient.signOut();
    showLogin('Đã đăng xuất.');
  });
  showDeleted.addEventListener('change', () => {
    closeForm();
    void refreshList().catch((error: unknown) => workspaceNotice(error instanceof Error ? error.message : 'Không tải được danh sách.', true));
  });
  void enableWorkspace();
}

document.addEventListener('astro:page-load', makeAdminContent);
if (document.readyState !== 'loading') makeAdminContent();
else document.addEventListener('DOMContentLoaded', makeAdminContent, { once: true });
