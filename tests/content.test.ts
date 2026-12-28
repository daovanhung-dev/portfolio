import { describe, expect, it } from 'vitest';
import { readPortfolioData, validatePortfolioData } from '../scripts/content-data.mjs';
import { addCmsRouteAlias, createCmsRouteAliases, normalizeCmsRelationships } from '../scripts/cms-route-aliases.mjs';
import { safeCmsMarkdown } from '../scripts/cms-markdown.mjs';
import { siteAsset, sitePath } from '../src/utils/paths';

describe('portfolio content model', () => {
  it('has unique routes and valid evidence relationships across every collection', async () => {
    const portfolio = await readPortfolioData();
    expect(validatePortfolioData(portfolio)).toEqual([]);
  });

  it('keeps the migrated recruiter route set content-backed', async () => {
    const { collections } = await readPortfolioData();
    expect(collections.projects.length).toBeGreaterThan(0);
    expect(collections.cases.length).toBeGreaterThan(0);
    expect(collections.experiences.length).toBeGreaterThan(0);
    expect(collections.labs.length).toBeGreaterThan(0);
    expect(collections.profile).toHaveLength(1);
    expect(collections.education).toHaveLength(1);
    expect(collections.contact).toHaveLength(1);
  });

  it('loads the sanitized server diagnostics report as a lab route', async () => {
    const { collections } = await readPortfolioData();
    const labSlugs = collections.labs.map((lab: { slug: string }) => lab.slug);
    expect(labSlugs).toContain('server-connectivity-diagnostics');
    for (const oldSlug of [
      'linux-ssh',
      'networking-fundamentals',
      'web-security-fundamentals',
      'xiaozhi-esp32-source-study',
    ]) {
      expect(labSlugs).not.toContain(oldSlug);
    }
    const lab = collections.labs.find((entry: { slug: string }) => entry.slug === 'server-connectivity-diagnostics') as
      { data: { evidenceIds: string[] } } | undefined;
    expect(lab?.data.evidenceIds).toContain('ev-lab-server-diagnostics');
  });

  it('keeps the Study2Work public reference separate from private test access', async () => {
    const portfolio = await readPortfolioData();
    const project = portfolio.collections.projects.find((item: { data: { id: string } }) => item.data.id === 'study2work');
    expect(project?.data.brandLogo?.file).toBe('projects/study2work/study2work-mark.svg');
    expect(project?.data.demoAccess).toBeUndefined();
    expect(project?.data.evidenceIds).toContain('ev-study-demo-runtime');
    expect(portfolio.evidence.find((item: { id: string }) => item.id === 'ev-study-demo-runtime')?.kind).toBe('verified-runtime');
  });

  it('maps legacy CMS relationship slugs to the currently published routes', () => {
    const entries = [
      { contentType: 'projects', slug: 'ai-local', payload: { slug: 'ai-local-inference' } },
      { contentType: 'experiences', slug: 'study-work', payload: { projectSlugs: ['study2work-contracts'] } },
      { contentType: 'projects', slug: 'study2work', payload: { slug: 'study2work-contracts' } },
      { contentType: 'cases', slug: 'ai-local', payload: { slug: 'ai-local-inference', projectSlugs: ['ai-local-inference'] } },
      { contentType: 'profile', slug: 'profile', payload: { aboutProjectSlugs: ['ai-local-inference'] } },
    ];
    const aliases = createCmsRouteAliases(entries);

    expect(normalizeCmsRelationships(entries[3], aliases).payload.projectSlugs).toEqual(['ai-local']);
    expect(normalizeCmsRelationships({
      contentType: 'projects', slug: 'consumer', payload: { caseSlugs: ['ai-local-inference'] },
    }, aliases).payload.caseSlugs).toEqual(['ai-local']);
    expect(normalizeCmsRelationships(entries[1], aliases).payload.projectSlugs).toEqual(['study2work']);
    expect(normalizeCmsRelationships(entries[4], aliases).payload.aboutProjectSlugs).toEqual(['ai-local']);
  });

  it('stops CMS export when a legacy route alias points at two current routes', () => {
    expect(() => createCmsRouteAliases([
      { contentType: 'projects', slug: 'current-one', payload: { slug: 'legacy-route' } },
      { contentType: 'projects', slug: 'current-two', payload: { slug: 'legacy-route' } },
    ])).toThrow('CMS route alias is ambiguous: projects/legacy-route.');
  });

  it('normalizes a historical project route through its repository identity', () => {
    const aliases = createCmsRouteAliases([
      { contentType: 'projects', slug: 'xiaozhi-board-support', payload: { repositoryIds: ['xiaozhi-fork'] } },
    ]);
    addCmsRouteAlias(aliases, 'projects', 'xiaozhi-esp32-fork', 'xiaozhi-board-support');

    expect(normalizeCmsRelationships({
      contentType: 'profile', slug: 'profile', payload: { aboutProjectSlugs: ['xiaozhi-esp32-fork'] },
    }, aliases).payload.aboutProjectSlugs).toEqual(['xiaozhi-board-support']);
  });

  it('preserves accessible CMS HTML layouts while stripping unsafe attributes', () => {
    const markdown = safeCmsMarkdown(
      '&lt;table class="portfolio-table" onclick="run()"&gt;' +
      '&lt;caption class="visually-hidden"&gt;Architecture&lt;/caption&gt;' +
      '&lt;tbody&gt;&lt;tr&gt;&lt;th scope="row"&gt;Mobile&lt;/th&gt;&lt;td&gt;Flutter&lt;/td&gt;&lt;/tr&gt;&lt;/tbody&gt;' +
      '&lt;/table&gt; [unsafe](javascript:alert(1)) {expression}',
    );

    expect(markdown).toContain('<table class="portfolio-table">');
    expect(markdown).toContain('<caption class="visually-hidden">Architecture</caption>');
    expect(markdown).toContain('<th scope="row">Mobile</th>');
    expect(markdown).not.toContain('onclick');
    expect(markdown).not.toContain('javascript:');
    expect(markdown).toContain('&#123;expression&#125;');
  });

  it('keeps fenced and inline technical examples executable', () => {
    const markdown = safeCmsMarkdown(
      'Keep prose safe: <script>alert(1)</script>.\n\n' +
      '~~~bash\nsudo tee file.conf <<\'CFG\'\nserver {\n  return {"ok": true};\n}\nCFG\n~~~\n\n' +
      'Inline examples: `x < 3` and ``return {"ok": true}``. [unsafe](javascript:alert(1))',
    );

    expect(markdown).toContain('sudo tee file.conf <<\'CFG\'');
    expect(markdown).toContain('server {');
    expect(markdown).toContain('return {"ok": true};');
    expect(markdown).toContain('`x < 3`');
    expect(markdown).toContain('``return {"ok": true}``');
    expect(markdown).toContain('&lt;script>alert(1)&lt;/script>');
    expect(markdown).not.toContain('javascript:');
  });
});

describe('GitHub Pages paths', () => {
  it('normalizes routes and assets under Astro base', () => {
    const base = import.meta.env.BASE_URL.replace(/\/$/, '');
    expect(sitePath('/')).toBe(base + '/');
    expect(sitePath('/projects/nanobio-local-cloud')).toBe(base + '/projects/nanobio-local-cloud/');
    expect(siteAsset('/favicon.svg')).toBe(base + '/favicon.svg');
  });
});
