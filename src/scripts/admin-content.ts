import {
  authClient,
  getAuthToken,
  portfolioApi,
  PortfolioApiError,
  type ContentRecord,
  type ContentResource,
} from '../lib/portfolio-content-api';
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

function displayTitle(record: ContentRecord): string {
  return 'label' in record ? record.title || record.label : record.title;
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
      meta.textContent = formatDate(record.writtenOn) + (record.deletedAt ? ' · Đã ẩn' : '');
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
    recordForm.append(
      textField('Tiêu đề', 'title', record ? displayTitle(record) : '', { required: true }),
      textField('Nội dung (Markdown)', 'content', record?.content || '', { multiline: true, required: true, rows: 24 }),
    );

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

  function formatDate(value: string): string {
    const date = new Date(value + (value.length === 10 ? 'T00:00:00' : ''));
    return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('vi-VN', {
      day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh',
    }).format(date);
  }

  function closeForm(): void {
    editingId = null;
    recordForm.hidden = true;
    recordForm.replaceChildren();
  }

  async function saveRecord(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const isEditing = Boolean(editingId);
    const data = new FormData(recordForm);
    const record = {
      title: String(data.get('title') || '').trim(),
      content: String(data.get('content') || '').trim(),
    };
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
