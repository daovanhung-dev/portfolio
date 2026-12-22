# 05 — SDLC và chuỗi bằng chứng

Snapshot D, ngày 21/12/2026. Evidence Sxx/U01/Rxx theo [01](01_SOURCE_AUDIT.md); số liệu theo [03](03_PROJECT_METRICS.md). Mỗi giai đoạn mô tả phần có source hoặc owner xác nhận, không kết luận hoàn tất mọi acceptance.

| Giai đoạn | Mục đích / input | Phương pháp và công cụ | Output / deliverable | Trách nhiệm Hùng | Evidence / trạng thái |
|---|---|---|---|---|---|
| 1 Requirement Gathering | Nhu cầu VNUA, học, kỹ năng, tuyển dụng | Trao đổi, nghiên cứu, ghi chú Markdown | Problem statement, target actors | Khởi xướng, thu thập và tổng hợp nhu cầu (U01) | S44/U01, design; chưa có biên bản nghiệm thu |
| 2 Business Analysis | Yêu cầu và actor | Nhóm use case, phân tích luồng và rule, draw.io | UC Study2Work, actor mapping | Phân tích nghiệp vụ và boundary | S01/04135b8d, source-backed diagram |
| 3 Business Design | Use case và hành trình | Activity/user flow, module design | Study learning flow, Work job flow, ERD tham chiếu | Thiết kế nghiệp vụ, phối hợp nhóm | S27/S16/S01/U01, design; tổng BD chưa đếm |
| 4 Detail Design | Business flow và database constraints | API package, schema SQL, screen DD, Excel | 103 Study API DD, 83 screen DD, 21 Work DD | Thiết kế API/UI contracts và review | S05/S06/S26/S29, design; S05/S06 author commits |
| 5 Coding | DD và source contracts | Angular/React/Flutter, FastAPI/Express, SQLAlchemy/Prisma | 6 app source, routes, view/query, client | Fullstack và integration, quản lý codebase | S02–S19, partial; 121 Study v1 operations |
| 6 Unit Test Case Design | DD, validation và acceptance | UTC workbook, pytest/Vitest/Flutter test | 4.878 designed screen cases, test source | Tổ chức test design và boundary cases | S20/S42/S43/U01, design + test source |
| 7 Test Execution | Test case, data/environment | pytest, Vitest, Firefox, HTTP requests, UTR | Test reports và screen UTR | Rà soát kết quả, phát hiện lỗi | S21–S23/S36, lịch sử có 13 đạt và 1 blocked UTR; các suite theo báo cáo |
| 8 Bug Logging | Failed case, log/response | UTR bug ID, Markdown review | 1 unique UTR bug ref, review issues | Tổng hợp và ưu tiên lỗi | S21/S23, partial, tổng bug chưa có registry |
| 9 Bug Fixing | Issue và source trace | Cast SQL nullable, sửa transaction, rerun tests | 10 API fixes report, enrollment lifecycle | Phân tích lỗi, sửa và kiểm tra lại | S22, S09/853e8be7, lịch sử verification và source |
| 10 Project Completion | Acceptance và regression | Review checklist, tracker, source audit | Progress record, danh mục gap | Điều phối phạm vi, rà soát trước giao | S28/S23/U01, partial; chưa có nghiệm thu toàn hệ thống |
| 11 Deployment | Images, schema, môi trường | Docker Compose, Nginx, PostgreSQL, health smoke | Production package, Study demo | Đóng gói và trực tiếp triển khai | S24/S25/62959303, S23/R01/R02; live Study scope |
| 12 Operations & Maintenance | Logs, dependency, issue | Readiness probe, troubleshooting, storage/network config, migration | Review và maintenance workflow | Vận hành và xử lý vấn đề hệ thống (U01) | S23/S24/S31/88207d5e; Work/AI runtime chưa xác minh |

## Sơ đồ UI dự kiến

```mermaid
flowchart TD
 R[Requirement] --> BA[Business Analysis] --> BD[Business Design] --> DD[Detail Design]
 DD --> C[Coding] --> UTC[UTC Design] --> T[Test Execution] --> B[Bug Logging] --> F[Bug Fixing]
 F --> T
 T --> PC[Completion / Acceptance] --> D[Deployment] --> O[Operations]
 O --> R
```

Timeline UI trình bày 12 bước theo thứ tự. Vòng lặp fix→test và operations→requirements thể hiện quy trình duy trì sản phẩm. Trạng thái từng bước giữ như bảng. Không gắn phần trăm hoàn thành.

## QA và deployment lịch sử

Ngày 01/11 report S22 ghi 59/69 operations pass trước sửa, 10 fail do nullable bind. Focus 178 pass, 20/20 request theo hai kịch bản trên 10 API đã sửa, full suite 1326 passed. Ngày 17/12 report S23 ghi 665 Study Web, 1742 Study API, 13 AI tests passed. Ngày 18/12 report ghi 10 checksum khớp, Compose config valid, PostgreSQL + API health smoke HTTP 200, AI SSE token/done qua Ollama trong host network, Web image hiển thị trên Firefox. Các giới hạn network bridge, Judge0, dữ liệu production, TLS/storage chưa được kiểm chứng trong đợt smoke.

Audit hiện tại đọc báo cáo và source. Các workbook chưa chạy còn 4.864 case, một blocked. Không coi trạng thái test source hay số design bằng runtime coverage.
