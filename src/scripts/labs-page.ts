import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { contentTitle, normalizeLabRecord, portfolioApi, type LabRecord } from '../lib/portfolio-content-api';
import { sitePath } from '../utils/paths';

const initialized = new WeakSet<HTMLElement>();

function message(target: HTMLElement, text: string, retry?: () => void): void {
  target.replaceChildren();
  const paragraph = document.createElement('p');
  paragraph.className = 'content-load-message';
  paragraph.setAttribute('role', retry ? 'alert' : 'status');
  paragraph.textContent = text;
  target.append(paragraph);
  if (retry) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'button button--quiet';
    button.textContent = 'Thử tải lại';
    button.addEventListener('click', retry);
    target.append(button);
  }
}

function formatDate(value: string): string {
  const date = new Date(value + (value.length === 10 ? 'T00:00:00' : ''));
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh',
  }).format(date);
}

function excerpt(value: string): string {
  return value.replace(/\x60{3}[\s\S]*?\x60{3}/g, ' ').replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/<[^>]*>/g, ' ')
    .replace(/^[#>*+\-\s|]+/gm, ' ').replace(/[*_~|]/g, ' ')
    .replace(/\s+/g, ' ').trim().slice(0, 220);
}

function detailUrl(id: string): string {
  const url = new URL(sitePath('/labs'), window.location.origin);
  url.searchParams.set('lab', id);
  return url.pathname + url.search;
}

async function renderLabDetails(target: HTMLElement, lab: LabRecord, onBack?: () => void): Promise<void> {
  target.replaceChildren();
  const header = document.createElement('header');
  header.className = 'detail-header';
  if (onBack) {
    const back = document.createElement('a');
    back.className = 'eyebrow-link';
    back.href = sitePath('/labs');
    back.textContent = '← Tất cả labs';
    back.addEventListener('click', (event) => {
      event.preventDefault();
      onBack();
    });
    header.append(back);
  }
  const title = document.createElement('h1');
  title.textContent = contentTitle(lab);
  const date = document.createElement('time');
  date.dateTime = lab.writtenOn;
  date.textContent = formatDate(lab.writtenOn);
  date.className = 'content-written-on';
  header.append(title, date);

  const layout = document.createElement('div');
  layout.className = 'case-layout section lab-detail-layout';
  const report = document.createElement('article');
  report.className = 'case-content prose lab-report';
  report.innerHTML = DOMPurify.sanitize(await marked.parse(lab.content.replace(/^#\s+[^\n]*\n+/, '')));
  layout.append(report);
  target.append(header, layout);
  document.title = lab.title + ' — Lab | Đào Văn Hùng';
  const descriptionMeta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
  if (descriptionMeta) descriptionMeta.content = excerpt(lab.content);
}

function renderCard(lab: LabRecord, openLab: (id: string) => void): HTMLElement {
  const card = document.createElement('article');
  card.className = 'lab-card';
  const title = document.createElement('h2');
  const link = document.createElement('a');
  link.href = lab.id === 'ubuntu-server' ? sitePath('/ubuntu-server') : detailUrl(lab.id);
  link.textContent = lab.title;
  link.addEventListener('click', (event) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    openLab(lab.id);
  });
  title.append(link);
  const date = document.createElement('time');
  date.className = 'content-written-on';
  date.dateTime = lab.writtenOn;
  date.textContent = formatDate(lab.writtenOn);
  const summary = document.createElement('p');
  summary.textContent = excerpt(lab.content) + (lab.content.length > 220 ? '…' : '');
  card.append(title, date, summary);
  return card;
}

async function loadLabList(root: HTMLElement, detailRoot: HTMLElement, retry = false): Promise<void> {
  if (retry) message(root, 'Đang tải Labs…');
  try {
    const response = await portfolioApi<unknown>('/labs');
    if (!Array.isArray(response)) throw new Error('API trả về danh sách Labs không hợp lệ.');
    const labs = response.map(normalizeLabRecord);
    if (labs.some((lab) => lab === null)) throw new Error('Một số bài Lab thiếu tiêu đề, nội dung hoặc ngày viết.');
    const validLabs = labs as LabRecord[];
    const selectedId = new URLSearchParams(window.location.search).get('lab');
    if (selectedId) {
      const lab = validLabs.find((record) => record.id === selectedId);
      if (!lab) throw new Error('Không tìm thấy lab này hoặc mục đã bị ẩn.');
      root.hidden = true;
      const listView = root.closest<HTMLElement>('[data-labs-list-view]');
      if (listView) listView.hidden = true;
      detailRoot.hidden = false;
      await renderLabDetails(detailRoot, lab, () => {
        root.hidden = false;
        if (listView) listView.hidden = false;
        detailRoot.hidden = true;
        const url = new URL(window.location.href);
        url.searchParams.delete('lab');
        window.history.pushState({}, '', url);
      });
      return;
    }
    detailRoot.hidden = true;
    root.hidden = false;
    root.replaceChildren(...validLabs.map((lab) => renderCard(lab, (id) => {
      const url = new URL(sitePath('/labs'), window.location.origin);
      url.searchParams.set('lab', id);
      window.history.pushState({}, '', url);
      void loadLabList(root, detailRoot);
    })));
    if (validLabs.length === 0) message(root, 'Chưa có lab công khai.');
  } catch (error) {
    message(root, error instanceof Error ? error.message : 'Không tải được Labs.', () => void loadLabList(root, detailRoot, true));
  }
}

export function initLabsPage(): void {
  const listRoot = document.querySelector<HTMLElement>('[data-lab-list]');
  const detailRoot = document.querySelector<HTMLElement>('[data-lab-detail]');
  const legacyRoot = document.querySelector<HTMLElement>('[data-lab-legacy-detail]');
  const root = listRoot || legacyRoot;
  if (!root || initialized.has(root)) return;
  initialized.add(root);
  if (legacyRoot) {
    const id = legacyRoot.dataset.labId;
    if (!id) return;
    void portfolioApi<unknown>('/labs/' + encodeURIComponent(id))
      .then((response) => {
        const lab = normalizeLabRecord(response);
        if (!lab) throw new Error('Bài Lab thiếu tiêu đề, nội dung hoặc ngày viết.');
        return renderLabDetails(legacyRoot, lab, () => {
        window.location.href = sitePath('/labs');
        });
      })
      .catch((error: unknown) => message(legacyRoot, error instanceof Error ? error.message : 'Không tải được lab.'));
    return;
  }
  if (listRoot && detailRoot) {
    void loadLabList(listRoot, detailRoot);
    window.addEventListener('popstate', () => {
      if (listRoot.isConnected) void loadLabList(listRoot, detailRoot);
    });
  }
}

document.addEventListener('astro:page-load', initLabsPage);
if (document.readyState !== 'loading') initLabsPage();
else document.addEventListener('DOMContentLoaded', initLabsPage, { once: true });
