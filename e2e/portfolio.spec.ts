import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { readPortfolioData } from '../scripts/content-data.mjs';

const ubuntuAliases = JSON.parse(readFileSync(new URL('../src/data/ubuntuServerAliases.json', import.meta.url), 'utf8')) as Array<{ slug: string; notice?: string }>;

const APP = '/portfolio/';
const PORTFOLIO_API = process.env.PUBLIC_PORTFOLIO_CONTENT_API_URL
  || 'https://br-flat-sky-bi67rotd-portfolioapi.compute.c-5.ap-southeast-1.aws.neon.tech';
const NEON_AUTH = process.env.PUBLIC_NEON_AUTH_URL
  || 'https://ep-small-butterfly-bizqtrxi.neonauth.c-5.ap-southeast-1.aws.neon.tech/neondb/auth';
type PortfolioEntry = {
  slug: string;
  data: {
    id: string;
    title?: string;
    role?: string;
    published?: boolean;
    publishedEn?: boolean;
    displayOnExperiencePage?: boolean;
    aboutProjectSlugs?: string[];
  };
};
type PortfolioCollections = Record<string, PortfolioEntry[]> & {
  projects: PortfolioEntry[];
  experiences: PortfolioEntry[];
  cases: PortfolioEntry[];
  labs: PortfolioEntry[];
  profile: PortfolioEntry[];
};
const portfolio = await readPortfolioData() as { collections: PortfolioCollections };
const collections = portfolio.collections;
type PublicSnapshotEntry = {
  contentType: string;
  slug: string;
  locale: 'vi' | 'en';
  payload: Record<string, unknown>;
};
const cmsSnapshotResponse = await fetch(PORTFOLIO_API + '/snapshot?locale=vi', { headers: { accept: 'application/json' } });
if (!cmsSnapshotResponse.ok) throw new Error('Could not load public CMS snapshot for E2E: HTTP ' + cmsSnapshotResponse.status);
const cmsSnapshot = await cmsSnapshotResponse.json() as { entries?: PublicSnapshotEntry[] };
if (!Array.isArray(cmsSnapshot.entries)) throw new Error('Public CMS snapshot is missing entries for E2E.');
const cmsEntries = cmsSnapshot.entries;
const publishedProjects = cmsEntries.filter((entry) => entry.contentType === 'projects' && entry.locale === 'vi');

function entryById(collection: keyof PortfolioCollections, id: string) {
  const entry = collections[collection].find((candidate) => candidate.data.id === id);
  if (!entry) throw new Error('Missing ' + collection + ' content entry: ' + id);
  return entry;
}

function contentPath(collection: 'projects' | 'cases', id: string) {
  const entry = entryById(collection, id);
  const routeGroup = collection === 'cases' ? 'case-studies' : collection;
  return routeGroup + '/' + entry.slug + '/';
}

const projectPath = (id: string) => contentPath('projects', id);
const casePath = (id: string) => contentPath('cases', id);
const isPublishedVi = (entry: PortfolioEntry) => entry.data.published !== false;

