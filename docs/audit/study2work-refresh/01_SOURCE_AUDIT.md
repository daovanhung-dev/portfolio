# 01 — Kiểm kê source Study2Work

Ngày quan sát 21/12/2026 (Asia/Ho_Chi_Minh). Repository công khai [Study2Work](https://github.com/daovanhung-dev/Study2Work).

## Snapshot và phạm vi

| Mã | Ref | SHA đầy đủ |
|---|---|---|
| D | origin/develop | 055c5ca3cc3120e1932a243ce801201be152e80b |
| M | origin/main | dd02f485583fdb20d8c13abcd52dfa39cbf539b9 |
| H | main local lịch sử | bb9e2be2e146285f004cdc00e8d632ca8ed1b4a3 |
| O | develop tháng 10 | 376054183df9b611c65b14c4e650037b051fb49f |
| P | Portfolio main | e73ad049c7dc5bf5162549a2250686d0f4c49ba0 |

git ls-remote xác nhận D và M tại thời điểm audit. Đọc Git tree trực tiếp bằng ls-tree/show/log/rev-list, Python AST và XML workbook. Local develop có sửa đổi chưa commit liên quan Study Web/API, AI, storage, deployment và worklog. Các số liệu chỉ dựa trên Git tree D/M. Giữ nguyên source và tracker Study2Work. Portfolio có docs/task.md untracked của chủ repo.

Phân loại công việc docs/review qua nhiều scope. Đã đọc root AGENTS/README, .agents/context-map.md, skill code-review, cấu trúc worklog và frontend-design. READ_PLAN gồm app entrypoints, manifests, router, source module, migrations, docs design, QA, infra, history, portfolio schema và route. Worklog của audit nằm tại các tài liệu bàn giao này do phạm vi chỉ sửa Portfolio.

## Bản đồ repository và evidence registry

Các mã dưới đây là mã bàn giao. Phase B tạo hoặc cập nhật record evidence tương ứng với schema hiện hành. Mỗi link công khai dùng https://github.com/daovanhung-dev/Study2Work/blob/<SHA>/<path> cho file hoặc /tree/<SHA>/<path> cho thư mục. Mặc định SHA D; chỉ ghi quan sát runtime theo đúng nguồn và ngày. Các path sau đã được kiểm kê trong snapshot tương ứng.

| Mã | Source path tương đối | Nội dung có thể dùng | Loại evidence |
|---|---|---|---|
| S01 | docs/diagrams/UC_STUDY2WORK.md | Actor và truy vết use case theo source | verified-source |
| S02 | apps/study-client/package.json | Angular 22 | verified-source |
| S03 | apps/study-client/src/app/app.routes.ts | Route groups Guest, Student, Mentor, Admin và shared | verified-source |
| S04 | apps/study-server/app/api/v1.py | Router HTTP Study | verified-source |
| S05 | apps/study-server/docs/dd | 103 package API DD | design-doc |
| S06 | apps/study-client/docs/dd_screens | 83 package DD màn hình | design-doc |
| S07 | apps/study-client/docs/list_screen.md | Mapping screen, API, retirement | verified-source |
| S08 | apps/study-server/app/utils/auth.py | Xác thực bearer, claims, phát token | verified-source |
| S09 | apps/study-server/app/modules/student/api_25_lessons_progress/view.py | Điều phối tiến độ và transaction | verified-source |
| S10 | infra/postgres/study-server/study.sql | Baseline schema Study | verified-source |
| S11 | apps/study-server/alembic/versions | Migration Study | verified-source |
| S12 | apps/work-server/src/api/v1.ts | Compose Work routes, auth và role | verified-source |
| S13 | apps/work-server/prisma/schema.prisma | 12 Prisma models | verified-source |
| S14 | apps/work-client/web/src/app/router.tsx | Public/student/business routes | verified-source |
| S15 | apps/work-client/mobile/pubspec.yaml | Flutter dependencies, direct-data tooling | verified-source |
| S16 | apps/work-client/mobile/docs | 17 module DD Work Mobile | design-doc |
| S17 | apps/ai-server/app/api/v1.py | Chat, streaming, code run routes | verified-source |
| S18 | apps/study-client/src/app/core/http/sowi-assistant-api.service.ts | Sowi client, HTTP và streaming | verified-source |
| S19 | apps/ai-server/app/service | Ollama/Judge0 adapters | verified-source |
| S20 | apps/study-client/docs/utc_screens | Workbook thiết kế ca kiểm thử | design-doc |
| S21 | apps/study-client/docs/utr_screens | Workbook ghi kết quả thực thi | verified-source |
| S22 | apps/study-server/docs/testing/api-test-report-2026-11-01.md | Báo cáo test lịch sử, nullable bind fix | verified-source |
| S23 | docs/reviews/17-12-2026.md | UX audit, test suite và Docker smoke 18/12 | verified-source |
| S24 | infra/docker/study-server/compose.yaml | Cấu hình stack Study | verified-source |
| S25 | scripts/package_study_production.sh | Đóng gói image | verified-source |
| S26 | docs/outputs/study/api | 104 workbook API | design-doc |
| S27 | apps/study-server/docs/diagrams | ERD và sơ đồ nghiệp vụ tham chiếu | design-doc |
| S28 | docs/tasks/process.md | Quản lý tiến độ lịch sử | verified-source |
| S29 | apps/work-server/docs/dd | 21 package Work DD | design-doc |
| S30 | apps/work-server/src/app.ts | HTTP composition và health | verified-source |
| S31 | apps/ai-server/app/main.py | Compose AI router và readiness | verified-source |
| S32 | apps/study-server/app/main.py | Compose API, middleware, health | verified-source |
| S33 | apps/work-client/mobile/lib/app/router/app_router.dart | Điều hướng mobile | verified-source |
| S34 | apps/study-client/src/app/core/auth | Session và auth guard | verified-source |
| S35 | apps/work-server/prisma/migrations | Migration Work | verified-source |
| S36 | docs/reviews/13-12-2026.md | Review AD-01–AD-25 | verified-source |
| S37 | apps/ai-server/pyproject.toml | AI server manifest | verified-source |
| S38 | apps/work-client/web/package.json | Work Web manifest | verified-source |
| S39 | apps/work-server/package.json | Work API manifest | verified-source |
| S40 | apps/study-server/pyproject.toml | Study API manifest | verified-source |
| S41 | apps | Tổng quan 6 app owner hiện tại, phạm vi LOC theo bảng metric | verified-source |
| S42 | apps/study-server/tests | Test source backend | verified-source |
| S43 | apps/study-client/src/app | Test source frontend và feature | verified-source |
| S44 | docs/meetings_and_notes | Tài liệu họp, chỉ dẫn chiếu cấp thư mục nếu được phép | design-doc |
| S45 | docs/devs/README.md | Quy trình phối hợp nhóm, tránh chi tiết cá nhân khác | verified-source |
| S46 | apps/work-client/mobile/lib | Mobile source | verified-source |
| S47 | apps/db-admin-web | DB Admin lịch sử, SHA H | verified-source |
| S48 | apps/db-admin-server | DB Admin lịch sử, SHA H | verified-source |
| S49 | apps/study-client | Study Web lịch sử, SHA H | verified-source |
| S50 | infra/docker/study-server/nginx-study-web.conf | Web reverse proxy config | verified-source |
| S51 | docs/gui/deploy/ubuntu_server.md | Tài liệu deployment, chỉ mô tả sanitized | design-doc |
| S52 | apps/study-client/docs/list_endpoint.md | Inventory hợp đồng phía Web | design-doc |
| S53 | docs/diagrams/UC_STUDY2WORK.drawio | Hai XML pages, 17 và 16 use case ellipses | design-doc |
| S54 | docs/devs/1. daovanhung/worklogs/worklog.md | Worklog cá nhân, xác nhận các task tạo cấu trúc, UML, Basic Design, sequence/API | verified-source |
| U01 | Xác nhận trong yêu cầu và phiên trao đổi 21/12 | Tech Lead, Fullstack, System Design, trách nhiệm toàn vòng đời, mục tiêu VNUA, trực tiếp triển khai/vận hành các miền | user-attested |
| R01 | https://study.s2w.click | GET trang chủ HTTP 200 ngày 21/12/2026 | verified-runtime |
| R02 | Portfolio record ev-study-demo-runtime, P | Kiểm tra trước đó: đăng nhập Học viên, hồ sơ, logout; catalog rỗng tại thời điểm ghi nhận | verified-runtime |

Không đưa link workbook UTR nếu chứa dữ liệu thực tế nhạy cảm. Link S21 có thể bỏ URL công khai, giữ mô tả tổng hợp và SHA. S44, S45, S51 chỉ dùng mô tả công khai an toàn sau khi rà nội dung. Không trích raw source, workbook, report riêng, tên đồng đội, email tác giả, cấu hình secrets.

## Đối chiếu tài liệu và source

- M/D đều Angular ^22.2.0. Vue 3 là snapshot H cũ. README Study2Work còn mô tả DB Admin và API chưa wired; Git tree hiện có 6 app (Study Web/API, Work Web/API/Mobile, AI API). DB Admin bị loại khỏi cả M/D, phần lịch sử có commit aa83f70a xóa app Web. Kiến trúc 8 ứng dụng thuộc lịch sử.
- D có 103 API DD nhưng 121 decorator HTTP trong Study router v1; module và route là đơn vị khác nhau. #16/#17 order/payment và ST-05/ST-06 được ghi nhận retired trong S07; M còn handler payment/order. Study hiện hướng cộng đồng học tập.
- Contracts root không còn trong D. Current DD và source là evidence chính, OpenAPI legacy không dùng làm hợp đồng runtime đầy đủ.
- DB schema infra có nhiều baseline lịch sử, Work Prisma là tập subset riêng; không cộng tất cả bảng SQL.
- Tài liệu Work Mobile giữ prototype direct Neon/Gemini, cần hardening. Work Web hiện có React source, role routing và API client. Hợp nhất Study–Work evidence và job matching hoàn chỉnh còn là mục tiêu.
- Portfolio P đã tích hợp logo SVG, demoAccess và trạng thái demo ở header/template. Project/case và Experience Study còn dùng snapshot 30/10, 66 API IDs, Vue và DB Admin. Cần cập nhật đồng bộ trong Phase B. Các audit cũ vẫn là lịch sử, bổ sung liên kết bản refresh thay cho ghi đè lịch sử.
- docs/reports có báo cáo chuyên ngành; docs/tasks, docs/devs, docs/reviews, docs/gui, docs/diagrams, docs/lists, apps/*/docs và artifacts đã kiểm kê tên/path. Không xem nội dung toàn bộ report/ảnh/seed do dữ liệu riêng tư và tránh lặp. Không lấy số liệu chưa kiểm chứng từ các file này.

## Giới hạn

Không chạy suite Study2Work trong audit. Test reports là kết quả được ghi ở ngày tương ứng; audit hiện tại chỉ phân tích tĩnh và kiểm tra HTTP public. Không xác minh user count, benchmark, production DB, server config đang dùng, workload live hoặc nghiệm thu VNUA. Chi tiết tài khoản demo được giữ ở vị trí đã được chủ sở hữu phê duyệt, không xuất hiện trong báo cáo. Chưa có source đủ để quy tất cả commit hoặc chức năng cho cá nhân.
