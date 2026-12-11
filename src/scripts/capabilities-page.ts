import { evidenceLabel, publicEvidenceFor, repositoryName } from '../utils/evidence';
import { portfolioApi, type CapabilityRecord } from '../lib/portfolio-content-api';
import { sitePath } from '../utils/paths';

const statusLabels: Record<string, string> = {
  implemented: 'Đã triển khai trong mã nguồn',
  partial: 'Triển khai một phần',
  placeholder: 'Placeholder',
  'source-only': 'Mã nguồn',
  design: 'Thiết kế / bản mẫu',
  'deployed-verified': 'Đã xác minh triển khai',
  historical: 'Phiên bản lịch sử',
};
const initialized = new WeakSet<HTMLElement>();

interface ProjectOption {
  slug: string;
  title: string;
}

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

function evidenceList(ids: string[]): HTMLElement | null {
  const records = publicEvidenceFor(ids);
  if (records.length === 0) return null;
  const list = document.createElement('ul');
  list.className = 'evidence-list evidence-list--compact';
  for (const record of records) {
    const item = document.createElement('li');
    item.className = 'evidence-item';
    const kind = document.createElement('span');
    kind.className = 'evidence-kind';
    kind.textContent = evidenceLabel(record.kind);
    const links = document.createElement('div');
    links.className = 'evidence-item__links';
    const repoName = repositoryName(record.repoId);
    if (repoName) {
      const repo = document.createElement('span');
      repo.textContent = repoName;
      links.append(repo);
    }
    if (record.path) {
      const path = document.createElement('code');
      path.textContent = record.path;
      links.append(path);
    }
    if (record.url) {
      const anchor = document.createElement('a');
      anchor.href = record.url;
      anchor.target = '_blank';
      anchor.rel = 'noreferrer';
      anchor.textContent = 'Xem mã nguồn ↗';
      links.append(anchor);
    }
    item.append(kind, links);
    list.append(item);
  }
  return list;
}

function renderCapability(item: CapabilityRecord, projects: Map<string, string>): HTMLElement {
  const card = document.createElement('article');
  card.className = 'capability-card';
  const top = document.createElement('div');
  top.className = 'case-card__top';
  const title = document.createElement('h2');
  title.textContent = item.label;
  top.append(title, statusBadge(item.state));

  const description = document.createElement('div');
  description.className = 'capability-card__description';
  for (const block of item.description.split(/\r?\n\s*\r?\n/).filter(Boolean)) {
    const paragraph = document.createElement('p');
    paragraph.textContent = block.trim();
    description.append(paragraph);
  }

  const links = document.createElement('div');
  links.className = 'capability-card__links';
  for (const slug of item.projectSlugs) {
    const link = document.createElement('a');
    link.href = sitePath('/projects/' + slug);
    link.textContent = projects.get(slug) || slug;
    links.append(link);
  }
  card.append(top, description, links);
  const evidence = evidenceList(item.evidenceIds);
  if (evidence) card.append(evidence);
  return card;
}

async function load(root: HTMLElement): Promise<void> {
  const projectCatalog = JSON.parse(root.dataset.projectCatalog || '[]') as ProjectOption[];
  const projectTitles = new Map(projectCatalog.map((project) => [project.slug, project.title]));
  try {
    const records = await portfolioApi<CapabilityRecord[]>('/capabilities');
    root.replaceChildren(...records.map((item) => renderCapability(item, projectTitles)));
    if (records.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'content-load-message';
      empty.textContent = 'Chưa có năng lực công khai.';
      root.append(empty);
    }
  } catch (error) {
    root.replaceChildren();
    const notice = document.createElement('p');
    notice.className = 'content-load-message';
    notice.setAttribute('role', 'alert');
    notice.textContent = error instanceof Error ? error.message : 'Không tải được Năng lực.';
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