async function installAdminTestDoubles(page: Page): Promise<void> {
  let signedIn = false;
  const testUser = { id: 'test-admin', name: 'admin', email: 'admin@example.test' };
  const testSession = {
    id: 'test-session',
    userId: testUser.id,
    token: 'test-auth-token',
    expiresAt: '2030-01-01T00:00:00.000Z',
  };
  type TestEntry = {
    id: string; contentType: string; slug: string; locale: 'vi' | 'en'; payload: Record<string, unknown>;
    bodyMarkdown: string; bodyDocument: Record<string, unknown> | null; bodyFormat: 'tiptap';
    status: 'draft' | 'published' | 'archived'; version: number; sortOrder: number; deletedAt: string | null;
    createdAt: string; updatedAt: string;
  };
  const records: TestEntry[] = [];
  const revisions = new Map<string, Array<{ revisionId: number; entryId: string; version: number; payload: Record<string, unknown>; bodyMarkdown: string; bodyDocument: Record<string, unknown> | null; bodyFormat: 'tiptap'; status: TestEntry['status']; createdAt: string }>>();
  const now = '2026-12-27T12:00:00.000Z';

  await page.route(NEON_AUTH + '/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.slice(new URL(NEON_AUTH).pathname.length).replace(/^\/+/, '');
    const origin = request.headers().origin || 'http://127.0.0.1:4173';
    const headers = {
      'access-control-allow-origin': origin,
      'access-control-allow-credentials': 'true',
      'access-control-allow-methods': 'GET, POST, OPTIONS',
      'access-control-allow-headers': request.headers()['access-control-request-headers'] || 'Content-Type',
      'content-type': 'application/json; charset=utf-8',
    };
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers });
      return;
    }

    if (path === 'get-session' && request.method() === 'GET') {
      await route.fulfill({
        status: 200,
        headers,
        body: JSON.stringify(signedIn ? { session: testSession, user: testUser } : { session: null, user: null }),
      });
      return;
    }
    if (path === 'sign-in/email' && request.method() === 'POST') {
      signedIn = true;
      await route.fulfill({
        status: 200,
        headers,
        body: JSON.stringify({ token: testSession.token, user: testUser, session: testSession }),
      });
      return;
    }
    if (path === 'token' && request.method() === 'GET') {
      await route.fulfill({
        status: signedIn ? 200 : 401,
        headers,
        body: JSON.stringify(signedIn ? { token: testSession.token } : { message: 'Not signed in' }),
      });
      return;
    }
    if (path === 'sign-out' && request.method() === 'POST') {
      signedIn = false;
      await route.fulfill({ status: 200, headers, body: JSON.stringify({ success: true }) });
      return;
    }
    await route.fulfill({ status: 404, headers, body: JSON.stringify({ message: 'Unknown auth route: ' + path }) });
  });

  await page.route(PORTFOLIO_API + '/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const origin = request.headers().origin || 'http://127.0.0.1:4173';
    const headers = {
      'access-control-allow-origin': origin,
      'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'access-control-allow-headers': request.headers()['access-control-request-headers'] || 'Authorization, Content-Type',
      'content-type': 'application/json; charset=utf-8',
    };
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers });
      return;
    }

    if (request.headers().authorization !== 'Bearer test-auth-token') {
      await route.fulfill({ status: 401, headers, body: JSON.stringify({ error: 'Đăng nhập để tiếp tục.' }) });
      return;
    }
    if (url.pathname === '/content' && request.method() === 'GET') {
      const includeDeleted = url.searchParams.get('includeDeleted') === 'true';
      const result = records.filter((entry) => (!url.searchParams.has('type') || entry.contentType === url.searchParams.get('type'))
        && (!url.searchParams.has('locale') || entry.locale === url.searchParams.get('locale'))
        && (includeDeleted || !entry.deletedAt));
      await route.fulfill({ status: 200, headers, body: JSON.stringify(result) });
      return;
    }
    if (url.pathname === '/content' && request.method() === 'POST') {
      const input = request.postDataJSON() as Omit<TestEntry, 'id' | 'version' | 'createdAt' | 'updatedAt' | 'deletedAt'>;
      const id = input.contentType + '/' + input.slug + '/' + input.locale;
      const entry: TestEntry = { ...input, id, version: 1, createdAt: now, updatedAt: now, deletedAt: null };
      records.push(entry);
      revisions.set(id, [{ revisionId: 1, entryId: id, version: 1, payload: entry.payload, bodyMarkdown: 'Nội dung ban đầu.', bodyDocument: entry.bodyDocument, bodyFormat: 'tiptap', status: entry.status, createdAt: now }]);
      await route.fulfill({ status: 201, headers, body: JSON.stringify(entry) });
      return;
    }
    if (url.pathname === '/publications' && request.method() === 'GET') {
      await route.fulfill({ status: 200, headers, body: JSON.stringify([]) });
      return;
    }
    if (url.pathname === '/media' && request.method() === 'GET') {
      await route.fulfill({ status: 200, headers, body: JSON.stringify([]) });
      return;
    }
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts[0] === 'content' && parts[1]) {
      let id: string;
      try { id = decodeURIComponent(parts[1]); } catch { id = ''; }
      const entry = records.find((item) => item.id === id);
      if (parts.length === 3 && parts[2] === 'revisions' && request.method() === 'GET') {
        await route.fulfill({ status: 200, headers, body: JSON.stringify(revisions.get(id) || []) });
        return;
      }
      if (parts.length === 3 && parts[2] === 'publish' && request.method() === 'POST') {
        await route.fulfill({ status: 201, headers, body: JSON.stringify({ publicationId: 'publication-1', status: 'queued' }) });
        return;
      }
      if (entry && request.method() === 'PUT') {
        const input = request.postDataJSON() as { expectedVersion: number; entry: Omit<TestEntry, 'id' | 'version' | 'createdAt' | 'updatedAt' | 'deletedAt'> };
        Object.assign(entry, input.entry, { version: entry.version + 1, updatedAt: now, deletedAt: null });
        revisions.get(id)?.unshift({ revisionId: entry.version, entryId: id, version: entry.version, payload: entry.payload, bodyMarkdown: 'Nội dung cập nhật.', bodyDocument: entry.bodyDocument, bodyFormat: 'tiptap', status: entry.status, createdAt: now });
        await route.fulfill({ status: 200, headers, body: JSON.stringify(entry) });
        return;
      }
      if (entry && request.method() === 'DELETE') {
        entry.deletedAt = now; entry.status = 'archived'; entry.version += 1;
        await route.fulfill({ status: 200, headers, body: JSON.stringify(entry) });
        return;
      }
      if (entry && parts[2] === 'restore' && request.method() === 'POST') {
        entry.deletedAt = null; entry.status = 'draft'; entry.version += 1;
        await route.fulfill({ status: 200, headers, body: JSON.stringify(entry) });
        return;
      }
    }
    await route.fulfill({ status: 404, headers, body: JSON.stringify({ error: 'Not found' }) });
  });
}
const ROUTES = [
  { path: '', heading: /Đào Văn\s*Hùng/ },
  { path: 'projects/', heading: 'Dự án tiêu biểu' },
  { path: 'experience/', heading: 'Kinh nghiệm' },
  { path: 'skills/', heading: 'Năng lực chuyên môn' },
  { path: 'labs/', heading: 'Hướng dẫn triển khai và vận hành ứng dụng' },
  { path: 'ubuntu-server/', heading: 'Ubuntu Server — Cài đặt và triển khai backend' },
  { path: 'en/ubuntu-server/', heading: 'Ubuntu Server — Cài đặt và triển khai backend' },
  { path: 'about/', heading: 'Đào Văn Hùng' },
  { path: 'contact/', heading: 'Trao đổi về kỹ thuật và công việc' },
  { path: 'case-studies/', heading: 'Case study' },
  ...cmsEntries.filter((entry) => entry.contentType === 'projects' && entry.locale === 'vi')
    .map((entry) => ({ path: 'projects/?slug=' + encodeURIComponent(entry.slug), heading: String(entry.payload.title ?? entry.payload.id ?? entry.slug) })),
  ...cmsEntries.filter((entry) => entry.contentType === 'experiences' && entry.locale === 'vi' && entry.payload.displayOnExperiencePage === true)
    .map((entry) => ({ path: 'experience/?slug=' + encodeURIComponent(entry.slug), heading: String(entry.payload.role ?? entry.payload.id ?? entry.slug) })),
  ...cmsEntries.filter((entry) => entry.contentType === 'cases' && entry.locale === 'vi')
    .map((entry) => ({ path: 'case-studies/?slug=' + encodeURIComponent(entry.slug), heading: String(entry.payload.title ?? entry.payload.id ?? entry.slug) })),
  ...cmsEntries.filter((entry) => entry.contentType === 'labs' && entry.locale === 'vi')
    .map((entry) => ({ path: 'labs/?slug=' + encodeURIComponent(entry.slug), heading: String(entry.payload.title ?? entry.payload.id ?? entry.slug) })),
];

test('static pages and deep routes open directly and survive refresh under the Pages base', async ({ page }) => {
  test.setTimeout(120_000);
  for (const route of ROUTES) {
    const response = await page.goto(APP + route.path);
    expect(response?.status(), route.path).toBe(200);
    await expect(page.locator('main h1').first()).toContainText(route.heading);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', new RegExp('https://daovanhung-dev\\.github\\.io/portfolio/'));
    await page.reload();
    await expect(page.locator('main h1').first()).toContainText(route.heading);
  }
});

