import { access, readFile, readdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { constants } from 'node:fs';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { firefox } from 'playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const output = join(root, 'docs', 'PORTFOLIO_WEB_CONTENT.md');
const origin = 'https://daovanhung-dev.github.io';
const siteBase = '/portfolio';
const requestedPort = Number(process.env.PORTFOLIO_CONTENT_EXPORT_PORT || 4329);
const mimeTypes = new Map([
  ['.html', 'text/html; charset=utf-8'], ['.css', 'text/css; charset=utf-8'], ['.js', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'], ['.svg', 'image/svg+xml'], ['.png', 'image/png'], ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'], ['.webp', 'image/webp'], ['.woff2', 'font/woff2'], ['.ico', 'image/x-icon'], ['.txt', 'text/plain; charset=utf-8'],
]);

const server = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url || '/', 'http://127.0.0.1').pathname);
    if (pathname !== siteBase && !pathname.startsWith(siteBase + '/')) {
      response.writeHead(404).end();
      return;
    }
    const relativePath = pathname.slice(siteBase.length).replace(/^\/+/, '');
    const requestedFile = resolve(dist, relativePath || 'index.html');
    if (requestedFile !== dist && !requestedFile.startsWith(dist + sep)) {
      response.writeHead(403).end();
      return;
    }
    let file = requestedFile;
    if (relativePath && pathname.endsWith('/')) file = join(requestedFile, 'index.html');
    const content = await readFile(file);
    response.writeHead(200, { 'content-type': mimeTypes.get(extname(file)) || 'application/octet-stream' });
    response.end(content);
  } catch {
    response.writeHead(404).end();
  }
});

async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? walk(path) : [path];
  }));
  return nested.flat();
}

function routeFor(file) {
  const path = relative(dist, file).split(sep).join('/');
  if (path === 'index.html') return '/';
  if (path === '404.html') return '/404.html';
  if (path.endsWith('/index.html')) return '/' + path.slice(0, -'/index.html'.length) + '/';
  return '/' + path;
}

