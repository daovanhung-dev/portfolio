import { createInternalNeonAuth } from '@neon/auth';

export const NEON_AUTH_URL = import.meta.env.PUBLIC_NEON_AUTH_URL
  || 'https://ep-small-butterfly-bizqtrxi.neonauth.c-5.ap-southeast-1.aws.neon.tech/neondb/auth';
export const PORTFOLIO_CONTENT_API_URL = import.meta.env.PUBLIC_PORTFOLIO_CONTENT_API_URL
  || 'https://br-flat-sky-bi67rotd-portfolioapi.compute.c-5.ap-southeast-1.aws.neon.tech';

const neonAuth = createInternalNeonAuth(NEON_AUTH_URL);
export const authClient = neonAuth.adapter;

export interface LabRecord {
  id: string;
  title: string;
  titleEn?: string;
  content: string;
  contentEn?: string;
  writtenOn: string;
  // Legacy fields remain optional while old readers and records are migrated.
  description: string;
  topics: string[];
  evidenceIds: string[];
  state: 'learning' | 'source-only' | 'planned';
  limitations: string[];
  bodyMarkdown: string;
  sortOrder: number;
  deletedAt: string | null;
}

export interface CapabilityRecord {
  id: string;
  label: string;
  title?: string;
  content: string;
  writtenOn: string;
  // Legacy fields remain optional while old readers and records are migrated.
  description: string;
  projectSlugs: string[];
  evidenceIds: string[];
  state: string;
  sortOrder: number;
  deletedAt: string | null;
}

export type ContentResource = 'labs' | 'capabilities';
export type PortfolioContentType =
  | 'profile'
  | 'projects'
  | 'experiences'
  | 'cases'
  | 'articles'
  | 'capabilities'
  | 'labs'
  | 'education'
  | 'contact'
  | 'ubuntu-server'
  | 'evidence'
  | 'repositories'
  | 'ubuntu-guides'
  | 'site-copy'
  | 'site-settings';

export type ContentLocale = 'vi' | 'en';
export type ContentStatus = 'draft' | 'published' | 'archived';
export type ContentRecord = LabRecord | CapabilityRecord;

export interface PortfolioContentEntry {
  id: string;
  contentId: string;
  contentType: PortfolioContentType;
  slug: string;
  publishedSlug?: string | null;
  locale: ContentLocale;
  payload: Record<string, unknown>;
  bodyMarkdown: string;
  bodyDocument: Record<string, unknown> | null;
  bodyFormat: 'legacy-mdx' | 'markdown' | 'tiptap';
  status: ContentStatus;
  version: number;
  publishedVersion: number | null;
  sortOrder: number;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PortfolioContentRevision {
  revisionId: number;
  entryId: string;
  version: number;
  payload: Record<string, unknown>;
  bodyMarkdown: string;
  bodyDocument: Record<string, unknown> | null;
  bodyFormat: 'legacy-mdx' | 'markdown' | 'tiptap';
  status: ContentStatus;
  createdAt: string;
}

export interface PortfolioPublication {
  publicationId: string;
  status: 'queued' | 'running' | 'succeeded' | 'failed';
  workflowRunId: number | null;
  workflowUrl: string | null;
  message: string;
  createdAt: string;
  updatedAt: string;
}

export function contentTitle(record: ContentRecord): string {
  return 'label' in record ? record.title || record.label : record.title;
}

function apiObject(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null ? value as Record<string, unknown> : null;
}

function apiDate(record: Record<string, unknown>): string | null {
  const value = record.writtenOn ?? record.createdAt;
  if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) return null;
  return value;
}

export function normalizeLabRecord(value: unknown): LabRecord | null {
  const record = apiObject(value);
  if (!record || typeof record.id !== 'string' || typeof record.title !== 'string') return null;
  const content = record.content ?? record.bodyMarkdown ?? record.description;
  const writtenOn = apiDate(record);
  if (typeof content !== 'string' || !writtenOn) return null;
  return {
    ...record,
    id: record.id,
    title: record.title,
    titleEn: typeof record.titleEn === 'string' ? record.titleEn : undefined,
    content,
    contentEn: typeof record.contentEn === 'string' ? record.contentEn : undefined,
    writtenOn,
    description: typeof record.description === 'string' ? record.description : '',
    topics: Array.isArray(record.topics) ? record.topics as string[] : [],
    evidenceIds: Array.isArray(record.evidenceIds) ? record.evidenceIds as string[] : [],
    state: typeof record.state === 'string' ? record.state as LabRecord['state'] : 'learning',
    limitations: Array.isArray(record.limitations) ? record.limitations as string[] : [],
    bodyMarkdown: typeof record.bodyMarkdown === 'string' ? record.bodyMarkdown : content,
    sortOrder: typeof record.sortOrder === 'number' ? record.sortOrder : 0,
    deletedAt: typeof record.deletedAt === 'string' ? record.deletedAt : null,
  };
}

export function normalizeCapabilityRecord(value: unknown): CapabilityRecord | null {
  const record = apiObject(value);
  if (!record || typeof record.id !== 'string') return null;
  const title = record.title ?? record.label;
  const content = record.content ?? record.description;
  const writtenOn = apiDate(record);
  if (typeof title !== 'string' || typeof content !== 'string' || !writtenOn) return null;
  return {
    ...record,
    id: record.id,
    label: typeof record.label === 'string' ? record.label : title,
    title,
    content,
    writtenOn,
    description: typeof record.description === 'string' ? record.description : content,
    projectSlugs: Array.isArray(record.projectSlugs) ? record.projectSlugs as string[] : [],
    evidenceIds: Array.isArray(record.evidenceIds) ? record.evidenceIds as string[] : [],
    state: typeof record.state === 'string' ? record.state : 'partial',
    sortOrder: typeof record.sortOrder === 'number' ? record.sortOrder : 0,
    deletedAt: typeof record.deletedAt === 'string' ? record.deletedAt : null,
  };
}

export class PortfolioApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'PortfolioApiError';
  }
}

export async function portfolioApi<T>(
  path: string,
  options: { method?: string; token?: string; body?: unknown } = {},
): Promise<T> {
  const headers = new Headers({ accept: 'application/json' });
  if (options.body !== undefined) headers.set('content-type', 'application/json');
  if (options.token) headers.set('authorization', 'Bearer ' + options.token);
  const response = await fetch(PORTFOLIO_CONTENT_API_URL + path, {
    method: options.method || 'GET',
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const payload = await response.json().catch(() => null) as { error?: string } | T | null;
  if (!response.ok) {
    const message = payload && typeof payload === 'object' && 'error' in payload && typeof payload.error === 'string'
      ? payload.error
      : 'Neon API request failed.';
    throw new PortfolioApiError(message, response.status);
  }
  return payload as T;
}

export async function getAuthToken(): Promise<string> {
  const token = await neonAuth.getJWTToken();
  if (!token) throw new Error('Không lấy được phiên đăng nhập. Vui lòng đăng nhập lại.');
  return token;
}