test('English routes preserve locale, translated content, and language switching', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(APP + 'en/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('main h1')).toHaveText('Đào Văn Hùng');
  await page.getByRole('button', { name: 'Menu' }).click();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toContainText('Technical notes');
  await expect(page.locator('link[rel="alternate"][hreflang="vi"]')).toHaveAttribute('href', new RegExp('/portfolio/$'));
  await page.getByRole('link', { name: 'Chuyển sang tiếng Việt' }).click();
  await expect(page).toHaveURL(/\/portfolio\/$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'vi');

  await page.goto(APP + 'en/' + projectPath('nanobio-mobile'));
  await expect(page.locator('main h1')).toHaveText('NanoBioAI · Mobile application and AI services');
  await expect(page.locator('main')).toContainText('The public store listing was checked');
  await expect(page.locator('main')).not.toContainText('Phát hành ứng dụng Android');

  await page.goto(APP + 'en/experience/fpt/');
  await expect(page.locator('main h1')).toHaveText('Fullstack Developer');
  await expect(page.locator('main')).toContainText('dozens of APIs');

  await page.goto(APP + 'en/ubuntu-server/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('.translation-fallback')).toBeVisible();
  await expect(page.locator('#ubuntu-runbook-content')).toBeVisible();
});

test('capability pages do not link to projects in either language', async ({ page }) => {
  await page.goto(APP + 'skills/');
  await expect(page.locator('.capability-card')).not.toHaveCount(0);
  await expect(page.locator('.capability-card a[href*="/projects/"]')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Dự án', exact: true })).toHaveAttribute('href', APP + 'projects/');

  await page.goto(APP + 'en/skills/');
  await expect(page.locator('.capability-card')).not.toHaveCount(0);
  await expect(page.locator('.capability-card a[href*="/projects/"]')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Projects', exact: true })).toHaveAttribute('href', APP + 'en/projects/');
});

test('technical notes link to the Ubuntu Server command runbook and respect lab publication state', async ({ page }) => {
  await page.goto(APP + 'labs/');
  await expect(page.getByRole('link', { name: /Ubuntu Server: cài đặt và triển khai ứng dụng/i })).toHaveAttribute('href', APP + 'ubuntu-server/');
  for (const title of ['Linux và SSH fundamentals', 'Networking fundamentals', 'Web security fundamentals', 'XiaoZhi / ESP32 source study']) {
    await expect(page.locator('main')).not.toContainText(title);
  }
  const diagnosticEntry = collections.labs.find((entry) => entry.data.id === 'server-connectivity-diagnostics');
  if (diagnosticEntry) {
    if (!isPublishedVi(diagnosticEntry)) {
      await expect(page.getByRole('link', { name: 'Chẩn đoán sự cố kết nối Ubuntu Server' })).toHaveCount(0);
      const response = await page.goto(APP + 'labs/' + diagnosticEntry.slug + '/');
      expect(response?.status()).toBe(404);
    } else {
      const labLink = page.getByRole('link', { name: 'Chẩn đoán sự cố kết nối Ubuntu Server' });
      await expect(labLink).toHaveAttribute('href', APP + 'labs/' + diagnosticEntry.slug + '/');
      await labLink.click();
      await expect(page.locator('main h1')).toHaveText('Chẩn đoán sự cố kết nối Ubuntu Server');
      await expect(page.locator('main')).toContainText('ghi nhận sự cố đã ẩn danh');
      const reportTable = page.locator('main table');
      expect(await reportTable.count()).toBeGreaterThan(0);
      expect(await reportTable.first().locator('tbody tr').count()).toBeGreaterThan(0);
      await expect(page.locator('main')).not.toContainText(/NanoBioAI|Study2Work|enp5s0|\/dev\/sdb|errors_count|emergency_ro/);
      await page.reload();
      await expect(page.locator('main h1')).toHaveText('Chẩn đoán sự cố kết nối Ubuntu Server');
    }
  }
});

test('content management page stays noindex and shows its admin login gate', async ({ page }) => {
  await page.goto(APP + 'admin/');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
  await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Quản trị hồ sơ năng lực', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Đăng nhập quản trị', level: 2 })).toBeVisible();
  await expect(page.getByLabel('Email quản trị')).toHaveValue('');
  await expect(page.getByLabel('Mật khẩu', { exact: true })).toHaveAttribute('type', 'password');
  await expect(page.locator('[data-admin-workspace]')).toBeHidden();
});

test('public content shows a retryable error when the CMS API is unavailable', async ({ page }) => {
  let requests = 0;
  await page.route(PORTFOLIO_API + '/**', (route) => { requests += 1; return route.abort(); });
  await page.goto(APP + 'labs/');
  await expect(page.locator('main')).toHaveAttribute('data-live-state', 'error');
  await expect(page.getByRole('alert')).toContainText('Portfolio chưa kết nối được với kho nội dung');
  const firstAttempt = requests;
  await page.getByRole('button', { name: 'Thử tải lại' }).click();
  await expect.poll(() => requests).toBeGreaterThan(firstAttempt);
  await expect(page.locator('main')).toHaveAttribute('data-live-state', 'error');
});

