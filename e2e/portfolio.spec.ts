import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { readPortfolioData } from '../scripts/content-data.mjs';

const ubuntuAliases = JSON.parse(readFileSync(new URL('../src/data/ubuntuServerAliases.json', import.meta.url), 'utf8')) as Array<{ slug: string; notice?: string }>;

const APP = '/portfolio/';
const PORTFOLIO_API = 'https://br-flat-sky-bi67rotd-portfolioapi.compute.c-5.ap-southeast-1.aws.neon.tech';
const NEON_AUTH = 'https://ep-small-butterfly-bizqtrxi.neonauth.c-5.ap-southeast-1.aws.neon.tech/neondb/auth';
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
  { path: 'skills/', heading: 'Kỹ năng được hình thành qua công việc thực tế.' },
  { path: 'labs/', heading: 'Thực hành kỹ thuật, ghi lại điều có thể kiểm chứng.' },
  { path: 'ubuntu-server/', heading: 'Ubuntu Server — Cài đặt và triển khai backend' },
  { path: 'about/', heading: 'Đào Văn Hùng' },
  { path: 'contact/', heading: 'Trao đổi về kỹ thuật và công việc' },
  { path: 'case-studies/', heading: 'Case study' },
  ...collections.projects.filter(isPublishedVi).map((entry) => ({ path: 'projects/' + entry.slug + '/', heading: entry.data.title ?? entry.data.id })),
  ...collections.experiences
    .filter((entry) => isPublishedVi(entry) && entry.data.displayOnExperiencePage === true)
    .map((entry) => ({ path: 'experience/' + entry.slug + '/', heading: entry.data.role ?? entry.data.id })),
  ...collections.cases.filter(isPublishedVi).map((entry) => ({ path: 'case-studies/' + entry.slug + '/', heading: entry.data.title ?? entry.data.id })),
  ...collections.labs.filter(isPublishedVi).map((entry) => ({ path: 'labs/' + entry.slug + '/', heading: entry.data.title ?? entry.data.id })),
];

test('static pages and deep routes open directly and survive refresh under the Pages base', async ({ page }) => {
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
  await expect(page.locator('main h1')).toHaveText('Đào Văn Hùng.');
  await page.getByRole('button', { name: 'Menu' }).click();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toContainText('Technical notes');
  await expect(page.locator('link[rel="alternate"][hreflang="vi"]')).toHaveAttribute('href', new RegExp('/portfolio/$'));
  await page.getByRole('link', { name: 'Chuyển sang tiếng Việt' }).click();
  await expect(page).toHaveURL(/\/portfolio\/$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'vi');

  await page.goto(APP + 'en/' + projectPath('nanobio-mobile'));
  await expect(page.locator('main h1')).toHaveText('NanoBioAI · Mobile product and AI services');
  await expect(page.locator('main')).toContainText('The public store listing was checked');
  await expect(page.locator('main')).not.toContainText('Phát hành ứng dụng Android');

  await page.goto(APP + 'en/experience/fpt/');
  await expect(page.locator('main h1')).toHaveText('Full-stack developer intern');
  await expect(page.locator('main')).toContainText('Created detailed designs and test cases for 30 APIs and 13 screens');
});

test('technical notes link to the Ubuntu Server command runbook and respect lab publication state', async ({ page }) => {
  await page.goto(APP + 'labs/');
  await expect(page.getByRole('link', { name: /Ubuntu Server: cài đặt và triển khai backend/i })).toHaveAttribute('href', APP + 'ubuntu-server/');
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
  await page.goto(APP + 'admin/content/');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
  await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Quản trị hồ sơ năng lực', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Đăng nhập quản trị', level: 2 })).toBeVisible();
  await expect(page.getByLabel('Email quản trị')).toHaveValue('');
  await expect(page.getByLabel('Mật khẩu', { exact: true })).toHaveAttribute('type', 'password');
  await expect(page.locator('[data-admin-workspace]')).toBeHidden();
});

test('public content remains readable when the CMS API is unavailable', async ({ page }) => {
  await page.route(PORTFOLIO_API + '/**', (route) => route.abort());
  await page.goto(APP + 'labs/');
  await expect(page.getByRole('heading', { name: 'Thực hành kỹ thuật, ghi lại điều có thể kiểm chứng.' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Ubuntu Server: cài đặt và triển khai backend/i })).toBeVisible();

  await page.goto(APP + 'skills/');
  await expect(page.locator('main h1')).toHaveText('Kỹ năng được hình thành qua công việc thực tế.');
  await expect(page.locator('main')).toContainText('API, kiến trúc backend và hợp đồng tích hợp');
});

test('admin can create, edit, preview, publish, hide, and restore portfolio content', async ({ page }) => {
  await installAdminTestDoubles(page);
  await page.goto(APP + 'admin/content/');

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
  await expect(page.locator('.admin-record')).toHaveCount(0);

  await page.getByLabel('Loại nội dung').selectOption('projects');
  await page.getByRole('button', { name: 'Thêm nội dung' }).click();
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
  const createdRow = page.locator('.admin-record').filter({ hasText: 'Định tuyến mạng' });
  await expect(createdRow).toContainText('Bản nháp');

  await createdRow.getByRole('button', { name: 'Biên tập' }).click();
  await page.getByLabel('Tên nội dung').fill('Định tuyến mạng · Bản cập nhật');
  await page.getByLabel('Nội dung rich text').fill('Nội dung sau khi sửa.');
  await page.getByRole('button', { name: 'Lưu bản nháp' }).click();
  await expect(page.locator('[data-admin-workspace-message]')).toHaveText('Đã lưu bản nháp v2.');
  const updatedRow = page.locator('.admin-record').filter({ hasText: 'Định tuyến mạng · Bản cập nhật' });

  await updatedRow.getByRole('button', { name: 'Biên tập' }).click();
  await page.getByRole('button', { name: 'Xuất bản và dựng site' }).click();
  await expect(page.locator('[data-admin-workspace-message]')).toHaveText('Đã đưa phiên bản vào hàng đợi triển khai.');

  page.once('dialog', (dialog) => dialog.accept());
  await updatedRow.getByRole('button', { name: 'Ẩn' }).click();
  await expect(page.locator('[data-admin-workspace-message]')).toHaveText('Đã ẩn nội dung khỏi bản công khai.');
  await expect(page.locator('.admin-record').filter({ hasText: 'Định tuyến mạng · Bản cập nhật' })).toHaveCount(0);

  await page.locator('[data-admin-show-deleted]').check();
  const hiddenRow = page.locator('.admin-record').filter({ hasText: 'Định tuyến mạng · Bản cập nhật' });
  await expect(hiddenRow).toContainText('Đã ẩn');
  await hiddenRow.getByRole('button', { name: 'Khôi phục' }).click();
  await expect(page.locator('[data-admin-workspace-message]')).toHaveText('Đã khôi phục nội dung.');
  await expect(page.locator('.admin-record').filter({ hasText: 'Đã ẩn' })).toHaveCount(0);
});

