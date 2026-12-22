# 08 — Tiêu chí nghiệm thu và review

Ngày 21/12/2026. Phase A đánh giá tài liệu; Phase B đánh giá artifact chạy thực tế.

## Gate Phase A

| Tiêu chí | Bằng chứng |
|---|---|
| Snapshot pin | D/M SHA git ls-remote xác nhận, P được ghi |
| Trace source | Registry, entrypoints, diagram, boundary, versions, query và caller 01–02 |
| Metric integrity | 03 có định nghĩa, source, scope, ngày và SHA; coverage gap được ghi |
| Contribution | 04 mixed/user-attested, có author commits |
| SDLC | 05 đủ 12 bước, input, output, tool, role, evidence, status |
| Nội dung | 06 đủ 12 sections, full copy, 9 stack groups, 8 trách nhiệm, 5 decisions |
| Implementability | 07 file, component, data/evidence mapping, responsive, thứ tự |
| Privacy và scope | Chỉ summary an toàn, không sao chép source/credentials/workbook |
| Runtime | Public Study HTTP 200; demo/test reports có ngày; chưa chạy test mới |
| Handoff | 8 Markdown cross-reference, Phase B pending |

## Test matrix Phase B

Đọc package.json rồi chạy npm run lint, npm run typecheck, npm run check:astro, npm test, npm run validate:project-data, npm run validate:links, npm run build, npm run validate:render, npm run test:e2e và npm run validate. Node >=22.23.4. Ghi command, exit, số tests, môi trường, thời điểm và SHA. External URL network warning theo validator; broken internal route fail.

| Nhóm | Scenario và điều kiện pass |
|---|---|
| Routes | /portfolio/projects/study2work-contracts/ và /portfolio/case-studies/study2work-contracts-runtime/ direct URL/refresh tại built preview; links project/case/home đúng base |
| Data | Unique IDs, refs resolve, publicSafe/sha/date schema, featured/order và attribution; không thêm project khác |
| Hero | Logo, title, role, CTA và target; demoAccess giữ nguyên, href Study/GitHub đúng |
| Metrics | 8 metric đúng 03, nhãn source/design/target; QA records và report dates chính xác |
| Architecture | 6 app, DB Admin lịch sử, domain boundaries, direct mobile prototype, target edge; không cắt chữ |
| SDLC | 12 steps đúng thứ tự, evidence, status |
| Contributions | 8 phạm vi, attribution đúng |
| Case | 5 bài toán, đủ Problem/Analysis/Decision/Implementation/Verification/Result, links hoạt động |
| Responsive | 375/768/1440/1920 px, dark/light, 200% zoom/reflow, no overflow toàn trang, screenshot |
| Accessibility | Heading/landmark, focus, keyboard, accessible names, axe project/case hai theme, contrast, reduced motion |
| SEO | Canonical/OG, sitemap, robots, 404 recovery, validate-render |
| JS behavior | Không console/page errors, CTA/anchor hoạt động |
| Demo | Link công khai, giữ account; chỉ thử login/logout khi có yêu cầu cụ thể, không sửa dữ liệu |
| Regression | Toàn bộ suite, các project khác giữ hành vi/layout |
| Privacy | Rà diff và rendered HTML, không credentials mới, raw docs/source |
| Delivery | Local theo đề bài; CI và Pages verify riêng nếu được phép push |

## Review Phase A

Điểm theo thang yêu cầu, dựa trên tài liệu. Tiêu chí giao diện thực tế còn pending.

| Hạng mục | Max | Điểm tài liệu | Lý do |
|---|---:|---:|---|
| First Impression | 10 | 8 | Hero có role/đề tài/demo, chưa xem browser |
| Personal Contribution | 15 | 12 | 8 commit và owner-attested, còn PR/review attribution gaps |
| Project Complexity | 15 | 13 | 6 app, metric có phương pháp, chưa user/load |
| System Architecture | 15 | 12 | Source boundary, chưa production topology/RBAC toàn phần |
| SDLC Knowledge | 15 | 13 | 12 bước, UTC/UTR, fix report, thiếu nghiệm thu |
| Engineering Evidence | 10 | 8 | Evidence pin/mapping, một số artifact chỉ summary |
| Deployment & Operations | 10 | 6 | Demo và smoke report, Work/AI production unverified |
| UI/UX & Readability | 10 | Chưa chấm | Chưa code/render |
| Tổng phần đánh giá được | 90 | 72 | Điểm tài liệu, không phải điểm website |

**HR Review:** Role, tám metric, mục tiêu VNUA và demo rõ. Trang dài cần thứ bậc visual như 07. Xác minh first impression khi Phase B.

**Technical Review:** Handoff có source pin, cách đo và 5 quyết định có trace. Còn thiếu tổng use case duy nhất, mobile screen runtime, defect closure, nghiệm thu, runtime đầy đủ, DB sau migrations. Giữ limitation cạnh claim.

Phase A sẵn sàng chuyển giao. Trạng thái UI/QA/deploy Portfolio mới còn pending.