test('admin can create, edit, preview, publish, hide, and restore portfolio content', async ({ page }) => {
  await installAdminTestDoubles(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(APP + 'admin/');

  const unauthenticatedStatus = await page.evaluate(async (apiUrl) => {
    const response = await fetch(apiUrl + '/content', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });
    return response.status;
  }, PORTFOLIO_API);
  expect(unauthenticatedStatus).toBe(401);

  await page.getByLabel('Email quản trị').fill('admin@example.test');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('test-only-password');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page.locator('[data-admin-workspace]')).toBeVisible();
  await expect(page.locator('.admin-data-table tbody tr')).toHaveCount(0);

  await page.getByLabel('Loại nội dung').selectOption('projects');
  const listOnlyLayout = await page.locator('.admin-record-layout').evaluate((element) => getComputedStyle(element).gridTemplateColumns);
  expect(listOnlyLayout.trim().split(/\s+/)).toHaveLength(1);
  expect((await page.locator('.admin-record-list').boundingBox())?.width).toBeGreaterThan(1000);
  await page.getByRole('button', { name: 'Thêm nội dung' }).click();
  await expect(page.locator('[data-admin-record-form]')).toBeVisible();
  const listAndFormLayout = await page.locator('.admin-record-layout').evaluate((element) => getComputedStyle(element).gridTemplateColumns);
  expect(listAndFormLayout.trim().split(/\s+/)).toHaveLength(2);
  await page.getByLabel('Tên nội dung').fill('Định tuyến mạng');
  await page.getByLabel('Tóm tắt dự án').fill('Thiết kế luồng định tuyến có thể kiểm chứng.');
  await page.getByLabel('Đường dẫn nội bộ').fill('network-routing');
  const editor = page.getByLabel('Nội dung rich text');
  await editor.fill('Nội dung ban đầu. <script>window.__portfolioXss = true</script>');
  await page.getByRole('button', { name: 'Xem trước' }).click();
  await expect(page.locator('[data-admin-preview]')).toContainText('Nội dung ban đầu.');
  await expect(page.locator('[data-admin-preview] script, [data-admin-preview] img')).toHaveCount(0);
  expect(await page.evaluate(() => Object.hasOwn(window, '__portfolioXss'))).toBe(false);
  await page.getByRole('button', { name: 'Tiếp tục biên tập' }).click();
  await page.getByRole('button', { name: 'Lưu bản nháp' }).click();
  await expect(page.locator('[data-admin-workspace-message]')).toHaveText('Đã lưu bản nháp v1.');
  const createdRow = page.locator('.admin-data-table tbody tr').filter({ hasText: 'Định tuyến mạng' });
  await expect(createdRow).toContainText('Bản nháp');

  await createdRow.getByRole('button', { name: 'Biên tập' }).click();
  await page.getByLabel('Tên nội dung').fill('Định tuyến mạng · Bản cập nhật');
  await page.getByLabel('Nội dung rich text').fill('Nội dung sau khi sửa.');
  await page.getByRole('button', { name: 'Lưu bản nháp' }).click();
  await expect(page.locator('[data-admin-workspace-message]')).toHaveText('Đã lưu bản nháp v2.');
  const updatedRow = page.locator('.admin-data-table tbody tr').filter({ hasText: 'Định tuyến mạng · Bản cập nhật' });

  await updatedRow.getByRole('button', { name: 'Biên tập' }).click();
  await page.getByRole('button', { name: 'Xuất bản ngay' }).click();
  await expect(page.locator('[data-admin-workspace-message]')).toHaveText('Nội dung đã được xuất bản.');

  page.once('dialog', (dialog) => dialog.accept());
  await updatedRow.getByRole('button', { name: 'Ẩn' }).click();
  await expect(page.locator('[data-admin-workspace-message]')).toHaveText('Đã ẩn nội dung khỏi bản công khai.');
  await expect(page.locator('.admin-data-table tbody tr').filter({ hasText: 'Định tuyến mạng · Bản cập nhật' })).toHaveCount(0);

  await page.locator('[data-admin-show-deleted]').check();
  const hiddenRow = page.locator('.admin-data-table tbody tr').filter({ hasText: 'Định tuyến mạng · Bản cập nhật' });
  await expect(hiddenRow).toContainText('Đã ẩn');
  await hiddenRow.getByRole('button', { name: 'Khôi phục' }).click();
  await expect(page.locator('[data-admin-workspace-message]')).toHaveText('Đã khôi phục nội dung.');
  await expect(page.locator('.admin-data-table tbody tr').filter({ hasText: 'Đã ẩn' })).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

test('all previous Ubuntu Server URLs land on a current runbook section', async ({ page }) => {
  await page.goto(APP + 'ubuntu-server/');
  await expect(page.locator('main')).toHaveAttribute('data-live-state', 'ready');
  const rootIds = new Set(await page.locator('[id]').evaluateAll((elements) => elements.map((element) => element.id)));
  for (const alias of ubuntuAliases) {
    const response = await page.request.get(APP + 'ubuntu-server/' + alias.slug + '/');
    expect(response?.status(), alias.slug).toBe(200);
    const html = await response.text();
    const refresh = html.match(/http-equiv="refresh" content="0; url=([^"]+)"/i)?.[1];
    expect(refresh, alias.slug).toContain(`?legacy=${alias.slug}#`);
    const targetId = decodeURIComponent(refresh?.split('#')[1] ?? '');
    expect(rootIds.has(targetId), alias.slug).toBe(true);
  }

  await page.goto(APP + 'ubuntu-server/setup-netplan/');
  await expect(page).toHaveURL(/\/portfolio\/ubuntu-server\/\?legacy=setup-netplan#/);
  await expect(page.locator('main h1').first()).toContainText('Ubuntu Server');
  await expect(page.locator('#ubuntu-runbook-content')).toBeVisible();
  await page.reload();
  await expect(page).toHaveURL(/\/portfolio\/ubuntu-server\/\?legacy=setup-netplan#/);

  const dockerAlias = ubuntuAliases.find((alias) => alias.slug === 'deploy-docker-compose');
  await page.goto(APP + 'ubuntu-server/deploy-docker-compose/');
  await expect(page).toHaveURL(/\/portfolio\/ubuntu-server\/\?legacy=deploy-docker-compose#/);
  await expect(page.locator('#ubuntu-legacy-topic-note')).toContainText(dockerAlias?.notice ?? '');
  await expect(page.locator('#ubuntu-legacy-topic-note')).toBeVisible();
  if (dockerAlias?.notice) await expect(page.locator('#ubuntu-legacy-topic-note')).toContainText(dockerAlias.notice);
});

test('Ubuntu Server runbook search and section navigation work', async ({ page }) => {
  await page.goto(APP + 'ubuntu-server/');
  const search = page.getByRole('searchbox', { name: 'Tìm trong runbook Ubuntu Server' });
  await expect(page.locator('.ubuntu-runbook-toc > ol > li')).toHaveCount(10);
  await expect(page.locator('#full-runbook')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Cài Ubuntu Server' })).toBeVisible();
  await expect(page.locator('.ubuntu-runbook-hero')).toContainText('10 bước thao tác');
  await expect(page.locator('[data-ambient-player]')).toHaveCount(0);
  await expect(page.locator('main')).toContainText('chưa nghiệm thu trên một server thật');
  await expect(page.locator('main')).not.toContainText('Từ điển lệnh');
  await expect(page.locator('main')).not.toContainText('Case study lịch sử');

  await page.keyboard.press('/');
  await expect(search).toBeFocused();
  await search.fill('pg_isready');
  await expect(page.locator('#ubuntu-runbook-search-results')).toBeVisible();
  const result = page.locator('#ubuntu-runbook-search-results a').filter({ hasText: /PostgreSQL/i }).first();
  await expect(result).toBeVisible();
  await result.click();
  await expect(page).toHaveURL(/#.*postgresql/i);

  await page.keyboard.press('Control+k');
  await expect(search).toBeFocused();
  await search.fill('no-runbook-matches-this-query');
  await expect(page.locator('#ubuntu-runbook-search-status')).toContainText('Không tìm thấy');
  await page.keyboard.press('Escape');
  await expect(page.locator('#ubuntu-runbook-search-results')).toBeHidden();
});

test('Ubuntu Server runbook copies exact commands', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://127.0.0.1:4173' });
  await page.goto(APP + 'ubuntu-server/');
  await expect(page.locator('.ubuntu-runbook-code')).not.toHaveCount(0);

  const firstBlock = page.locator('.ubuntu-runbook-code').first();
  const firstCommand = await firstBlock.locator('code').innerText();
  const copy = firstBlock.getByRole('button', { name: /Sao chép khối mã/ });
  await copy.click();
  await expect(copy).toContainText('Đã sao chép');
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(firstCommand);

  const systemd = page.locator('.ubuntu-runbook-body').getByText('Tạo unit systemd chạy dưới service account');
  await expect(systemd).toBeVisible();
});

test('EduAI project uses its current brand and has a direct catalog route', async ({ page }) => {
  const sourceUrl = 'https://github.com/daovanhung-dev/LabVnua/blob/72c1090e7a76e0a10e9feb3e429fb86ba4c0c67b/README.md';

  await page.goto(APP + 'projects/');
  await expect(page.locator('[data-project-card] [data-status]')).toHaveCount(0);
  const card = page.locator('[data-project-card]').filter({ hasText: 'EduAI' });
  await expect(card).toHaveCount(1);
  await expect(card).not.toContainText('LabVnua');
  await expect(card.locator('h2 a')).toHaveAttribute('href', APP + 'projects/?slug=labvnua');

  await page.goto(APP + projectPath('labvnua'));
  await expect(page.locator('main h1')).toHaveText('EduAI · Ứng dụng thông tin học tập');
  await expect(page.locator('.detail-header [data-status="partial"]')).toBeVisible();
  await expect(page.locator('main')).toContainText(/API đào tạo VNUA/);
  await expect(page.locator('main')).toContainText(/Gemini qua REST/);
  await expect(page.locator('main')).toContainText(/một số mục menu chưa được nối thành luồng hoàn chỉnh/i);
  await expect(page.locator('main')).toContainText('chưa chạy ứng dụng');
  await expect(page.locator('main')).not.toContainText('LabVnua');
  await expect(page.locator('main a[href="' + sourceUrl + '"]')).toBeVisible();
});

test('NanoBio presents the product, technical scope, and verification limits', async ({ page }) => {
  const storeUrl = 'https://play.google.com/store/apps/details?id=com.nanobioai.app';
  await page.goto(APP);
  const nanoCard = page.locator('[data-project-card]').filter({ hasText: 'NanoBioAI · Ứng dụng và dịch vụ AI' });
  await expect(nanoCard.getByRole('link', { name: 'Google Play' })).toHaveAttribute('href', storeUrl);

  await page.goto(APP + projectPath('nanobio-mobile'));
  await expect(page.locator('main h1')).toHaveText('NanoBioAI · Ứng dụng và dịch vụ AI');
  await expect(page.locator('.project-prose')).toContainText('SQLite');
  await expect(page.locator('.project-prose')).toContainText('FastAPI');
  await expect(page.locator('.project-prose')).toContainText('Ollama');
  await expect(page.locator('.project-prose')).toContainText('chưa kiểm thử trực tiếp backend production');
  await expect(page.locator('.project-prose')).not.toContainText(/AI trên thiết bị|llamadart/i);
  await expect(page.getByRole('link', { name: 'Tải ứng dụng trên Google Play' })).toHaveAttribute('href', storeUrl);
  await expect(page.getByRole('heading', { name: 'Case study liên quan' })).toBeVisible();
  await expect(page.locator('.project-gallery img[data-project-screenshot]')).toHaveCount(8);

  await page.goto(APP + casePath('nano-local-cloud'));
  await expect(page.getByRole('heading', { name: 'Quyết định' })).toBeVisible();
  await expect(page.locator('main')).toContainText('SQLite');
  await expect(page.locator('main')).toContainText('API backend');
  await expect(page.locator('main')).not.toContainText(/AI trên thiết bị|llamadart/i);
});

test('project detail pages omit feature and evidence sections', async ({ page }) => {
  const projectPaths = [
    projectPath('nanobio-mobile'),
    projectPath('study2work'),
    projectPath('hvc-evolution'),
    projectPath('labvnua'),
    projectPath('ai-local'),
  ];

  for (const path of projectPaths) {
    await page.goto(APP + path);
    await expect(page.locator('main h1')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Tính năng và trạng thái' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Bằng chứng và liên kết' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Phạm vi kỹ thuật' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Công nghệ chính' })).toBeVisible();
  }
});

test('HVC project and case describe only the current public source snapshot', async ({ page }) => {
  const sourceUrl = 'https://github.com/daovanhung-dev/edu_center/tree/77256fc906eb83bcb9e18e9b5036491f4a635f57/frontend/src';
  await page.goto(APP + projectPath('hvc-evolution'));
  await expect(page.locator('main h1')).toHaveText('HVC Education · Quản lý lớp và hoạt động học tập');
  await expect(page.locator('main')).toContainText(/membership/i);
  await expect(page.locator('main')).toContainText(/Supabase/);
  await expect(page.locator('main')).toContainText(/production.*not verified/i);
  await expect(page.locator('main a[href="' + sourceUrl + '"]')).toBeVisible();

  await page.goto(APP + casePath('hvc-evolution'));
  await expect(page.locator('main h1')).toHaveText('HVC Education · Tổ chức lớp và theo dõi tiến độ học tập');
  await expect(page.locator('main')).toContainText(/Vue.*Supabase/i);
  await expect(page.locator('main')).toContainText(/chưa được xác minh/i);
  await expect(page.locator('main a[href="' + sourceUrl + '"]').first()).toBeVisible();
  await expect(page.locator('main a[href*="github.com/daovanhung-dev/edu_hvc"]')).toHaveCount(0);
});

test('navigation, theme switch, and keyboard focus work', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(APP);
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Đi tới nội dung chính' });
  await expect(skip).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main-content')).toBeFocused();

  const themeBefore = await page.locator('html').getAttribute('data-theme');
  const themeAfter = themeBefore === 'light' ? 'dark' : 'light';
  const toggle = page.getByRole('button', { name: /Chuyển giao diện/ });
  await toggle.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', themeAfter);
  const chosenLabel = themeAfter === 'light' ? 'Giao diện sáng' : 'Giao diện tối';
  await expect(toggle).toHaveAttribute('aria-pressed', String(themeAfter === 'light'));
  await expect(toggle).toContainText(chosenLabel);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', themeAfter);

  await page.getByRole('link', { name: 'Dự án' }).first().click();
  await expect(page).toHaveURL(/\/portfolio\/projects\/$/);
  await expect(page.getByRole('heading', { name: 'Dự án tiêu biểu', level: 1 })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', themeAfter);
  const routedToggle = page.getByRole('button', { name: /Chuyển giao diện/ });
  await expect(routedToggle).toHaveAttribute('aria-pressed', String(themeAfter === 'light'));
  await routedToggle.click();
  const themeAfterRoutedToggle = themeAfter === 'light' ? 'dark' : 'light';
  await expect(page.locator('html')).toHaveAttribute('data-theme', themeAfterRoutedToggle);

  await page.getByRole('link', { name: 'Giới thiệu' }).click();
  await expect(page).toHaveURL(/\/portfolio\/about\/$/);
  await expect(page.locator('html')).toHaveAttribute('data-theme', themeAfterRoutedToggle);
  await page.goBack();
  await expect(page).toHaveURL(/\/portfolio\/projects\/$/);
  await expect(page.locator('html')).toHaveAttribute('data-theme', themeAfterRoutedToggle);
  await page.goForward();
  await expect(page).toHaveURL(/\/portfolio\/about\/$/);
  await expect(page.locator('html')).toHaveAttribute('data-theme', themeAfterRoutedToggle);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', themeAfterRoutedToggle);
  await page.goto(APP + 'skills/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', themeAfterRoutedToggle);
});

test('system color preference is retained across navigation without a saved choice', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto(APP);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('dvh-theme'))).toBeNull();

  await page.goto(APP + 'projects/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

  await page.evaluate(() => localStorage.removeItem('dvh-theme'));
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(APP + 'about/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.goto(APP + 'skills/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('dvh-theme'))).toBeNull();
});