test('all previous Ubuntu Server URLs land on a current runbook section', async ({ page }) => {
  await page.goto(APP + 'ubuntu-server/');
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
  await expect(card.locator('h2 a')).toHaveAttribute('href', APP + projectPath('labvnua'));

  await page.goto(APP + projectPath('labvnua'));
  await expect(page.locator('main h1')).toHaveText('EduAI · Ứng dụng học vụ trên Flutter');
  await expect(page.locator('.detail-header [data-status="partial"]')).toBeVisible();
  await expect(page.locator('main')).toContainText(/API đào tạo VNUA/);
  await expect(page.locator('main')).toContainText(/Gemini qua REST/);
  await expect(page.locator('main')).toContainText(/một số mục menu chưa được nối thành luồng hoàn chỉnh/i);
  await expect(page.locator('main')).toContainText(/chưa chạy ứng dụng.*xác minh dịch vụ\/production/i);
  await expect(page.locator('main')).not.toContainText('LabVnua');
  await expect(page.locator('main a[href="' + sourceUrl + '"]')).toBeVisible();
});

test('NanoBio presents its updated project details without stale on-device claims', async ({ page }) => {
  const storeUrl = 'https://play.google.com/store/apps/details?id=com.nanobioai.app';
  await page.goto(APP);
  const nanoCard = page.locator('[data-project-card]').filter({ hasText: 'NanoBioAI · Ứng dụng và dịch vụ AI' });
  const coverImage = nanoCard.locator('.project-card__cover img');
  await expect(coverImage).toHaveAttribute('src', APP + 'projects/nanobio/logo.jpg');
  await expect(coverImage).not.toHaveAttribute('alt', '');
  await expect.poll(() => coverImage.evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await expect(nanoCard.getByRole('link', { name: 'Google Play' })).toHaveAttribute('href', storeUrl);

  await page.goto(APP + projectPath('nanobio-mobile'));
  await expect(page.locator('main h1')).toHaveText('NanoBioAI · Ứng dụng và dịch vụ AI');
  const projectTables = page.locator('.project-prose table');
  await expect(projectTables).toHaveCount(2);
  const architectureTable = projectTables.nth(0);
  const responsibilityTable = projectTables.nth(1);
  await expect(architectureTable).toHaveAccessibleName('Thành phần kiến trúc và công nghệ NanoBioAI');
  await expect(responsibilityTable).toHaveAccessibleName('Phạm vi công việc và trách nhiệm trong dự án NanoBioAI');
  for (const table of [architectureTable, responsibilityTable]) {
    await expect(table.getByRole('row')).toHaveCount(11);
    await expect(table.getByRole('rowheader')).toHaveCount(10);
  }
  await expect(architectureTable).toContainText('Application Architecture');
  await expect(architectureTable).toContainText('Nginx, Reverse Proxy, HTTPS');
  await expect(architectureTable.evaluate((table) => table.scrollWidth <= table.clientWidth)).resolves.toBe(true);
  await expect(responsibilityTable).toContainText('Product Delivery');
  await expect(responsibilityTable).toContainText('Triển khai và phát hành sản phẩm');
  await expect(responsibilityTable.evaluate((table) => table.scrollWidth <= table.clientWidth)).resolves.toBe(true);
  await page.setViewportSize({ width: 360, height: 800 });
  await expect(architectureTable.evaluate((table) => table.scrollWidth <= table.clientWidth)).resolves.toBe(true);
  await expect(responsibilityTable.evaluate((table) => table.scrollWidth <= table.clientWidth)).resolves.toBe(true);
  await expect(architectureTable.getByRole('rowheader', { name: 'Application Architecture' })).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(page.locator('main')).toContainText(/SQLite/);
  await expect(page.locator('main')).toContainText(/FastAPI.*Ollama/);
  await expect(page.locator('main')).not.toContainText(/AI trên thiết bị|llamadart/i);
  await expect(page.getByRole('heading', { name: 'Tính năng và trạng thái' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Bằng chứng và liên kết' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Tải ứng dụng trên Google Play' })).toHaveAttribute('href', storeUrl);
  await expect(page.getByRole('heading', { name: 'Case study liên quan' })).toBeVisible();

  const gallery = page.locator('.project-gallery');
  const screenshots = gallery.locator('img[data-project-screenshot]');
  await expect(gallery.getByRole('heading', { name: 'Màn hình NanoBio' })).toBeVisible();
  await expect(screenshots).toHaveCount(8);
  for (const [index, screenshot] of (await screenshots.all()).entries()) {
    await expect(screenshot).toHaveAttribute('src', APP + 'projects/nanobio/screen-' + String(index + 1).padStart(2, '0') + '.jpg');
    await expect(screenshot).not.toHaveAttribute('alt', '');
    await screenshot.scrollIntoViewIfNeeded();
    await expect.poll(() => screenshot.evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  }

  await page.goto(APP + casePath('nano-local-cloud'));
  await expect(page.getByRole('heading', { name: 'Quyết định' })).toBeVisible();
  await expect(page.locator('main')).toContainText(/Tôi đối chiếu Flutter entrypoint/i);
  await expect(page.locator('main')).not.toContainText(/AI trên thiết bị|llamadart/i);
  await expect(page.locator('a[href="https://github.com/daovanhung-dev/NanoBioAI/blob/d867cd134fd03635022af306229d8a0c3ef64c8e/backend/src/nanobio_backend/modules/edge_api/router.py"]')).toBeVisible();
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

test('HVC project and case cite the current edu_center source snapshot', async ({ page }) => {
  const sourceUrl = 'https://github.com/daovanhung-dev/edu_center/tree/77256fc906eb83bcb9e18e9b5036491f4a635f57/frontend/src';

  await page.goto(APP + projectPath('hvc-evolution'));
  await expect(page.locator('main h1')).toHaveText('HVC Education · Luồng học vụ và dữ liệu');
  await expect(page.locator('main')).toContainText(/membership.*lịch lặp.*buổi học/i);
  await expect(page.locator('main')).toContainText(/RLS.*RPC.*Edge Functions/i);
  await expect(page.locator('main')).not.toContainText(/FastAPI|Angular/i);
  await expect(page.locator('main a[href="' + sourceUrl + '"]')).toBeVisible();

  await page.goto(APP + casePath('hvc-evolution'));
  await expect(page.locator('main h1')).toHaveText('HVC Education · Tổ chức lớp và theo dõi tiến độ học tập');
  await expect(page.locator('main')).toContainText(/lần rà soát này/i);
  await expect(page.locator('main')).toContainText(/Supabase runtime/i);
  await expect(page.locator('main')).toContainText(/không mang chức năng lịch sử/i);
  await expect(page.locator('main a[href*="github.com/daovanhung-dev/edu_hvc"]')).toHaveCount(0);
  await expect(page.locator('main a[href*="github.com/daovanhung-dev/HVC_EDU/blob"]')).toHaveCount(0);
  await expect(page.locator('main a[href="' + sourceUrl + '"]').first()).toBeVisible();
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

test('About presents Tech Lead capability, project breadth, and end-to-end responsibility', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(APP + 'about/');

  await expect(page.locator('main h1')).toHaveText('Đào Văn Hùng');
  await expect(page).toHaveTitle(/Giới thiệu — Đào Văn Hùng/);
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /kiến trúc hệ thống.*có thể dẫn dắt kỹ thuật/);
  await expect(page.locator('main')).toContainText(/dẫn dắt kỹ thuật/i);
  await expect(page.getByRole('link', { name: 'Xem dự án' }).first()).toHaveAttribute('href', APP + 'projects/');
  await expect(page.locator('.about-hero__actions').getByRole('link', { name: 'Liên hệ' })).toHaveAttribute('href', APP + 'contact/');
  await expect(page.locator('[data-ambient-player]')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Trách nhiệm không dừng ở lúc code chạy' })).toBeVisible();

  const projectSlugs = collections.profile[0].data.aboutProjectSlugs ?? [];
  const expectedRoles = [
    'Tech Lead / Full-stack Developer',
    'Technical Owner / Full-stack Developer',
    'Flutter Team Lead',
    'Full-stack Developer',
    'Flutter Developer',
    'Đóng góp trong fork · Hỗ trợ bo mạch và tài liệu',
  ];
  const projectCards = page.locator('[data-about-project]');
  expect(await projectCards.evaluateAll((cards) => cards.map((card) => (card as HTMLElement).dataset.aboutProject))).toEqual(projectSlugs);
  for (const [index, slug] of projectSlugs.entries()) {
    const card = page.locator('[data-about-project="' + slug + '"]');
    await expect(card.locator('h3 a')).toHaveAttribute('href', APP + 'projects/' + slug + '/');
    await expect(card.locator('.about-project-card__role')).toHaveText(expectedRoles[index]);
    await expect(card.locator('[data-status]')).toHaveCount(0);
    await expect(card.getByRole('link', { name: 'Xem dự án' })).toHaveAttribute('href', APP + 'projects/' + slug + '/');
  }

  await expect(page.locator('.about-principle-card')).toHaveCount(3);
  expect(await page.locator('.about-workflow li').evaluateAll((steps) => steps.map((step) => (
    step.textContent?.replace(/^\s*\d+\s*/, '').trim()
  )))).toEqual(['Làm rõ', 'Thiết kế', 'Triển khai & kiểm thử', 'Bàn giao']);

  const aboutBounds = await page.locator('.about-page').boundingBox();
  expect(aboutBounds).not.toBeNull();
  await expect(page.locator('[data-ambient-player]')).toHaveCount(0);

  await page.reload();
  await expect(page.locator('main h1')).toHaveText('Đào Văn Hùng');
  await expect(page.locator('[data-about-project]')).toHaveCount(6);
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

test('experience page presents the four selected work stages with dates, maps, and related technologies', async ({ page }) => {
  await page.goto(APP + 'experience/');
  await expect(page.locator('[data-ambient-player]')).toHaveCount(0);

  const entries = page.locator('[data-experience-entry]');
  await expect(entries).toHaveCount(4);
  expect(await entries.evaluateAll((items) => items.map((item) => (item as HTMLElement).dataset.experienceId))).toEqual([
    'fpt-fresher', 'fpt', 'vnua-study', 'maiatech',
  ]);
  await expect(page.locator('main a[href*="/projects/"]')).toHaveCount(0);

  const expectedStages = [
    { id: 'fpt-fresher', organization: 'CÔNG TY TNHH PHẦN MỀM FPT · HÒA LẠC (F2)', role: 'Full-stack Developer Fresher', period: '07/2026–10/2026', map: 'https://maps.app.goo.gl/dA3DyvS7BwZFpBPB6' },
    { id: 'fpt', organization: 'CÔNG TY TNHH PHẦN MỀM FPT · HÒA LẠC (F2)', role: 'Full-stack Developer Intern', period: '03/2026–07/2026', map: 'https://maps.app.goo.gl/dA3DyvS7BwZFpBPB6' },
    { id: 'vnua-study', organization: 'Trung tâm Nghiên cứu xuất sắc và Đổi mới sáng tạo (CREI) · Học viện Nông nghiệp Việt Nam', role: 'Flutter Team Lead', period: '11/2025–03/2026', map: 'https://maps.app.goo.gl/gCFZrxWAxdYPJRWw5' },
    { id: 'maiatech', organization: 'CÔNG TY TNHH CÔNG NGHỆ MAI A', role: 'Backend Developer Intern', period: '09/2025–11/2025', map: 'https://maps.app.goo.gl/Ps8RDSpJFxtjoqW38' },
  ];
  for (const stage of expectedStages) {
    const entry = page.locator('[data-experience-id="' + stage.id + '"]');
    await expect(entry.locator('h2')).toHaveText(stage.organization);
    await expect(entry.locator('h3')).toHaveText(stage.role);
    await expect(entry.locator('time')).toHaveText(stage.period);
    await expect(entry.locator('p').first()).not.toBeEmpty();
    await expect(entry.locator('.timeline-entry__location')).toHaveAttribute('href', stage.map);
    await expect(entry.locator('.timeline-entry__location')).toHaveAttribute('target', '_blank');
  }

  const technologyLabels = async (id: string) =>
    page.locator('[data-experience-id="' + id + '"] [data-experience-technologies] .tag').allTextContents();
  expect(await technologyLabels('maiatech')).toEqual(['Node.js', 'MySQL']);
  expect(await technologyLabels('vnua-study')).toEqual(['Flutter', 'Dart', 'SQLite', 'Supabase Realtime']);
  expect(await technologyLabels('fpt')).toEqual(['Flask', 'Python', 'PostgreSQL', 'Vue.js']);
  expect(await technologyLabels('fpt-fresher')).toEqual(['FastAPI', 'Python', 'Angular', 'PostgreSQL']);

  const fptFresherEntry = page.locator('[data-experience-id="fpt-fresher"]');
  const fptInternEntry = page.locator('[data-experience-id="fpt"]');
  await expect(fptInternEntry.getByRole('link', { name: 'Xem rõ hơn về công việc và vai trò của tôi' })).toHaveAttribute('href', APP + 'experience/fpt/');
  await expect(fptFresherEntry.getByRole('link', { name: 'Xem rõ hơn về công việc và vai trò của tôi' })).toHaveAttribute('href', APP + 'experience/fpt-fresher/');
  const fptLogo = fptFresherEntry.locator('[data-experience-logo]');
  const fptCampus = fptFresherEntry.locator('[data-experience-photo]');
  await expect(fptFresherEntry.locator('.experience-entry__copy > p')).toContainText('Trong giai đoạn Fresher, tôi tập trung thiết kế thuật toán');
  await expect(fptFresherEntry.locator('.experience-company-photo figcaption')).toContainText('campus của FPT Software, công ty thành viên Tập đoàn FPT');
  await expect(fptLogo).toHaveAttribute('alt', 'Logo FPT với biểu trưng chữ FPT màu xanh lam, xanh lá và cam');
  await expect(fptCampus).toHaveAttribute('alt', 'Khuôn viên campus F-Ville 2 của FPT Software tại Hòa Lạc');
  await expect(fptInternEntry.locator('[data-experience-media]')).toHaveCount(0);
  await expect(page.locator('[data-experience-logo]')).toHaveCount(3);
  await expect(page.locator('[data-experience-photo]')).toHaveCount(3);
  for (const image of [fptLogo, fptCampus]) {
    await image.scrollIntoViewIfNeeded();
    await expect.poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  }
  await expect(fptFresherEntry.getByRole('link', { name: 'Mở nguồn biểu trưng công ty' })).toHaveAttribute('href', 'https://fptsoftware.com/-/media/project/fpt-software/fso/uplift/home/logo_fpt_text_black.png?modified=20240111094946');
  await expect(fptFresherEntry.locator('.experience-company-photo figcaption a')).toHaveAttribute('href', 'https://fptsoftware.com/-/media/project/fpt-software/fso/about-us/global-presence/f-ville-2/f-ville-2-1.jpg?extension=webp&modified=20230811072321');

  for (const hiddenName of ['Hùng Cường Education', 'NanoBioAI', 'Study2Work', 'VentureX', 'Learn2Earn', 'LinguaSphere', 'LabVnua']) {
    await expect(page.locator('main').getByText(hiddenName, { exact: false })).toHaveCount(0);
  }

  await expect(page.locator('.timeline-entry__location')).toHaveCount(4);

  const maiaEntry = page.locator('[data-experience-id="maiatech"]');
  const companyLogo = maiaEntry.locator('[data-experience-logo]');
  const companyPhoto = maiaEntry.locator('[data-experience-photo]');
  await expect(maiaEntry.locator('h2')).toHaveText('CÔNG TY TNHH CÔNG NGHỆ MAI A');
  await expect(page.locator('main')).not.toContainText('MaiATech');
  await expect(companyLogo).toHaveAttribute('alt', 'Biểu trưng chữ M xanh dương của CÔNG TY TNHH CÔNG NGHỆ MAI A');
  await expect(companyPhoto).toHaveAttribute('alt', 'Tập thể công ty chụp ảnh cùng nhau tại nơi làm việc');
  for (const image of [companyLogo, companyPhoto]) {
    await image.scrollIntoViewIfNeeded();
    await expect.poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  }
  await expect(maiaEntry.getByRole('link', { name: 'Xem rõ hơn về công việc và vai trò của tôi' })).toHaveAttribute('href', APP + 'experience/maiatech/');

  const vnuaEntry = page.locator('[data-experience-id="vnua-study"]');
  const vnuaLogo = vnuaEntry.locator('[data-experience-logo]');
  const vnuaPhoto = vnuaEntry.locator('[data-experience-photo]');
  await expect(vnuaEntry.locator('.experience-entry__copy > p')).toContainText(/tôi thiết kế kiến trúc dự án EduAI/i);
  await expect(vnuaEntry.locator('.experience-entry__copy > p')).toContainText('nhóm 5 người, tính cả tôi');
  await expect(vnuaLogo).toHaveAttribute('alt', 'Biểu trưng Trung tâm Nghiên cứu xuất sắc và Đổi mới sáng tạo (CREI)');
  await expect(vnuaPhoto).toHaveAttribute('alt', 'Tòa nhà Trung tâm Nghiên cứu xuất sắc và Đổi mới sáng tạo tại Học viện Nông nghiệp Việt Nam');
  for (const image of [vnuaLogo, vnuaPhoto]) {
    await image.scrollIntoViewIfNeeded();
    await expect.poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  }
  await expect(vnuaEntry.getByRole('link', { name: 'Xem rõ hơn về công việc và vai trò của tôi' })).toHaveAttribute('href', APP + 'experience/vnua-study/');

  for (const width of [360, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    const dimensions = await page.locator('html').evaluate((element) => ({
      client: element.clientWidth,
      scroll: element.scrollWidth,
    }));
    expect(dimensions.scroll, width + 'px experience page').toBeLessThanOrEqual(dimensions.client);
  }
});

test('CREI experience detail presents institutional context and the EduAI role without mixing claims', async ({ page }) => {
  await page.goto(APP + 'experience/vnua-study/');
  await expect(page.locator('[data-ambient-player]')).toHaveCount(0);
  await expect(page.locator('main h1')).toHaveText('Flutter Team Lead');
  await expect(page).toHaveTitle(/Trung tâm Nghiên cứu xuất sắc và Đổi mới sáng tạo \(CREI\)/);
  await expect(page.locator('main')).toContainText('11/2025–03/2026');
  await expect(page.locator('.crei-context-panel')).toContainText('SAHEP-VNUA');
  await expect(page.locator('.crei-context-panel')).toContainText('Ngân hàng Thế giới');
  await expect(page.locator('.crei-context-panel')).toContainText(/nghiên cứu.*phát triển công nghệ.*đổi mới sáng tạo/i);
  await expect(page.locator('.experience-detail-prose')).toContainText('Tôi là người thiết kế kiến trúc dự án EduAI');
  await expect(page.locator('.experience-detail-prose')).toContainText('feature-first');
  await expect(page.locator('.experience-detail-prose')).toContainText('widgets, controllers, services');
  await expect(page.locator('.experience-detail-prose')).toContainText('nhóm 5 người, tính cả tôi');
  await expect(page.locator('.experience-detail-prose')).toContainText('phân rã đầu việc và phân công công việc');
  await expect(page.locator('.experience-detail-prose')).toContainText('EduAI');
  await expect(page.locator('.experience-detail-prose')).toContainText('thông báo nền');
  await expect(page.locator('.experience-detail-prose')).not.toContainText(/sứ mệnh|Ngân hàng Thế giới|thành tựu của Trung tâm/i);
  await expect(page.locator('[data-tech-group="vnua-app"]')).toContainText('Flutter');
  await expect(page.locator('[data-tech-group="vnua-app"]')).toContainText('Dart');
  await expect(page.locator('[data-tech-group="vnua-app"]')).toContainText('SQLite');
  await expect(page.locator('[data-tech-group="vnua-app"]')).toContainText('Supabase Realtime');
  await expect(page.locator('.experience-architecture')).toHaveCount(0);
  await expect(page.locator('.experience-contributions')).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText(/Backend Developer|Mai A|Express Route|MySQL/);

  const projectLink = page.getByRole('link', { name: 'Xem dự án EduAI' });
  await expect(projectLink).toHaveAttribute('href', APP + projectPath('labvnua'));
  const contextLink = page.getByRole('link', { name: 'Trang giới thiệu CREI' });
  await expect(contextLink).toHaveAttribute('href', 'https://crei.vnua.edu.vn/?page_id=29');
  await expect(page.getByRole('link', { name: 'Mở nguồn biểu trưng công ty' })).toHaveAttribute('href', 'https://crei.vnua.edu.vn/wp-content/uploads/2025/02/Picture2.png');
  await expect(page.locator('.experience-detail__caption-copy a')).toHaveAttribute('href', 'https://crei.vnua.edu.vn/wp-content/uploads/2026/04/1hcq8vmat7i_8614ho3fse.webp');

  const images = page.locator('.experience-detail__media img');
  await expect(images).toHaveCount(2);
  for (const image of await images.all()) {
    await expect(image).not.toHaveAttribute('alt', '');
    await expect.poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  }

  for (const width of [360, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    const dimensions = await page.locator('html').evaluate((element) => ({ client: element.clientWidth, scroll: element.scrollWidth }));
    expect(dimensions.scroll, width + 'px CREI detail page').toBeLessThanOrEqual(dimensions.client);
  }

  await page.reload();
  await expect(page.locator('main h1')).toHaveText('Flutter Team Lead');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const theme of ['dark', 'light']) {
    await page.evaluate((value) => { document.documentElement.dataset.theme = value; }, theme);
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(results.violations.map((violation) => ({
      id: violation.id,
      targets: violation.nodes.map((node) => node.target),
    })), 'CREI detail / ' + theme).toEqual([]);
  }
});

test('company experience detail presents backend work and layered API architecture', async ({ page }) => {
  await page.goto(APP + 'experience/maiatech/');
  await expect(page.locator('[data-ambient-player]')).toHaveCount(0);

  await expect(page.locator('main h1')).toHaveText('Backend Developer Intern');
  await expect(page).toHaveTitle(/CÔNG TY TNHH CÔNG NGHỆ MAI A/);
  await expect(page.locator('main')).toContainText('CÔNG TY TNHH CÔNG NGHỆ MAI A');
  await expect(page.locator('main')).not.toContainText('MaiATech');
  await expect(page.locator('main')).toContainText('06/11/2015');
  await expect(page.locator('main')).toContainText('30 API');
  const contributions = page.locator('[data-contribution]');
  await expect(contributions).toHaveCount(4);
  expect(await contributions.locator('h3').allTextContents()).toEqual([
    '30 API', 'Thiết kế API', 'Tối ưu logic API', 'Tái sử dụng utilities',
  ]);
  await expect(contributions.nth(0)).toContainText(/xây dựng và hoàn thiện API/i);
  await expect(contributions.nth(1)).toContainText(/thiết kế API theo phạm vi nghiệp vụ/i);
  await expect(contributions.nth(2)).toContainText(/rà soát và tối ưu logic xử lý/i);
  await expect(contributions.nth(3)).toContainText(/utility dùng chung/i);
  await expect(page.locator('main')).toContainText(/rà soát và tối ưu logic xử lý/i);
  await expect(page.locator('main')).toContainText('thương mại điện tử');
  await expect(page.locator('main')).toContainText('Node.js');
  await expect(page.locator('main')).toContainText('TypeScript');
  await expect(page.locator('main')).toContainText('Express');
  await expect(page.locator('main')).toContainText('Prisma ORM');
  await expect(page.locator('main')).toContainText('MySQL');
  const backendTech = page.locator('[data-tech-group="backend-web"]');
  await expect(backendTech).toContainText('Passport.js');
  await expect(backendTech).toContainText('Express Session');
  await expect(backendTech).toContainText('Multer');
  await expect(backendTech).toContainText('Supabase');
  const mobileTech = page.locator('[data-tech-group="mobile-context"]');
  await expect(mobileTech).toContainText('Flutter');
  await expect(mobileTech).toContainText('Dart');
  await expect(mobileTech).toContainText('SQLite');
  await expect(page.locator('main')).not.toContainText(/Learn2Earn|hồ sơ CV|ứng viên|tuyển dụng/i);
  const architectureSteps = page.locator('.experience-architecture__step');
  await expect(architectureSteps).toHaveCount(6);
  expect(await architectureSteps.locator('h3').allTextContents()).toEqual([
    'Express Route', 'Middleware', 'Controller', 'Service', 'Prisma · Data Access', 'MySQL',
  ]);
  await expect(architectureSteps.nth(1)).toContainText(/phiên đăng nhập.*quyền truy cập/i);
  await expect(architectureSteps.nth(2)).toContainText(/dữ liệu HTTP.*response/i);
  await expect(architectureSteps.nth(3)).toContainText(/quy tắc nghiệp vụ/i);
  await expect(architectureSteps.nth(4)).toContainText(/truy vấn.*đọc\/ghi/i);
  await expect(page.locator('[data-architecture-clients]')).toContainText('EJS');
  await expect(page.locator('[data-architecture-clients]')).toContainText('Flutter / Dart');
  await expect(page.locator('[data-architecture-support]')).toHaveCount(4);
  await expect(page.locator('main')).not.toContainText(/do chủ hồ sơ cung cấp|chưa được kiểm tra độc lập|chưa được xác minh/i);
  await expect(page.locator('main a[href*="Learn2Earn"]')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Website chính thức', exact: true })).toBeVisible();

  const companyPhoto = page.locator('.experience-detail__photo img[data-experience-photo]');
  for (const image of await page.locator('.experience-detail__media img').all()) {
    await expect(image).not.toHaveAttribute('alt', '');
    await expect.poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  }
  const [imageBounds, figureBounds, logoBounds] = await Promise.all([
    companyPhoto.boundingBox(),
    page.locator('.experience-detail__photo').boundingBox(),
    page.locator('.experience-detail__logo').boundingBox(),
  ]);
  expect(imageBounds).not.toBeNull();
  expect(figureBounds).not.toBeNull();
  expect(logoBounds).not.toBeNull();
  expect(imageBounds!.width).toBeGreaterThan(logoBounds!.width * 2);
  expect(logoBounds!.x).toBeGreaterThanOrEqual(figureBounds!.x);
  expect(logoBounds!.x + logoBounds!.width).toBeLessThanOrEqual(figureBounds!.x + figureBounds!.width);
  expect(logoBounds!.y).toBeGreaterThanOrEqual(imageBounds!.y + imageBounds!.height);

  for (const width of [360, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    const dimensions = await page.locator('html').evaluate((element) => ({ client: element.clientWidth, scroll: element.scrollWidth }));
    expect(dimensions.scroll, width + 'px detail page').toBeLessThanOrEqual(dimensions.client);
  }

  await page.reload();
  await expect(page.locator('main h1')).toHaveText('Backend Developer Intern');
  await page.emulateMedia({ reducedMotion: 'reduce' });

  for (const theme of ['dark', 'light']) {
    await page.evaluate((value) => { document.documentElement.dataset.theme = value; }, theme);
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(results.violations.map((violation) => ({
      id: violation.id,
      targets: violation.nodes.map((node) => node.target),
    })), 'Mai A detail / ' + theme).toEqual([]);
  }
});

test('FPT Intern detail presents the confirmed stack, contributions, workflow, and frontend/backend architecture', async ({ page }) => {
  await page.goto(APP + 'experience/');
  const internLink = page.locator('[data-experience-id="fpt"]').getByRole('link', { name: 'Xem rõ hơn về công việc và vai trò của tôi' });
  await expect(internLink).toHaveAttribute('href', APP + 'experience/fpt/');
  await internLink.click();
  await expect(page).toHaveURL(new RegExp('/experience/fpt/$'));
  await expect(page.locator('main h1')).toHaveText('Full-stack Developer Intern');
  await expect(page).toHaveTitle(/CÔNG TY TNHH PHẦN MỀM FPT/);
  await expect(page.locator('main')).toContainText('03/2026–07/2026');
  await expect(page.locator('main')).toContainText('Flask');
  await expect(page.locator('main')).toContainText('Python');
  await expect(page.locator('main')).toContainText('PostgreSQL');
  await expect(page.locator('main')).toContainText('Vue.js');
  await expect(page.locator('main')).not.toContainText('FastAPI');

  const contributions = page.locator('[data-fpt-contributions] [data-contribution]');
  await expect(contributions).toHaveCount(4);
  expect(await contributions.locator('h3').allTextContents()).toEqual([
    'Thiết kế Detail Design (DD)', 'Thiết kế UTC', 'Thực hiện UTR', 'Thiết kế và lập trình',
  ]);
  await expect(contributions.nth(0)).toContainText('50 API · 17 màn hình');
  await expect(contributions.nth(1)).toContainText('50 API · 17 màn hình');
  await expect(contributions.nth(2)).toContainText('24 API · 8 màn hình');
  await expect(contributions.nth(3)).toContainText('20 API · 5 màn hình');

  const workflow = page.locator('.experience-detail-prose');
  await expect(workflow).toContainText('đọc BD từ khách hàng');
  await expect(workflow).toContainText('thiết kế DD');
  await expect(workflow).toContainText('coding');
  await expect(workflow).toContainText('thiết kế UTC');
  await expect(workflow).toContainText('chạy UTR');
  await expect(workflow).toContainText('ghi nhận bug');
  await expect(workflow).toContainText('sửa lỗi');

  const backend = page.locator('[data-architecture="backend"]');
  await expect(backend.locator('.experience-architecture__step')).toHaveCount(5);
  expect(await backend.locator('.experience-architecture__step h3').allTextContents()).toEqual([
    'Flask Route / Blueprint', 'Kiểm tra dữ liệu', 'Service', 'Data Access', 'PostgreSQL',
  ]);
  await expect(backend).toContainText('endpoint');
  await expect(backend).toContainText('quy tắc nghiệp vụ');
  await expect(backend).toContainText('truy vấn dữ liệu');

  const frontend = page.locator('[data-architecture="frontend"]');
  await expect(frontend.locator('.experience-architecture__step')).toHaveCount(4);
  expect(await frontend.locator('.experience-architecture__step h3').allTextContents()).toEqual([
    'Vue View / Component', 'Trạng thái giao diện', 'API client', 'Flask API',
  ]);
  await expect(frontend).toContainText('request');

  const images = page.locator('.experience-detail__media img');
  await expect(images).toHaveCount(2);
  await expect(images.nth(0)).toHaveAttribute('alt', 'Khuôn viên campus F-Ville 2 của FPT Software tại Hòa Lạc');
  await expect(images.nth(1)).toHaveAttribute('alt', 'Logo FPT với biểu trưng chữ FPT màu xanh lam, xanh lá và cam');
  for (const image of await images.all()) {
    await expect(image).not.toHaveAttribute('alt', '');
    await expect.poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  }

  await expect(page.locator('main')).not.toContainText(/Study2Work|Learn2Earn|hồ sơ CV|tuyển dụng/i);
  for (const width of [360, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    const dimensions = await page.locator('html').evaluate((element) => ({ client: element.clientWidth, scroll: element.scrollWidth }));
    expect(dimensions.scroll, width + 'px FPT Intern detail').toBeLessThanOrEqual(dimensions.client);
  }

  await page.reload();
  await expect(page.locator('main h1')).toHaveText('Full-stack Developer Intern');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const theme of ['dark', 'light']) {
    await page.evaluate((value) => { document.documentElement.dataset.theme = value; }, theme);
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(results.violations.map((violation) => ({
      id: violation.id,
      targets: violation.nodes.map((node) => node.target),
    })), 'FPT Intern detail / ' + theme).toEqual([]);
  }
});

test('FPT Fresher detail keeps its stack and contributions separate from Intern', async ({ page }) => {
  await page.goto(APP + 'experience/');
  const fresherLink = page.locator('[data-experience-id="fpt-fresher"]').getByRole('link', { name: 'Xem rõ hơn về công việc và vai trò của tôi' });
  await expect(fresherLink).toHaveAttribute('href', APP + 'experience/fpt-fresher/');
  await page.goto(APP + 'experience/fpt-fresher/');
  await expect(page.locator('main h1')).toHaveText('Full-stack Developer Fresher');
  await expect(page).toHaveTitle(/CÔNG TY TNHH PHẦN MỀM FPT/);
  await expect(page.locator('main')).toContainText('07/2026–10/2026');
  for (const technology of ['FastAPI', 'Python', 'Angular', 'PostgreSQL']) {
    await expect(page.locator('main')).toContainText(technology);
  }
  await expect(page.locator('main')).not.toContainText(/Flask|Vue\.js|50 API|24 API|UTR/);

  const contributions = page.locator('[data-fpt-fresher-contributions] [data-contribution]');
  await expect(contributions).toHaveCount(2);
  expect(await contributions.locator('h3').allTextContents()).toEqual([
    'Thiết kế Detail Design (DD)', 'Thiết kế và lập trình',
  ]);
  await expect(contributions.nth(0)).toContainText('10 API · 3 màn hình');
  await expect(contributions.nth(1)).toContainText('30 API · 15 màn hình');
  await expect(page.locator('.experience-detail-prose')).toContainText('thiết kế thuật toán phù hợp với yêu cầu');
  await expect(page.locator('.experience-detail-prose')).toContainText('FastAPI/Python');
  await expect(page.locator('.experience-detail-prose')).toContainText('Angular');
  await expect(page.locator('.experience-detail-prose')).toContainText('PostgreSQL');

  const backend = page.locator('[data-architecture="backend"]');
  await expect(backend).toContainText('FastAPI Router');
  expect(await backend.locator('.experience-architecture__step h3').allTextContents()).toEqual([
    'FastAPI Router', 'Kiểm tra dữ liệu', 'Service', 'Data Access', 'PostgreSQL',
  ]);
  await expect(backend).toContainText('endpoint');
  await expect(backend).toContainText('logic nghiệp vụ');
  await expect(backend).toContainText('truy vấn dữ liệu');

  const frontend = page.locator('[data-architecture="frontend"]');
  expect(await frontend.locator('.experience-architecture__step h3').allTextContents()).toEqual([
    'Angular Page / Component', 'Trạng thái và logic giao diện', 'API Service', 'FastAPI',
  ]);
  await expect(frontend).toContainText('request HTTP');

  const images = page.locator('.experience-detail__media img');
  await expect(images).toHaveCount(2);
  await expect(images.nth(0)).toHaveAttribute('alt', 'Khuôn viên campus F-Ville 2 của FPT Software tại Hòa Lạc');
  await expect(images.nth(1)).toHaveAttribute('alt', 'Logo FPT với biểu trưng chữ FPT màu xanh lam, xanh lá và cam');
  for (const image of await images.all()) {
    await expect.poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  }

  for (const width of [360, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    const dimensions = await page.locator('html').evaluate((element) => ({ client: element.clientWidth, scroll: element.scrollWidth }));
    expect(dimensions.scroll, width + 'px FPT Fresher detail').toBeLessThanOrEqual(dimensions.client);
  }

  await page.reload();
  await expect(page.locator('main h1')).toHaveText('Full-stack Developer Fresher');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const theme of ['dark', 'light']) {
    await page.evaluate((value) => { document.documentElement.dataset.theme = value; }, theme);
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(results.violations.map((violation) => ({
      id: violation.id,
      targets: violation.nodes.map((node) => node.target),
    })), 'FPT Fresher detail / ' + theme).toEqual([]);
  }
});

test('music and demo credentials are not shipped in the public artifact', async ({ page }) => {
  await page.goto(APP);
  await expect(page.locator('audio, [data-ambient-player], [data-countdown]')).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText(/hr-demo-s2w|0b75be9fb2e21fe5c156d1e43c91b964d0c0/);
  const response = await page.request.get(APP + 'mp3/background-music-part-1.mp3');
  expect(response.status()).toBe(404);
});

test('homepage presents three selected projects in the editorial media layout', async ({ page }) => {
  await page.goto(APP);
  await expect(page.locator('main h1')).toContainText(/Đào Văn\s*Hùng/);
  await expect(page.getByRole('heading', { name: 'Sản phẩm tôi đã tham gia xây dựng' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Từ bài toán đến phần mềm có thể sử dụng' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Bạn đang tìm người cùng giải quyết một bài toán phần mềm?' })).toBeVisible();
  const homeCards = page.locator('.home-page [data-project-card]');
  await expect(homeCards).toHaveCount(3);
  await expect(homeCards.filter({ hasText: 'ai_local · Quản lý suy luận trên thiết bị' })).toHaveCount(0);

  const mediaFrames = page.locator('.home-page .project-card__cover, .home-page .project-card__brand');
  await expect(mediaFrames).toHaveCount(2);
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const frameSizes = await mediaFrames.evaluateAll((elements) => elements.map((element) => {
      const rect = element.getBoundingClientRect();
      return { width: rect.width, height: rect.height };
    }));
    expect(frameSizes.every((size) => size.width > 0 && size.height > 0)).toBe(true);
    if (width === 390) expect(Math.abs(frameSizes[0].height - frameSizes[1].height)).toBeLessThanOrEqual(32);
    else expect(frameSizes[0].height).toBeGreaterThan(frameSizes[1].height);
  }

  const cardBounds = await homeCards.evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect()));
  expect(cardBounds.every((rect) => rect.width > 0 && rect.height > 0)).toBe(true);
});

test('project cards share sizing and media between home and project catalog', async ({ page }) => {
  const readCardMetrics = (card: Locator) => card.evaluate((element) => {
    const media = element.querySelector<HTMLElement>('.project-card__cover, .project-card__brand');
    const actions = element.querySelector<HTMLElement>('.project-card__bottom');
    const cardBounds = element.getBoundingClientRect();
    const actionBounds = actions?.getBoundingClientRect();
    const style = getComputedStyle(element);
    return {
      padding: style.padding,
      borderRadius: style.borderRadius,
      minHeight: style.minHeight,
      cardHeight: cardBounds.height,
      mediaHeight: media?.getBoundingClientRect().height ?? null,
      mediaBorderRadius: media ? getComputedStyle(media).borderRadius : null,
      actionBottomGap: actionBounds ? Math.round(cardBounds.bottom - actionBounds.bottom) : null,
    };
  });

  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto(APP);
    const homeCard = page.locator('.home-page [data-project-card]').filter({ hasText: 'NanoBioAI · Ứng dụng và dịch vụ AI' });
    const homeMetrics = await readCardMetrics(homeCard);

    await page.goto(APP + 'projects/');
    const catalogCard = page.locator('[data-project-card]').filter({ hasText: 'NanoBioAI · Ứng dụng và dịch vụ AI' });
    await expect(page.getByRole('link', { name: /ai_local · Quản lý suy luận trên thiết bị/ })).toBeVisible();
    const catalogMetrics = await readCardMetrics(catalogCard);
    expect({
      padding: catalogMetrics.padding,
      borderRadius: catalogMetrics.borderRadius,
      minHeight: catalogMetrics.minHeight,
      mediaBorderRadius: catalogMetrics.mediaBorderRadius,
    }).toEqual({
      padding: homeMetrics.padding,
      borderRadius: homeMetrics.borderRadius,
      minHeight: homeMetrics.minHeight,
      mediaBorderRadius: homeMetrics.mediaBorderRadius,
    });
    expect(catalogMetrics.cardHeight).toBeGreaterThan(0);
    expect(catalogMetrics.mediaHeight).toBeGreaterThan(0);
    const catalogMediaFrames = page.locator('.project-card__cover, .project-card__brand');
    await expect(catalogMediaFrames).toHaveCount(2);
    const frameHeights = await catalogMediaFrames.evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect().height));
    expect(Math.abs(frameHeights[0] - frameHeights[1])).toBeLessThanOrEqual(1);
  }
});

test('project filters enhance the static list and retain an all-items state', async ({ page, browser }) => {
  await page.goto(APP + 'projects/');
  const cards = page.locator('[data-project-card]');
  await expect(cards).toHaveCount(6);
  await expect(page.getByRole('link', { name: /ai_local · Quản lý suy luận trên thiết bị/ })).toBeVisible();
  await expect(cards.locator('[data-status]')).toHaveCount(0);
  const mobileAi = page.getByRole('button', { name: 'AI và hệ thống nhúng' });
  await mobileAi.click();
  await expect(cards.filter({ visible: true })).toHaveCount(2);
  await expect(page.getByText('Đang hiển thị 2 dự án.')).toBeAttached();
  await page.getByRole('button', { name: 'Tất cả' }).click();
  await expect(cards.filter({ visible: true })).toHaveCount(6);

  const noScript = await browser.newPage({ javaScriptEnabled: false });
  await noScript.goto(APP + 'projects/');
  await expect(noScript.locator('[data-filter-bar]')).toBeHidden();
  await expect(noScript.locator('[data-ambient-player]')).toHaveCount(0);
  await expect(noScript.locator('[data-project-card]')).toHaveCount(6);
  await expect(noScript.locator('[data-project-card] [data-status]')).toHaveCount(0);
  await noScript.close();
});

test('Study2Work project and case separate product vision from source status', async ({ page }) => {
  await page.goto(APP + 'projects/');
  const studyCard = page.locator('[data-project-card]').filter({ hasText: 'Study2Work · Kiến trúc sản phẩm đa thành phần' });
  const cardLogo = studyCard.getByRole('img', { name: 'Biểu trưng S2W của Study2Work' });
  await expect(cardLogo).toHaveAttribute('src', APP + 'projects/study2work/study2work-mark.svg');
  await expect.poll(() => cardLogo.evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBe(256);

  await page.goto(APP + projectPath('study2work'));
  await expect(page.getByRole('heading', { name: 'Study2Work · Kiến trúc sản phẩm đa thành phần' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Biểu trưng S2W của Study2Work' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Study2Work — Từ học tập đến việc làm' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Vai trò và đóng góp cá nhân' })).toBeVisible();
  await expect(page.locator('.s2w-contributions')).toContainText('Full-stack Development');
  await expect(page.getByText(/user-attested|do người sở hữu xác nhận|theo xác nhận cá nhân/i)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Kiến trúc monorepo đa phân hệ' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Đã thử luồng học viên' })).toBeVisible();
  await expect(page.locator('body')).not.toContainText(/hr-demo-s2w|0b75be9fb2e21fe5c156d1e43c91b964d0c0/);
  await expect(page.getByText(/Tài khoản kiểm thử được cung cấp riêng/i)).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Mở mã nguồn Study2Work/ })).toHaveAttribute(
    'href',
    'https://github.com/daovanhung-dev/Study2Work',
  );
  await expect(page.getByText(/CV\/JD matching/i).first()).toBeVisible();
  await expect(page.getByText(/Study API #99–103 mới có DD/i).first()).toBeVisible();

  await page.goto(APP + casePath('study-contracts'));
  await expect(page.getByRole('heading', { name: /Study2Work/, level: 1 })).toBeVisible();
  await expect(page.getByText(/Tôi trực tiếp coding codebase và các API #1–8, #48–103/i)).toBeVisible();
  await expect(page.getByText(/user-attested|do người sở hữu xác nhận|theo xác nhận cá nhân/i)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Quyết định' })).toBeVisible();
});

test('case navigation, reduced motion, and private project boundaries render correctly', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(APP + casePath('nano-local-cloud'));
  await expect(page.getByRole('navigation', { name: 'Trong case study' }).getByRole('link', { name: 'Quyết định' })).toBeVisible();
  await expect(page.getByText(/MISSING_SOURCE|tự xác nhận|tự thuật|unverified|chưa được cung cấp|mức attribution/i)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Phạm vi', level: 2 })).toBeVisible();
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
    'ubuntu-server/', casePath('nano-local-cloud'), casePath('study-contracts'), 'contact/',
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
