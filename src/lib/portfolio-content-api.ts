import { createAuthClient } from '@neon/auth';

export const NEON_AUTH_URL = 'https://ep-small-butterfly-bizqtrxi.neonauth.c-5.ap-southeast-1.aws.neon.tech/neondb/auth';
export const PORTFOLIO_CONTENT_API_URL = 'https://br-flat-sky-bi67rotd-portfolioapi.compute.c-5.ap-southeast-1.aws.neon.tech';

export const authClient = createAuthClient(NEON_AUTH_URL);

export interface LabRecord {
  id: string;
  title: string;
  content: string;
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
export type ContentRecord = LabRecord | CapabilityRecord;

export function contentTitle(record: ContentRecord): string {
  return 'label' in record ? record.title || record.label : record.title;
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
  const { data, error } = await authClient.getSession();
  const token = data?.session?.token;
  if (error || !token) throw new Error('Không lấy được phiên đăng nhập. Vui lòng đăng nhập lại.');
  return token;
}