test('profile portraits load with base-aware URLs on home and about pages', async ({ page }) => {
  for (const path of ['', 'about/']) {
    await page.goto(APP + path);
    const portraits = page.locator('img[alt*="Đào Văn Hùng"]');
    await expect(portraits).toHaveCount(1);
    await expect(portraits).toBeVisible();
    await expect(portraits).toHaveAttribute('src', APP + 'AVT.jpg');
    const imageLoaded = await portraits.evaluate((image) => {
      const portrait = image as HTMLImageElement;
      return portrait.complete && portrait.naturalWidth > 0;
    });
    expect(imageLoaded, path || 'home').toBe(true);
  }
});

test('About gives recruiters a concise, cross-project profile', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(APP + 'about/');
  await expect(page.locator('main h1')).toHaveText('Đào Văn Hùng');
  await expect(page).toHaveTitle(/Giới thiệu — Đào Văn Hùng/);
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /kinh nghiệm, dự án và cách tiếp cận kỹ thuật/i);
  await expect(page.locator('.about-hero__actions').getByRole('link', { name: 'Xem dự án' })).toHaveAttribute('href', APP + 'projects/');
  await expect(page.locator('.about-hero__actions a[href="' + APP + 'contact/"]')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Công việc tôi đã tham gia' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Từ yêu cầu đến bàn giao' })).toBeVisible();
  const profile = cmsEntries.find((entry) => entry.contentType === 'profile' && entry.locale === 'vi');
  const sourceProjectSlugs = Array.isArray(profile?.payload.aboutProjectSlugs)
    ? profile.payload.aboutProjectSlugs.filter((slug): slug is string => typeof slug === 'string') : [];
  const publishedSlugs = new Set(publishedProjects.map((entry) => entry.slug));
  const expectedSlugs = sourceProjectSlugs.filter((slug) => publishedSlugs.has(slug));
  const projectRows = page.locator('.about-project-list > li');
  await expect(projectRows).toHaveCount(expectedSlugs.length);
  for (const slug of expectedSlugs) {
    await expect(page.locator('.about-project-list a[href="' + APP + 'projects/?slug=' + slug + '"]')).toHaveCount(2);
  }
  await page.reload();
  await expect(page.locator('.about-project-list > li')).toHaveCount(expectedSlugs.length);
});

