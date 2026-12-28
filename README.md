# Đào Văn Hùng — Engineering Portfolio

Portfolio kỹ thuật phục vụ recruiter và engineering reviewers. GitHub Pages phân phối shell Astro tại `/portfolio/`; nội dung xuất bản được tải trực tiếp từ Neon CMS để cập nhật mà không cần build hoặc deploy lại Pages. Mỗi nội dung phân biệt source, trạng thái triển khai, attribution và giới hạn.

## Architecture

- Astro 7 builds the static shell and route fallbacks from TypeScript layouts, components and MDX Content Collections.
- Zod schemas in src/content.config.ts validate project, case, experience, lab, capability, profile, education and contact records.
- Published content is fetched from the Neon Function by `src/scripts/public-portfolio.ts`; edits in the admin CMS do not trigger a GitHub Pages build.
- MDX and JSON records remain the reviewed, public-safe source used to bootstrap or reconcile CMS content. Shared evidence and repository inventories live in src/data/evidence.json and src/data/repositories.json.
- The CMS is available at `/portfolio/admin/`. Email/password sign-in is restricted to provisioned admins; public signup is disabled. Database authorization is enforced by server-side role checks, Postgres grants and RLS.
- Astro generates the static route shell and sitemap at build time. New CMS detail pages use query routes such as `/portfolio/articles/?slug=...`; their body and metadata update in the browser after the CMS request. Search and social crawlers that do not run JavaScript will not receive per-entry server-rendered HTML or fresh per-entry metadata.
- The public deployment base is `/portfolio/`; use the configured path and asset helpers for links and media.

Directory map:

- src/content/ — reviewed MDX records used for content validation and CMS bootstrap
- src/components/ — layouts, navigation, cards, evidence and status
- src/data/ — shared public-safe evidence and repository JSON
- src/pages/ — static routes, dynamic project/case pages, 404
- src/styles/ — global tokens and responsive styles
- src/utils/ — base-aware paths and evidence display rules
- scripts/ — content integrity and public URL validators
- tests/ — Vitest data and path checks
- e2e/ — Playwright direct-route, accessibility and responsive checks
- docs/audit/ — source audit baseline and reports
- docs/redesign/ — migration map, provenance and review evidence

## Local development

Requires Node.js 22.23.4 or newer and npm. The `.nvmrc` file pins Node 22.23.4 for `nvm` users:

    nvm install
    nvm use
    npm ci
    npm run dev

Open http://localhost:4321/portfolio/. Build and preview:

    npm run build
    npm run preview

## Content and evidence

- Each public claim uses an evidence record or is labeled as owner-attested, design, learning, unverified, or MISSING_SOURCE.
- Source presence, runtime verification, URL availability, feature completeness, and deployment remain separate states.
- Repository evidence pins the observed branch, commit SHA, source path where safe, and observation date.
- The empty My_Courses repository remains inventory-only. Restricted private-project source has no public URL, path, branch, SHA, or media link.
- Historical implementations remain separate. The NanoBio pre-window history gap, missing master-profile PDF and unavailable original chat history are documented.
- Undated GPA/credits and self-assessed IELTS are omitted. No made-up performance, user, outcome, testimonial, or skill percentage appears.

## Neon CMS operations

- `db/migrations/` contains the ordered database migrations. `npm run db:portfolio:migrate` applies pending migrations using local `.env.local` credentials.
- `npm run cms:seed:preview` previews source bootstrap changes. `npm run cms:seed` creates missing CMS records while preserving existing editor content. `npm run db:portfolio:bootstrap-admin` provisions the configured admin role for an existing Auth user.
- Keep `.env.local`, `.neon`, database URLs, scoped storage credentials and Auth secrets local. Never put them in Git or client-side bundles.
- The admin workspace supports localized content, relationships, revisions, Markdown and spreadsheet import/export, and media-library operations. Hiding a media item removes it from the library while preserving its stored object and any published URL that still references it.
- The public site only returns published, non-deleted content. Do not use CMS publication as evidence that a feature is runtime-tested or production-operated.

## Quality gates

    npm run lint
    npm run typecheck
    npm run check:astro
    npm test
    npm run validate:project-data
    npm run validate:site-copy
    npm run validate:links
    npm run build
    npm run test:e2e
    npm run validate

The full validation runs lint, TypeScript, Astro/Zod checks, unit tests, relationship and URL validation, build, and Playwright against the built preview. Set CHECK_EXTERNAL_LINKS=1 to probe public external URLs; network failures are warnings, while malformed URLs and broken internal references fail.

## GitHub Pages and rollback

Production origin is https://daovanhung-dev.github.io with Astro base `/portfolio/` and trailing slashes. Canonical/Open Graph URLs, assets, navigation, sitemap and 404 recovery paths include the base. GitHub Actions validates pushes and pull requests; a push to `main` uploads and deploys the Pages artifact. CMS content changes are served by Neon and do not trigger Pages deployment.

To roll back a code change, revert its commit on `main` and let GitHub Actions deploy the resulting artifact. Database migrations and CMS content edits have separate rollback needs; preserve a Neon snapshot before schema changes and use CMS revisions for content recovery.

## Design provenance

The visual system adapts the content hierarchy and selected layout patterns from erlandv/case at pinned commit c7072e44ce345f59e47b9fa5fc0f338bf783943d. Its MIT notice is retained in LICENSE.CASE; details are in THIRD_PARTY_NOTICES.md and docs/redesign/00-theme-audit.md. Demo content and identity were excluded.
