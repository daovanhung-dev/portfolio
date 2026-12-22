# 07 — Kế hoạch Phase B

Chỉ thực hiện sau yêu cầu tiếp tục. Nguồn canonical [06_PORTFOLIO_CONTENT](06_PORTFOLIO_CONTENT.md), metric [03](03_PROJECT_METRICS.md), evidence registry [01](01_SOURCE_AUDIT.md), attribution [04](04_PERSONAL_CONTRIBUTIONS.md). Kiểm tra diff từ P trước khi sửa, xác minh ref nếu source thay đổi.

| File | Thay đổi |
|---|---|
| src/content/projects/study2work-contracts.mdx | Giữ id study2work, slug, logo, demoAccess hiện hữu, featured và caseSlugs. Thay title/role/summary/stack, featureProofs và limitations theo 06. Gỡ hardcode số liệu lịch sử, body 12 section. |
| src/content/cases/study2work-contracts-runtime.mdx | Giữ id study-contracts, slug, projectSlugs. Cập nhật context, constraints, roleAttribution mixed, approach, decisions, verification, result, evidenceIds/limitations. Render năm bài toán trong body, tránh lặp structured field. |
| src/data/evidence.json | Giữ ID cũ còn caller, thêm evidence theo registry và full SHA D/M, lịch sử H/O, U01/R01/R02. |
| src/data/repositories.json | Làm mới Study2Work record default main SHA M, develop SHA D nếu xác minh newestBranch; đếm branch/tag/window theo định nghĩa hiện hành. Các repo khác giữ nguyên. |
| src/content/experiences/study-work.mdx | Cập nhật stack Angular 22, role và giới hạn demo, giữ ID/routes/display. |
| docs/content/PROJECT_PROOF_INDEX.md và FEATURE_STATUS_PER_PROJECT.md | Cập nhật riêng hàng Study2Work, thêm link audit; lịch sử O/H giữ trong audit. |
| src/pages/projects/[slug].astro | Thay đoạn trạng thái Study2Work hardcode cũ bằng content/evidence mới, tránh lặp demo panel. Giữ layout project khác. |
| src/components/study2work/ | Tạo StudyArchitecture.astro, StudyMetrics.astro, StudyLifecycle.astro, StudyResponsibilities.astro; import qua MDX. |
| src/styles/global.css | Reuse token, bỏ rule s2w không còn caller sau đối chiếu, style chỉ scope Study2Work; ưu tiên scoped styles. |
| src/data/study2work-refresh.ts | Typed readonly data cho metric, architecture, timeline, responsibility. |
| e2e/portfolio.spec.ts | Cập nhật assertion Study2Work và bổ sung test scope trong 08. |
| src/content.config.ts và scripts/content-data.mjs | Giữ schema nếu component + typed module đáp ứng. Chỉ mở rộng khi cần, không thêm enum. |

## Evidence và data

Mapping mặc định ev-s2w-refresh-s01 ... ev-s2w-refresh-s54, ev-s2w-refresh-role (U01), ev-s2w-refresh-demo-http (R01), reuse ev-study-demo-runtime (R02). Giữ ev-study-role và ID cũ còn reference, note lịch sử. Không đổi pin cũ thành commit mới nếu claim thuộc snapshot cũ. Dùng kind verified-source/design-doc/user-attested/verified-runtime; status partial/source-only/design/historical/deployed-verified phù hợp. R01 chỉ chứng minh HTTP request, R02 demo hẹp. Project vẫn partial.

Mỗi record publicSafe true, observedAt 2026-12-21 cho audit, path/ref/SHA/URL theo 01. S21/S44/S45/S51/S54 dùng summary an toàn, bỏ URL/path nếu tài liệu chứa thông tin riêng. R01 không gắn repo SHA như runtime SHA. U01 không coi là source-verified. Kiểm tra validate-render về attribution nội bộ; UI dùng copy hồi cứu tự nhiên, data giữ nhãn evidence. Dùng M01–08 và copy 06, source/date/sha/evidenceIds. Không lặp số hardcode ở các component. Cặp links project/case phải resolve.

Verify repository default branch, refs, branch/tag count và windowCommitCount đúng định nghĩa lịch sử. Nếu không tái lập window, giữ historical fields với note cũ và thêm evidence về snapshot mới. Không dùng total reachable thay window count.

## Bố cục responsive

Visual thesis: hồ sơ kỹ thuật cô đọng theo lớp đọc. Hero, metric, role và CTA cho HR; diagram, workflow và technical decisions cho interviewer. Giữ logo, design system, typography, var(--page), --surface, --text, --muted, --line, --accent.

- Hero có title, đề tài, tóm tắt role, trạng thái demo và CTA. Desktop hai cột; mobile stack. Logo dimensions như asset hiện tại.
- Metric dashboard 4 cột >=1200, 2 ở 768, 1–2 ở mobile tùy text/zoom. Label, trạng thái và nguồn; QA summary dưới dashboard.
- Architecture Astro HTML/CSS grid: domain có client/API/business/data rows, mũi tên có nhãn; mobile chuyển thành nhóm dọc. DB Admin khối lịch sử phụ, nét đứt target. Text alternative, không phụ thuộc màu. SVG tùy cần cho edge, aria-hidden khi có text thay thế.
- Stack bảng 9 nhóm hoặc definition list ở mobile. Timeline ordered list 12 bước với status, tool, deliverable, role; desktop hai cột khi đủ chỗ, mobile một cột.
- Responsibilities 8 hàng, headings cụ thể, evidence link; deliverables list theo nhóm. Case có TOC anchor và 5 vấn đề theo cấu trúc 06.
- Deployment/impact/demo dùng bảng hoặc list, reuse existing demo panel. Source date và caveat cạnh metric. Semantic headings, visible focus, contrast, reduced motion. Không thêm animation hoặc dependencies.

## Trình tự

1. Xác nhận git trạng thái P, source refs, full personal commit SHA. Đọc đủ handoff và actual schema/validator.
2. Thêm evidence và repo mapping, cập nhật frontmatter và experience. Giữ attribution/relationship.
3. Tạo data/components và render 12 section; giữ nguyên demoAccess. Cập nhật case body và structured decisions, hạn chế trùng lặp template.
4. Cập nhật styles, tests và tài liệu Study2Work. Tìm stale 66 API, Vue, 8 deployable, #99–103 trong src, giữ khi có nhãn lịch sử phù hợp.
5. Chạy full validation và QA theo 08. Fix lỗi trong phạm vi. Diff chỉ chứa Study2Work/logic chia sẻ có điều kiện.
6. Bàn giao local. AGENTS yêu cầu main + push, README còn yêu cầu feature branch, đề bài Phase B yêu cầu giữ local khi mâu thuẫn. Phase B dùng main local theo yêu cầu và chưa push/deploy tới khi có quyết định riêng. Nếu được phép push, theo dõi CI/Pages và xác minh direct route riêng. Giữ /portfolio/ base/trailingSlash.