test('header avatar loads on home and project pages with circular styling', async ({ page }) => {
  for (const path of ['', projectPath('nanobio-mobile')]) {
    await page.goto(APP + path);
    await expect(page.getByRole('link', { name: 'Đào Văn Hùng — trang chủ' })).toBeVisible();

    const avatar = page.locator('.brand__mark');
    await expect(avatar).toBeVisible();
    await expect(avatar).toHaveAttribute('src', APP + 'AVT2.jpg');
    await expect(avatar).toHaveAttribute('alt', '');
    await expect(avatar).toHaveAttribute('aria-hidden', 'true');
    await expect(avatar).toHaveCSS('width', '38px');
    await expect(avatar).toHaveCSS('height', '38px');
    await expect(avatar).toHaveCSS('border-radius', '50%');
    await expect(avatar).toHaveCSS('object-fit', 'cover');
    await expect(avatar).toHaveCSS('object-position', '50% 35%');

    const loaded = await avatar.evaluate((element) => {
      const image = element as HTMLImageElement;
      return image.complete && image.naturalWidth === 256 && image.naturalHeight === 256;
    });
    expect(loaded, path || 'home').toBe(true);
  }
});

test('experience page presents a concise timeline with one FPT role', async ({ page }) => {
  await page.goto(APP + 'experience/');
  const entries = page.locator('[data-experience-entry]');
  await expect(entries).toHaveCount(3);
  expect(await entries.evaluateAll((items) => items.map((item) => (item as HTMLElement).dataset.experienceId))).toEqual([
    'fpt', 'vnua-study', 'maiatech',
  ]);
  const fpt = page.locator('[data-experience-id="fpt"]');
  await expect(fpt.locator('h3')).toHaveText('Fullstack Developer');
  await expect(fpt.locator('time')).toHaveText('03/2026–10/2026');
  await expect(fpt).toContainText('phân tích yêu cầu');
  await expect(fpt).not.toContainText(/intern|fresher|50 API|30 API/i);
  await expect(fpt.locator('[data-experience-detail-link]')).toHaveAttribute('href', APP + 'experience/?slug=fpt');
  await expect(page.locator('[data-experience-id="vnua-study"] h3')).toHaveText('Flutter Team Lead');
  await expect(page.locator('[data-experience-id="maiatech"] h3')).toHaveText('Backend Developer Intern');
  await expect(page.locator('[data-experience-id="fpt-fresher"]')).toHaveCount(0);

  for (const width of [360, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    const dimensions = await page.locator('html').evaluate((element) => ({ client: element.clientWidth, scroll: element.scrollWidth }));
    expect(dimensions.scroll, width + 'px experience page').toBeLessThanOrEqual(dimensions.client);
  }
});

test('FPT experience detail consolidates the role and preserves legacy access', async ({ page }) => {
  await page.goto(APP + 'experience/fpt/');
  await expect(page.locator('main h1')).toHaveText('Fullstack Developer');
  await expect(page.locator('main')).toContainText('03/2026–10/2026');
  await expect(page.locator('main')).toContainText('Flask');
  await expect(page.locator('main')).toContainText('FastAPI');
  await expect(page.locator('main')).toContainText('Vue.js');
  await expect(page.locator('main')).toContainText('Angular');
  await expect(page.locator('.experience-detail-prose')).toContainText('hàng chục API');
  await expect(page.locator('.experience-detail-prose')).not.toContainText(/50 API|30 API|intern|fresher/i);
  await expect(page.locator('.experience-detail__photo img[alt^="Khuôn viên"]')).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'Thông tin campus FPT Software' })).toBeVisible();

  const legacyResponse = await page.request.get(APP + 'experience/fpt-fresher/');
  expect(legacyResponse.status()).toBe(200);
  const legacyHtml = await legacyResponse.text();
  expect(legacyHtml).toContain('noindex, nofollow');
  expect(legacyHtml).toContain('experience/fpt/');
  await page.goto(APP + 'experience/fpt-fresher/');
  await expect(page).toHaveURL(/\/portfolio\/experience\/fpt\/$/);
  await expect(page.locator('main h1')).toHaveText('Fullstack Developer');

  await page.goto(APP + 'en/experience/fpt/');
  await expect(page.locator('main h1')).toHaveText('Fullstack Developer');
  await expect(page.locator('main')).toContainText('dozens of APIs');
});

