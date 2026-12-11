import { createAuthClient } from '@neon/auth';

export const NEON_AUTH_URL = 'https://ep-small-butterfly-bizqtrxi.neonauth.c-5.ap-southeast-1.aws.neon.tech/neondb/auth';
export const PORTFOLIO_CONTENT_API_URL = 'https://br-flat-sky-bi67rotd-portfolioapi.compute.c-5.ap-southeast-1.aws.neon.tech';

export const authClient = createAuthClient(NEON_AUTH_URL);

export interface LabRecord {
  id: string;
  title: string;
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
  description: string;
  projectSlugs: string[];
  evidenceIds: string[];
  state: string;
  sortOrder: number;
  deletedAt: string | null;
}

export type ContentResource = 'labs' | 'capabilities';
export type ContentRecord = LabRecord | CapabilityRecord;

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
  // The Neon Auth runtime exposes the Managed JWT plugin's token() helper;
  // @neon/auth 0.8.2 omits this method from its public TypeScript declaration.
  const jwtClient = authClient as unknown as {
    token: () => Promise<{ data?: { token?: string } | null; error?: unknown }>;
  };
  const { data, error } = await jwtClient.token();
  if (error || !data?.token) throw new Error('Không lấy được phiên đăng nhập. Vui lòng đăng nhập lại.');
  return data.token;
}