function textFence(value) {
  const longestBacktickRun = Math.max(0, ...[...value.matchAll(/`+/g)].map((match) => match[0].length));
  const fence = '`'.repeat(Math.max(3, longestBacktickRun + 1));
  return `${fence}text\n${value}\n${fence}`;
}

function renderLinks(links) {
  if (!links.length) return '_Không có liên kết hiển thị._';
  return links.map((link) => `- ${link.label ? `[${link.label}]` : 'Link'}: <${link.href}>`).join('\n');
}

function renderControls(controls) {
  if (!controls.length) return '_Không có điều khiển hiển thị._';
  return controls.map((control) => {
    const details = [control.type, control.label, control.placeholder && `placeholder: ${control.placeholder}`, control.options.length && `options: ${control.options.join(' · ')}`]
      .filter(Boolean).join(' — ');
    return '- ' + details;
  }).join('\n');
}

function renderImages(images) {
  if (!images.length) return '_Không có ảnh hiển thị trong nội dung trang._';
  return images.map((image) => `- ${image.alt || 'Decorative image'}: <${image.src}>`).join('\n');
}

let browser;
try {
  await new Promise((resolvePromise, reject) => {
    server.once('error', reject);
    server.listen(requestedPort, '127.0.0.1', () => {
      server.off('error', reject);
      resolvePromise();
    });
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not determine local content export server address.');
  const localBase = `http://127.0.0.1:${address.port}${siteBase}/`;
  const previewResponse = await fetch(localBase);
  if (!previewResponse.ok) throw new Error(`Local build returned HTTP ${previewResponse.status} at ${localBase}.`);

  const htmlFiles = (await walk(dist)).filter((file) => file.endsWith('.html')).sort();
  if (!htmlFiles.length) throw new Error('No built HTML pages found. Run npm run build first.');

  const firefoxPath = process.env.PORTFOLIO_FIREFOX_EXECUTABLE_PATH || await findInstalledFirefox();
  browser = await firefox.launch({ headless: true, ...(firefoxPath ? { executablePath: firefoxPath } : {}) });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme: 'light' });
  const page = await context.newPage();
  await page.route('**/*', async (route) => {
    if (route.request().resourceType() !== 'document') return route.continue();
    const response = await route.fetch();
    const html = await response.text();
    const stableHtml = html.replace(/(<meta\s+http-equiv="refresh"\s+content="0;\s*url=[^"]+"\s*\/?\s*>)/gi, (tag) =>
      tag.replace(/content="[^"]+"/i, 'content="3600"'));
    return route.fulfill({ response, body: stableHtml });
  });

  const pages = [];
  const headerVariants = new Map();
  const footerVariants = new Map();
  const skipLinks = new Map();
  for (const file of htmlFiles) {
    const routePath = routeFor(file);
    const pageUrl = origin + siteBase + routePath;
    const localUrl = localBase + routePath.replace(/^\//, '');
    const response = await page.goto(localUrl, { waitUntil: 'domcontentloaded', timeout: 20_000 });
    if (!response || (response.status() >= 400 && routePath !== '/404.html')) {
      throw new Error(`Route ${routePath} returned HTTP ${response?.status() ?? 'unknown'}.`);
    }

    const extracted = await page.evaluate((publicUrl) => {
      const visible = (element) => {
        const style = globalThis.getComputedStyle(element);
        return style.display !== 'none' && style.visibility !== 'hidden' && element.getClientRects().length > 0;
      };
      const normalized = (value) => (value || '').replace(/\s+/g, ' ').trim();
      const visibleLinks = (scope) => [...scope.querySelectorAll('a')]
        .filter(visible)
        .map((anchor) => ({
          label: normalized(anchor.innerText) || anchor.getAttribute('aria-label') || '',
          href: new URL(anchor.getAttribute('href') || '', publicUrl).href,
        }));
      const visibleControls = (scope) => [...scope.querySelectorAll('button, input, textarea, select')]
        .filter(visible)
        .map((control) => {
          const labels = control.labels ? [...control.labels].map((label) => normalized(label.innerText)).filter(Boolean) : [];
          const type = control.tagName.toLowerCase() === 'button'
            ? 'button'
            : control.tagName.toLowerCase() === 'select'
              ? 'select'
              : control.getAttribute('type') || control.tagName.toLowerCase();
          return {
            type,
            label: labels.join(' / ') || control.getAttribute('aria-label') || normalized(control.innerText) || control.getAttribute('name') || '',
            placeholder: control.getAttribute('placeholder') || '',
            options: control.tagName.toLowerCase() === 'select'
              ? [...control.options].map((option) => normalized(option.innerText)).filter(Boolean)
              : [],
          };
        });
      const visibleImages = (scope) => [...scope.querySelectorAll('img')]
        .filter(visible)
        .map((image) => ({
          alt: image.getAttribute('alt') || '',
          src: new URL(image.getAttribute('src') || '', publicUrl).href,
        }));
      const main = document.querySelector('main');
      if (!main) return { error: 'Missing main landmark.' };
      main.querySelectorAll('details').forEach((details) => { details.open = true; });
      const shell = (selector) => {
        const element = document.querySelector(selector);
        if (!element) return null;
        return {
          text: element.innerText.trim(),
          links: visibleLinks(element),
          controls: visibleControls(element),
          images: visibleImages(element),
        };
      };
      const theme = document.querySelector('.theme-toggle');
      return {
        title: document.title,
        language: document.documentElement.lang || 'unknown',
        mainText: main.innerText.replace(/\r/g, '').trim(),
        links: visibleLinks(main),
        controls: visibleControls(main),
        images: visibleImages(main),
        header: shell('header'),
        footer: shell('footer'),
        skipLink: document.querySelector('.skip-link') ? {
          label: normalized(document.querySelector('.skip-link').innerText),
          href: new URL(document.querySelector('.skip-link').getAttribute('href') || '', publicUrl).href,
        } : null,
        themeStates: theme ? [theme.innerText.trim(), theme.dataset.themeLabelLight, theme.dataset.themeLabelDark].filter(Boolean) : [],
      };
    }, pageUrl);
    if (extracted.error) throw new Error(`Route ${routePath}: ${extracted.error}`);
    const headerKey = extracted.language + '\n' + (extracted.header?.text || '');
    const footerKey = extracted.language + '\n' + (extracted.footer?.text || '');
    if (extracted.header && !headerVariants.has(headerKey)) headerVariants.set(headerKey, { language: extracted.language, view: 'desktop', ...extracted.header, themeStates: extracted.themeStates });
    if (extracted.footer && !footerVariants.has(footerKey)) footerVariants.set(footerKey, { language: extracted.language, ...extracted.footer });
    if (extracted.skipLink) skipLinks.set(extracted.language, extracted.skipLink);
    pages.push({ routePath, pageUrl, ...extracted });
  }

  for (const routePath of ['/', '/en/']) {
    await page.setViewportSize({ width: 390, height: 844 });
    const publicUrl = origin + siteBase + routePath;
    await page.goto(localBase + routePath.replace(/^\//, ''), { waitUntil: 'domcontentloaded', timeout: 20_000 });
    for (const view of ['mobile, menu closed', 'mobile, menu open']) {
      if (view.endsWith('open')) {
        const toggle = page.locator('[data-menu-toggle]');
        if (await toggle.isVisible()) await toggle.click();
      }
      const header = await page.evaluate((pageUrl) => {
        const element = document.querySelector('header');
        if (!element) return null;
        const visible = (target) => {
          const style = globalThis.getComputedStyle(target);
          return style.display !== 'none' && style.visibility !== 'hidden' && target.getClientRects().length > 0;
        };
        const normalized = (value) => (value || '').replace(/\s+/g, ' ').trim();
        const links = [...element.querySelectorAll('a')].filter(visible).map((anchor) => ({
          label: normalized(anchor.innerText) || anchor.getAttribute('aria-label') || '',
          href: new URL(anchor.getAttribute('href') || '', pageUrl).href,
        }));
        const controls = [...element.querySelectorAll('button')].filter(visible).map((button) => ({
          type: 'button', label: button.getAttribute('aria-label') || normalized(button.innerText), placeholder: '', options: [],
        }));
        const images = [...element.querySelectorAll('img')].filter(visible).map((image) => ({
          alt: image.getAttribute('alt') || '', src: new URL(image.getAttribute('src') || '', pageUrl).href,
        }));
        const theme = element.querySelector('.theme-toggle');
        return {
          language: document.documentElement.lang || 'unknown',
          text: element.innerText.trim(), links, controls, images,
          themeStates: theme ? [theme.innerText.trim(), theme.dataset.themeLabelLight, theme.dataset.themeLabelDark].filter(Boolean) : [],
        };
      }, publicUrl);
      if (header) {
        const headerKey = header.language + '\n' + header.text;
        if (!headerVariants.has(headerKey)) headerVariants.set(headerKey, { ...header, view });
      }
    }
  }

  const lines = [
    '# Portfolio Đào Văn Hùng — toàn bộ nội dung hiển thị trên website',
    '',
    `> Bản chụp nội dung được trích từ ${pages.length} trang HTML đã render trong thư mục build. Bao gồm tiếng Việt, tiếng Anh, giao diện trang quản trị, các trang chuyển hướng, nhãn điều khiển, đích liên kết và mô tả ảnh hiển thị.`,
    '> Phần nội dung trang được giữ nguyên trong khối văn bản để không làm mất dấu câu, lệnh kỹ thuật hoặc ký tự đặc biệt. Các disclosure được mở khi trích xuất; menu mobile được ghi nhận ở cả trạng thái đóng và mở.',
    '',
    '## Mục lục trang',
    '',
    '| Ngôn ngữ | Route | Tiêu đề trang |',
    '|---|---|---|',
  ];
  for (const item of pages) {
    const language = item.language === 'en' ? 'EN' : item.language.toUpperCase();
    lines.push(`| ${language} | <${item.pageUrl}> | ${item.title.replaceAll('|', '\\|')} |`);
  }

  lines.push('', '## Giao diện dùng chung', '');
  for (const header of headerVariants.values()) {
    lines.push(`### Header và điều hướng — ${header.language.toUpperCase()} (${header.view})`, '', textFence(header.text), '', '**Liên kết**', '', renderLinks(header.links), '', '**Điều khiển và nhãn giao diện**', '', renderControls(header.controls));
    if (header.themeStates?.length) lines.push('', '**Nhãn các trạng thái giao diện sáng/tối**', '', [...new Set(header.themeStates)].map((label) => '- ' + label).join('\n'));
    if (header.images.length) lines.push('', '**Ảnh hiển thị**', '', renderImages(header.images));
    lines.push('');
  }
  for (const footer of footerVariants.values()) {
    lines.push(`### Footer — ${footer.language.toUpperCase()}`, '', textFence(footer.text), '', '**Liên kết**', '', renderLinks(footer.links), '');
  }
  for (const [language, skipLink] of skipLinks) {
    lines.push(`### Liên kết bỏ qua đến nội dung — ${language.toUpperCase()}`, '', `- [${skipLink.label}](<${skipLink.href}>)`, '');
  }

  lines.push('## Nội dung theo từng trang', '');
  for (const item of pages) {
    const language = item.language === 'en' ? 'EN' : item.language.toUpperCase();
    lines.push(`### ${language} — ${item.routePath}`, '', `**Tiêu đề trang:** ${item.title}`, '', '**Văn bản hiển thị**', '', textFence(item.mainText || '(Không có văn bản trong landmark main.)'), '', '**Liên kết trong nội dung**', '', renderLinks(item.links), '', '**Điều khiển, nhãn và placeholder**', '', renderControls(item.controls), '', '**Ảnh trong nội dung**', '', renderImages(item.images), '');
  }

  const markdown = lines.join('\n').replace(/\n{3,}/g, '\n\n').replace(/\n+$/, '');
  await writeFile(output, markdown + '\n', 'utf8');
  console.log(`Exported visible content for ${pages.length} routes to ${relative(root, output)}.`);
} finally {
  await browser?.close();
  if (server.listening) await new Promise((resolvePromise) => server.close(resolvePromise));
}

async function findInstalledFirefox() {
  const cache = join(homedir(), '.cache', 'ms-playwright');
  const versions = await readdir(cache).catch(() => []);
  for (const version of versions.filter((name) => name.startsWith('firefox-')).sort().reverse()) {
    const executable = join(cache, version, 'firefox', 'firefox');
    try {
      await access(executable, constants.X_OK);
      return executable;
    } catch { /* Check the next installed Firefox build. */ }
  }
  return undefined;
}