test('experience details connect source-backed work to the relevant projects', async ({ page }) => {
  await page.goto(APP + 'experience/vnua-study/');
  await expect(page.locator('main h1')).toHaveText('Flutter Team Lead');
  await expect(page.locator('main')).toContainText('EduAI');
  await expect(page.locator('main')).toContainText('nhóm năm thành viên');
  await expect(page.getByRole('link', { name: 'Trang giới thiệu CREI' })).toHaveAttribute('href', 'https://crei.vnua.edu.vn/?page_id=29');
  await expect(page.locator('main a[href="' + APP + 'projects/?slug=labvnua"]')).toBeVisible();

  await page.goto(APP + 'experience/maiatech/');
  await expect(page.locator('main h1')).toHaveText('Backend Developer Intern');
  await expect(page.locator('main')).toContainText('Node.js');
  await expect(page.locator('main')).toContainText('MySQL');
  await expect(page.locator('.experience-detail__facts').getByRole('link', { name: 'Website chính thức' })).toBeVisible();
  await expect(page.locator('main')).not.toContainText(/Learn2Earn|hồ sơ CV/i);
});

test('music and demo credentials are not shipped in the public artifact', async ({ page }) => {
  await page.goto(APP);
  await expect(page.locator('audio, [data-ambient-player], [data-countdown]')).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText(/hr-demo-s2w|0b75be9fb2e21fe5c156d1e43c91b964d0c0/);
  const response = await page.request.get(APP + 'mp3/background-music-part-1.mp3');
  expect(response.status()).toBe(404);
});

test('homepage leads with three evenly sized selected projects', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(APP);
  await expect(page.locator('main h1')).toContainText(/Đào Văn\s*Hùng/);
  await expect(page.getByRole('heading', { name: 'Sản phẩm tôi đã tham gia phát triển' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Từ yêu cầu đến bàn giao' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Bạn đang tìm người cùng giải quyết một bài toán phần mềm?' })).toBeVisible();
  const cards = page.locator('.home-page [data-project-card]');
  await expect(cards).toHaveCount(3);
  const nanoBioCard = page.locator('.home-page [data-project-id="nanobio-mobile"]');
  await expect(nanoBioCard.locator('.project-card__cover')).toHaveCount(0);
  const nanoBioLogo = nanoBioCard.locator('.project-card__logo');
  await expect(nanoBioLogo).toBeVisible();
  const nanoBioLogoBounds = await nanoBioLogo.boundingBox();
  expect(nanoBioLogoBounds?.width).toBeLessThanOrEqual(92);
  expect(nanoBioLogoBounds?.height).toBeLessThanOrEqual(42);
  const desktopBounds = await cards.evaluateAll((items) => items.map((item) => {
    const rect = item.getBoundingClientRect();
    return { width: rect.width, height: rect.height };
  }));
  expect(Math.max(...desktopBounds.map((item) => item.width)) - Math.min(...desktopBounds.map((item) => item.width))).toBeLessThanOrEqual(1);
  expect(Math.max(...desktopBounds.map((item) => item.height)) - Math.min(...desktopBounds.map((item) => item.height))).toBeLessThanOrEqual(1);

  await page.setViewportSize({ width: 390, height: 844 });
  const mobileBounds = await cards.evaluateAll((items) => items.map((item) => item.getBoundingClientRect()));
  expect(mobileBounds.every((rect) => rect.width > 300 && rect.x >= 0)).toBe(true);
  expect(await page.locator('.home-page').evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
});

test('project catalog keeps published projects balanced in a responsive two-column grid', async ({ page }) => {
  await page.goto(APP + 'projects/');
  const cards = page.locator('[data-project-card]');
  await expect(cards).toHaveCount(publishedProjects.length);
  const catalog = page.locator('.project-catalog-grid');
  await page.setViewportSize({ width: 1440, height: 1000 });
  expect(await catalog.evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(' ').length)).toBe(2);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await catalog.evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(' ').length)).toBe(1);
});

test('project filters retain the selected group in the URL and an all-items state', async ({ page, browser }) => {
  await page.goto(APP + 'projects/');
  const cards = page.locator('[data-project-card]');
  const deviceSoftwareCount = publishedProjects.filter((entry) => entry.payload.filterGroup === 'device-software').length;
  await expect(cards).toHaveCount(publishedProjects.length);
  await expect(page.getByRole('link', { name: /ai_local · Mô hình ngôn ngữ trên thiết bị/ })).toBeVisible();
  await expect(cards.locator('[data-status]')).toHaveCount(0);
  const mobileAi = page.getByRole('button', { name: 'Phần mềm trên thiết bị' });
  await mobileAi.click();
  await expect(cards.filter({ visible: true })).toHaveCount(deviceSoftwareCount);
  await expect(page).toHaveURL(/group=device-software/);
  await expect(page.getByText(`Đang hiển thị ${deviceSoftwareCount} dự án.`)).toBeAttached();
  await page.getByRole('button', { name: 'Tất cả' }).click();
  await expect(page).not.toHaveURL(/group=device-software/);
  await expect(cards.filter({ visible: true })).toHaveCount(publishedProjects.length);

  const noScript = await browser.newPage({ javaScriptEnabled: false });
  await noScript.goto(APP + 'projects/');
  await expect(noScript.locator('[data-filter-bar]')).toHaveCount(0);
  await expect(noScript.locator('[data-ambient-player]')).toHaveCount(0);
  await expect(noScript.getByRole('heading', { name: 'Nội dung portfolio cần JavaScript' })).toBeVisible();
  await expect(noScript.locator('[data-project-card]')).toHaveCount(0);
  await noScript.close();
});

