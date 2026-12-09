# Repository context and working rules

## Purpose and audience

This repository contains Dao Van Hung's public engineering portfolio. It serves recruiters and engineering reviewers. Keep the homepage quick to scan and link to deeper, source-backed project, case-study, and lab pages.

## Architecture

- Astro 7 builds a static site from TypeScript layouts/components and MDX Content Collections validated with Zod.
- Projects, experiences, cases, labs, capabilities, profile, education, and contact are separate collections under `src/content/`; shared public-safe evidence and repository records live in `src/data/`.
- Vitest covers content and path rules; Playwright covers built-page rendering, direct links, refresh, interactions, accessibility, and responsive widths. GitHub Actions runs quality checks and deploys GitHub Pages only from `main`.
- The public deployment base is `/portfolio/`. Preserve it in Astro config, the `sitePath`/asset helpers, canonical and Open Graph metadata, sitemap, robots, and 404 handling.
- Keep route rendering focused and reuse evidence records instead of repeating proof text. Keep project and experience relationships data-driven.

## Source and evidence rules

- Public portfolio claims must map to a public-safe source reference or be labeled `user-attested`, `design-doc`, `learning-lab`, or `unverified` as appropriate.
- Distinguish source presence from tested runtime, live URL availability, feature completeness, and production operation. A reachable static site does not prove its backend or every feature is production-ready.
- Record the observed date and commit SHA for repository evidence. Keep current and historical implementations separate; do not transfer features between project versions.
- Classify each feature as implemented, partial, placeholder, source-only, design, deployed-verified, or historical. Do not claim a check passed if it did not run.
- Keep project and experience relationships data-driven. Validate unique IDs, references, routes, and display state rather than hardcoding content counts.

## Public safety

- Never add credentials, tokens, private evidence, FPT/client source or details, student/family records, private health data, or private media to this public repository.
- Public audit reports may contain sanitized descriptions and references to public repository paths/SHAs only. Do not copy raw files from audited repositories into this portfolio.
- Avoid personal financial details and unsupported claims about users, outcomes, performance, or production readiness. Mark missing source documents as `MISSING_SOURCE` and downgrade claims instead of filling gaps by inference.
- For the XiaoZhi fork, attribute only changes confirmed against upstream; upstream history is not personal contribution evidence.

## Quality commands

Use Node.js 22 or newer and npm:

```bash
npm ci
npm run lint
npm run typecheck
npm run check:astro
npm test
npm run validate:project-data
npm run validate:links
npm run build
npm run test:e2e
npm run validate
```

Run the checks relevant to each change, then the full set before delivery. External URL failures may be warnings when the link validator classifies them as network failures; malformed URLs and broken internal routes must fail validation.

## UI and accessibility

- Use semantic landmarks and headings, visible keyboard focus, accessible names, working keyboard navigation, and reduced-motion behavior.
- Test direct links and refresh on GitHub Pages. Check mobile and desktop layouts for overflow.
- Do not use unmeasured skill percentages or invented metrics. Project details must show role, status, evidence, and limitations where applicable.
- For experience timeline and detail-page layout, use `docs/content/EXPERIENCE_DESIGN_CONTEXT.md` as the reusable visual reference. Adapt it to each role and its evidence; do not copy Mai A's facts, media, or technology claims to another experience.

## Git and delivery

- Preserve user changes and untracked task instructions. Stage only intended source, reports, and approved public-safe artifacts.
- Always make portfolio changes directly on `main`; do not create a feature branch or PR for normal implementation work.
- After implementation and relevant checks, commit the intended changes and push to `origin/main` in the same task. This is the standing workflow; do not ask for separate confirmation each time.
- A push to `main` may trigger the GitHub Pages workflow. Verify and report the CI/deployment result separately; a successful push alone does not prove deployment completed.

## Neon project context

- This repository is a static Astro portfolio on GitHub Pages. Neon is currently configured as infrastructure for future features; do not add a sample or placeholder Function, database-backed UI, or client-side database access without a defined feature.
- Neon project: `portfolio` (`super-frog-49597335`), organization `org-sparkling-glitter-40560959`, branch `production` (`br-flat-sky-bi67rotd`), AWS `aws-ap-southeast-1`, PostgreSQL 18. These values and service states were observed on 2026-12-09; verify them before each remote change.
- At that observation, `production` was the default branch and was not protected. Postgres, Neon Auth, AI Gateway, and Realtime were enabled; no Neon Function was deployed. Neon Auth exposed email/password but had no trusted origins; Realtime had no allowed origins. The AI Gateway reported that no models were available until the account has AI Gateway credits. These are service states, not app integration or end-to-end proof.
- The Neon MCP connection had `ADMIN` permission in the observed session. Recheck the connected account and target branch in each session. Repository instructions cannot grant credentials, persistent access, or override platform tool policies. Carry out clearly requested Neon operations without asking for redundant per-step approval; destructive operations still need explicit authorization of the action and target.
- Keep `.neon` and `.env.local` local and uncommitted. Never print or commit database URLs, passwords, AI Gateway tokens, Auth secrets, or Realtime secrets. Use database credentials and service secrets only in trusted server-side code such as a future Neon Function; only intentionally public service URLs may reach the browser.
- Realtime was already enabled. Do not enable it again without a concrete need: enabling it permanently turns on project-wide logical replication and restarts project computes.
- The current generated `neon.ts` declares Auth, AI Gateway, and Realtime for future branches. Add and deploy a Neon Function only when its app behavior is specified; preview the infrastructure plan before `neon deploy`.
