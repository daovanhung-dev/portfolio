import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { evidenceLabel, publicEvidenceFor, repositoryName } from '../utils/evidence';
import { portfolioApi, type LabRecord } from '../lib/portfolio-content-api';
import { sitePath } from '../utils/paths';

const statusLabels: Record<string, string> = {
  learning: 'Đang học',
  'source-only': 'Chỉ có tài liệu nguồn',
  planned: 'Theo lộ trình',
};
const initialized = new WeakSet<HTMLElement>();

function statusBadge(status: string): HTMLSpanElement {
  const badge = document.createElement('span');
  badge.className = 'status-badge';
  badge.dataset.status = status;
  const dot = document.createElement('span');
  dot.className = 'status-badge__dot';
  dot.setAttribute('aria-hidden', 'true');
  badge.append(dot, document.createTextNode(statusLabels[status] || 'Đang cập nhật'));
  return badge;
}

function evidenceList(ids: string[], compact = false): HTMLElement | null {
  const records = publicEvidenceFor(ids);
  if (records.length === 0) return null;
  const list = document.createElement('ul');
  list.className = compact ? 'evidence-list evidence-list--compact' : 'evidence-list';
  for (const record of records) {
    const item = document.createElement('li');
    item.className = 'evidence-item';
    const top = document.createElement('div');
    top.className = 'evidence-item__top';
    const kind = document.createElement('span');
    kind.className = 'evidence-kind';
    kind.textContent = evidenceLabel(record.kind);
    top.append(kind);
    const links = document.createElement('div');
    links.className = 'evidence-item__links';
    const repo = repositoryName(record.repoId);
    if (repo) {
      const repoName = document.createElement('span');
      repoName.textContent = repo;
      links.append(repoName);
    }
    if (record.path) {
      const path = document.createElement('code');
      path.textContent = record.path;
      links.append(path);
    }
    if (record.url) {
      const link = document.createElement('a');
      link.href = record.url;
      link.target = '_blank';
      link.rel = 'noreferrer';
      link.textContent = record.kind === 'verified-release' ? 'Mở Google Play ↗' : 'Xem mã nguồn ↗';
      links.append(link);
    }
    item.append(top, links);
    list.append(item);
  }
  return list;
}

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

function renderTopics(topics: string[]): HTMLElement {
  const list = document.createElement('div');
  list.className = 'tag-list';
  for (const topic of topics) {
    const tag = document.createElement('span');
    tag.className = 'tag';
    tag.textContent = topic;
    list.append(tag);
  }
  return list;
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
  const eyebrow = document.createElement('span');
  eyebrow.className = 'eyebrow';
  eyebrow.textContent = 'Lab thực hành · Linux & Network';
  const title = document.createElement('h1');
  title.textContent = lab.title;
  const description = document.createElement('p');
  description.className = 'page-lede';
  description.textContent = lab.description;
  const meta = document.createElement('div');
  meta.className = 'detail-header__meta';
  meta.append(statusBadge(lab.state));
  for (const topic of lab.topics) {
    const item = document.createElement('span');
    item.textContent = topic;
    meta.append(item);
  }
  header.append(eyebrow, title, description, meta);

  const layout = document.createElement('div');
  layout.className = 'case-layout section lab-detail-layout';
  const report = document.createElement('article');
  report.className = 'case-content prose lab-report';
  report.innerHTML = DOMPurify.sanitize(await marked.parse(lab.bodyMarkdown));
  const sections = [...report.querySelectorAll('h2')];
  if (sections.length > 0) {
    const nav = document.createElement('nav');
    nav.className = 'case-toc';
    nav.setAttribute('aria-label', 'Trong lab');
    const navTitle = document.createElement('h2');
    navTitle.textContent = 'Nội dung';
    const list = document.createElement('ul');
    sections.forEach((section, index) => {
      const slug = 'lab-section-' + (index + 1);
      section.id = slug;
      const item = document.createElement('li');
      const link = document.createElement('a');
      link.href = '#' + slug;
      link.textContent = section.textContent || '';
      item.append(link);
      list.append(item);
    });
    nav.append(navTitle, list);
    layout.append(nav);
  }
  const evidence = evidenceList(lab.evidenceIds);
  if (evidence) report.append(evidence);
  if (lab.limitations.length > 0) {
    const limits = document.createElement('section');
    limits.className = 'lab-limitations';
    const heading = document.createElement('h2');
    heading.textContent = 'Giới hạn';
    const list = document.createElement('ul');
    for (const limitation of lab.limitations) {
      const item = document.createElement('li');
      item.textContent = limitation;
      list.append(item);
    }
    limits.append(heading, list);
    report.append(limits);
  }
  layout.append(report);
  target.append(header, layout);
  document.title = lab.title + ' — Lab | Đào Văn Hùng';
  const descriptionMeta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
  if (descriptionMeta) descriptionMeta.content = lab.description;
}

function renderCard(lab: LabRecord, openLab: (id: string) => void): HTMLElement {
  const card = document.createElement('article');
  card.className = 'lab-card';
  const top = document.createElement('div');
  top.className = 'case-card__top';
  const eyebrow = document.createElement('span');
  eyebrow.className = 'eyebrow';
  eyebrow.textContent = 'Lab note';
  top.append(eyebrow, statusBadge(lab.state));
  const title = document.createElement('h2');
  const link = document.createElement('a');
  link.href = detailUrl(lab.id);
  link.textContent = lab.title;
  link.addEventListener('click', (event) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    openLab(lab.id);
  });
  title.append(link);
  const description = document.createElement('p');
  description.textContent = lab.description;
  card.append(top, title, description, renderTopics(lab.topics));
  const evidence = evidenceList(lab.evidenceIds, true);
  if (evidence) card.append(evidence);
  return card;
}

async function loadLabList(root: HTMLElement, detailRoot: HTMLElement, retry = false): Promise<void> {
  if (retry) message(root, 'Đang tải Labs…');
  try {
    const labs = await portfolioApi<LabRecord[]>('/labs');
    const selectedId = new URLSearchParams(window.location.search).get('lab');
    if (selectedId) {
      const lab = labs.find((record) => record.id === selectedId);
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
    root.replaceChildren(...labs.map((lab) => renderCard(lab, (id) => {
      const url = new URL(sitePath('/labs'), window.location.origin);
      url.searchParams.set('lab', id);
      window.history.pushState({}, '', url);
      void loadLabList(root, detailRoot);
    })));
    if (labs.length === 0) message(root, 'Chưa có lab công khai.');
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
    void portfolioApi<LabRecord>('/labs/' + encodeURIComponent(id))
      .then((lab) => renderLabDetails(legacyRoot, lab, () => {
        window.location.href = sitePath('/labs');
      }))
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