test('Study2Work separates its product direction from verified implementation scope', async ({ page }) => {
  await page.goto(APP + 'projects/');
  const studyCard = page.locator('[data-project-card]').filter({ hasText: 'Study2Work · Nền tảng học tập và nghề nghiệp' });
  await expect(studyCard.locator('.project-card__logo')).toHaveAttribute('src', APP + 'projects/study2work/study2work-mark.svg');
  await page.goto(APP + projectPath('study2work'));
  await expect(page.getByRole('heading', { name: 'Study2Work · Nền tảng học tập và nghề nghiệp' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Đã thử luồng học viên' })).toBeVisible();
  await expect(page.locator('main')).toContainText('Tech Lead / Full-stack Developer');
  await expect(page.locator('main')).toContainText('66 Study API IDs');
  await expect(page.locator('main')).toContainText('21 Work API operations');
  await expect(page.locator('main')).toContainText('Study–Work chưa tích hợp hoàn chỉnh');
  await expect(page.locator('body')).not.toContainText(/hr-demo-s2w|0b75be9fb2e21fe5c156d1e43c91b964d0c0/);
  await expect(page.getByRole('link', { name: /Mở mã nguồn Study2Work/ })).toHaveAttribute('href', 'https://github.com/daovanhung-dev/Study2Work');

  await page.goto(APP + casePath('study-contracts'));
  await expect(page.locator('main h1')).toHaveText('Study2Work · Thiết kế API và phạm vi triển khai');
  await expect(page.getByRole('heading', { name: 'Quyết định' })).toBeVisible();
  await expect(page.locator('main')).toContainText(/API #99–103/i);
  await expect(page.locator('main')).toContainText(/đăng nhập.*hồ sơ Học viên.*đăng xuất/i);
});

test('case navigation, reduced motion, and private project boundaries render correctly', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(APP + casePath('nano-local-cloud'));
  await expect(page.getByRole('navigation', { name: 'Trong case study' }).getByRole('link', { name: 'Quyết định' })).toBeVisible();
  await expect(page.getByText(/MISSING_SOURCE|tự xác nhận|tự thuật|unverified|chưa được cung cấp|mức attribution/i)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Giới hạn', level: 2 })).toBeVisible();
  const scrollBehavior = await page.locator('html').evaluate((element) => getComputedStyle(element).scrollBehavior);
  expect(scrollBehavior).toBe('auto');

  const removedProject = await page.goto(APP + 'projects/privacy-safe-story-delivery/');
  expect(removedProject?.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'Không tìm thấy trang này.' })).toBeVisible();
});

test('unknown direct route returns a readable 404 with working base links', async ({ page }) => {
  const response = await page.goto(APP + 'does-not-exist/');
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'Không tìm thấy trang này.' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Về trang chủ/ })).toHaveAttribute('href', APP);
  await expect(page.getByRole('link', { name: 'Xem dự án' })).toHaveAttribute('href', APP + 'projects/');
});

test('responsive routes have no horizontal overflow at required widths', async ({ page }) => {
  test.setTimeout(90_000);
  const paths = [
    '', 'projects/', projectPath('nanobio-mobile'), projectPath('study2work'), 'experience/', 'experience/maiatech/', 'skills/',
    'labs/', ...(collections.labs.filter(isPublishedVi).map((entry) => 'labs/' + entry.slug + '/')),
    'ubuntu-server/', 'ubuntu-server/setup-netplan/', 'ubuntu-server/operate-port-443-playbook/',
    'about/', 'contact/', casePath('nano-local-cloud'), casePath('study-contracts'),
  ];
  const widths = [320, 360, 390, 768, 1024, 1280, 1440];
  for (const path of paths) {
    await page.goto(APP + path);
    await expect(page.locator('main h1').first()).toBeVisible();
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(async () => {
        await document.fonts.ready;
      });
      await page.evaluate(() => new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }));
      const dimensions = await page.evaluate(() => {
        const viewport = document.documentElement.clientWidth;
        const overflowingElements = Array.from(document.querySelectorAll('body *'))
          .map((element) => {
            const rect = element.getBoundingClientRect();
            const className = (element.getAttribute('class') ?? '').trim().split(/\s+/).filter(Boolean).join('.');
            const selector = element.id
              ? `${element.tagName.toLowerCase()}#${element.id}`
              : `${element.tagName.toLowerCase()}${className ? `.${className}` : ''}`;
            return { selector, left: Math.round(rect.left), right: Math.round(rect.right) };
          })
          .filter((element) => element.left < 0 || element.right > viewport)
          .slice(0, 8)
          .map((element) => `${element.selector} [${element.left}, ${element.right}]`);

        return {
          viewport,
          page: document.documentElement.scrollWidth,
          overflowingElements,
        };
      });
      expect(
        dimensions.page,
        `${width}px on ${path} (scrollWidth ${dimensions.page}, viewport ${dimensions.viewport}; overflowing elements: ${dimensions.overflowingElements.join(', ') || 'none'})`,
      ).toBeLessThanOrEqual(dimensions.viewport);
    }
  }
});

test('representative routes pass automated accessibility checks', async ({ page }) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const englishNanoPath = 'en/' + projectPath('nanobio-mobile');
  const englishStudyCasePath = 'en/' + casePath('study-contracts');
  const accessibilityPaths = [
    '', 'projects/', projectPath('study2work'), 'experience/', 'experience/maiatech/', 'about/', 'labs/',
    ...collections.labs.filter(isPublishedVi).map((entry) => 'labs/' + entry.slug + '/'),
    'ubuntu-server/', 'en/ubuntu-server/', casePath('nano-local-cloud'), casePath('study-contracts'), 'contact/',
    'en/', 'en/about/', 'en/projects/', englishNanoPath, 'en/experience/', 'en/experience/maiatech/', 'en/labs/',
    ...collections.labs.filter((entry) => entry.data.publishedEn !== false).map((entry) => 'en/labs/' + entry.slug + '/'),
    'en/case-studies/', englishStudyCasePath, 'en/contact/',
  ];
  for (const path of accessibilityPaths) {
    await page.goto(APP + path);
    for (const theme of ['dark', 'light']) {
      await page.evaluate((value) => { document.documentElement.dataset.theme = value; }, theme);
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      expect(
        results.violations.map((violation) => ({
          id: violation.id,
          nodes: violation.nodes.map((node) => ({ target: node.target, summary: node.failureSummary })),
        })),
        path + ' / ' + theme,
      ).toEqual([]);
    }
  }
});

test('captures recruiter-facing desktop and mobile previews', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(APP);
  await page.screenshot({ path: 'test-results/recruiter-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: 'test-results/recruiter-mobile.png', fullPage: true });
});
