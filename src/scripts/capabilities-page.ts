import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { normalizeCapabilityRecord, portfolioApi, type CapabilityRecord } from '../lib/portfolio-content-api';

const initialized = new WeakSet<HTMLElement>();

function formatDate(value: string): string {
  const date = new Date(value + (value.length === 10 ? 'T00:00:00' : ''));
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh',
  }).format(date);
}

async function renderCapability(item: CapabilityRecord): Promise<HTMLElement> {
  const card = document.createElement('article');
  card.className = 'capability-card prose';
  const title = document.createElement('h2');
  title.textContent = item.title || item.label;
  const date = document.createElement('time');
  date.className = 'content-written-on';
  date.dateTime = item.writtenOn;
  date.textContent = formatDate(item.writtenOn);
  const content = document.createElement('div');
  content.className = 'capability-card__content';
  content.innerHTML = DOMPurify.sanitize(await marked.parse(item.content));
  card.append(title, date, content);
  return card;
}

async function load(root: HTMLElement): Promise<void> {
  try {
    const response = await portfolioApi<unknown>('/capabilities');
    if (!Array.isArray(response)) throw new Error('API trả về danh sách Năng lực không hợp lệ.');
    const records = response.map(normalizeCapabilityRecord);
    if (records.some((record) => record === null)) {
      throw new Error('Một số mục Năng lực thiếu tiêu đề, nội dung hoặc ngày viết.');
    }
    const validRecords = records as CapabilityRecord[];
    root.replaceChildren(...await Promise.all(validRecords.map(renderCapability)));
    if (validRecords.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'content-load-message';
      empty.textContent = 'Chưa có nội dung.';
      root.append(empty);
    }
  } catch (error) {
    root.replaceChildren();
    const notice = document.createElement('p');
    notice.className = 'content-load-message';
    notice.setAttribute('role', 'alert');
    notice.textContent = error instanceof Error ? error.message : 'Không tải được nội dung.';
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'button button--quiet';
    retry.textContent = 'Thử tải lại';
    retry.addEventListener('click', () => void load(root));
    root.append(notice, retry);
  }
}

export function initCapabilitiesPage(): void {
  const root = document.querySelector<HTMLElement>('[data-capability-list]');
  if (!root || initialized.has(root)) return;
  initialized.add(root);
  void load(root);
}

document.addEventListener('astro:page-load', initCapabilitiesPage);
if (document.readyState !== 'loading') initCapabilitiesPage();
else document.addEventListener('DOMContentLoaded', initCapabilitiesPage, { once: true });
