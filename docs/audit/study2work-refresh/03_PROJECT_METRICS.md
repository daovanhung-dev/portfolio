# 03 — Kiểm kê quy mô dự án

Ngày 21/12/2026. D = 055c5ca3cc3120e1932a243ce801201be152e80b; M = dd02f485583fdb20d8c13abcd52dfa39cbf539b9. Mã nguồn và link theo [01_SOURCE_AUDIT](01_SOURCE_AUDIT.md). Tất cả kết quả dưới đây đo trên Git tree, trừ các dòng ghi rõ nguồn runtime lịch sử hoặc mục tiêu.

## Metric dashboard chốt cho Phase B

| Metric | Giá trị hiển thị | Nhãn trạng thái | Evidence và phương pháp |
|---|---:|---|---|
| M01 Ứng dụng | 6 | Source | S41, manifests + owner app có entrypoint |
| M02 Study API | 121 | Source | S04/S32, unique method/path decorator mounted v1 |
| M03 Study API DD | 103 | Design | S05, thư mục ID số duy nhất |
| M04 Study Web DD | 83 | Design | S06, thư mục ID màn hình duy nhất |
| M05 Mã sản phẩm | ~122 nghìn dòng | Source | S41, phương pháp LOC bên dưới |
| M06 Ca kiểm thử màn hình | 4.878 | Designed | S20, ID test case khác nhau |
| M07 Bảng baseline Study | 36 | Schema source | S10, CREATE TABLE duy nhất |
| M08 Sinh viên mục tiêu | 2.000–3.000 | Target | U01, quy mô kỳ vọng chưa đo tải/usage |

Dùng D và ngày trên trong tooltip/footnote từng metric; M08 không có SHA nguồn, ghi xác nhận chủ Portfolio ngày 21/12. Có thể trình bày bên dưới M02 19 Work operation v1 và 4 AI v1, nguồn S12/S17.

## Bảng kiểm kê tĩnh

| Phạm vi | M | D | Phương pháp/bằng chứng |
|---|---:|---:|---|
| Application owners | 6 | 6 | S41 |
| Backend application services | 3 | 3 | Study, Work, AI composition roots |
| Study API numbered packages | 113 | 116 | S04 import distinct app.modules.actor.api_N; đối chiếu thư mục app/modules |
| Study API v1 operations | 120 | 121 | S04 AST decorator method/path duy nhất, router mount S32 |
| Study system operations | 3 | 3 | S32 root/live/ready, không tính docs tự sinh |
| Work v1 operations | 19 | 19 | S12, đếm 2 trực tiếp + auth 3 + student 1 + jobs 6 + CV 4 + applications 3; businesses/routes.ts có 1 route chưa mount, loại |
| Work system health | 2 | 2 | S30 |
| AI v1 operations | 1 | 4 | S17 AST |
| AI root và readiness | 1 | 2 | S31 AST |
| API DD Study | 103 | 103 | S05 đầu thư mục ID 01..103 |
| API DD Work | 21 | 21 | S29 package con |
| DD màn hình Study | 83 | 83 | S06 thư mục ID AD/GS/MN/ST/SH theo regex hai chữ-số |
| Thư mục feature ID Study | 82 | 80 | S43 thư mục app/features/<actor>/<2 chữ 2 số> |
| Study route declarations | 97 | 99 | S03 và 6 route files con, gồm parent/redirect/wildcard; không dùng như số screen |
| Work Web JSX path entries | 42 | 42 | S14 regex <Route path=, bao gồm alias |
| Work Mobile GoRoute tại root router | 4 | 4 | S33 regex GoRoute(, chỉ shell/route entry, không đại diện mọi view |
| Work Mobile thiết kế module | 17 | 17 | S16 thư mục WMB/WMS duy nhất |
| Work Mobile view inventory | 45 | 45 | S16, unique View ID từ 17 Views.md, 29 WIRED, 6 UI-ONLY, 1 SOURCE-ONLY, 1 PLACEHOLDER, 1 UNWIRED, 5 LEGACY, 2 UNWIRED/LEGACY |
| Use case ellipses trong diagram | MISSING_SOURCE | 17 + 16 | S53, đếm vertex style ellipse trong 2 XML pages, có thể trùng giữa hai trang |
| Study baseline tables | 36 | 36 | S10 regex CREATE TABLE, distinct identifier |
| Historical Study schema tables | 60 | 60 | infra/postgres/02_study_db.sql, baseline khác |
| Work SQL schema tables | 55 | 55 | infra/postgres/work-server/schema.sql |
| Work Prisma models | 12 | 12 | S13 regex model name |
| Study Alembic migration files | 1 | 6 | S11 .py trong versions |
| Work Prisma migration SQL | 3 | 3 | S35 migration.sql |
| Git commits reachable | 282 | 331 | git rev-list --count ref, bao gồm merge |
| Git nonmerge commits | 251 | 297 | git log --no-merges |
| Git author commits của định danh Hùng | 188 | 232 | 5 alias cùng một email, đếm nonmerge, không cộng hai nhánh |

332 commit duy nhất reachable từ hợp hai ref (git rev-list --count origin/main origin/develop). Git author là dấu hiệu đóng góp, không đo tỷ lệ code hay công sức. Không công bố email.

Tổng operation HTTP tự khai báo gắn vào app theo cách đếm trên tại D là 151 (121 + 3 + 19 + 2 + 4 + 2). Phạm vi này gồm health/utility; dashboard ưu tiên 121 Study v1. Không đo bằng chạy OpenAPI/runtime route table.

## LOC theo app

| App | M | D | File D |
|---|---:|---:|---:|
| Study Web | 59.355 | 64.693 | 583 |
| Study API | 35.854 | 37.600 | 617 |
| Work Mobile | 14.907 | 14.907 | 132 |
| Work Web | 1.164 | 1.718 | 12 |
| Work API | 1.976 | 1.976 | 65 |
| AI API | 1.040 | 1.386 | 25 |
| Tổng | 114.296 | 122.280 | 1.434 |

Phép đếm thực hiện bằng Python trên git ls-tree -r --name-only và git show ref:path. Chỉ chọn các root app source: apps/study-client/src, apps/study-server/app, apps/ai-server/app, apps/work-server/src, apps/work-client/web/src, apps/work-client/mobile/lib. Extensions py/ts/tsx/dart/css/scss/html/js/jsx. Bỏ generated/vendor/node_modules/dist/build, *.g.dart, *.freezed.dart, *.d.ts, *.spec.*, *.test.*, test/tests paths. Exclude lockfiles, docs, infrastructure, migrations, tests, assets. Python dùng tokenize, đếm union dòng token thực (giữ docstring). Với ngôn ngữ còn lại dùng heuristic dòng vật lý có nội dung, bỏ blank và dòng comment độc lập //, /* */ và markup comment opener. Inline code được tính; multiline HTML comment và syntax đặc biệt có thể sai số. Điều này là LOC xấp xỉ theo phương pháp công bố, không phải chỉ số productivity. D breakdown py 38.986, css 24.827, ts 31.048, html 11.960, dart 14.907, tsx 552.

## QA và defect evidence

| Metric | M | D | Phương pháp |
|---|---:|---:|---|
| Study API test declarations | 1.033 | 1.101 | AST test_ functions/methods trong test files |
| Study Web test declarations | 553 | 623 | regex it/test call trong spec/test |
| AI API test declarations | 0 | 13 | AST |
| Work API test declarations | 20 | 20 | regex test/it |
| Work Web test declarations | 5 | 5 | regex test/it |
| Work Mobile test declarations | 9 | 9 | regex test/testWidgets |
| Tổng declarations | 1.620 | 1.771 | Không khai triển parametrize, không phải số test run |

D có 83 XLSX UTC, 83 XLSX UTR, 104 API specification XLSX trong S26. Đọc zip XML worksheets/sharedStrings. Với UTC/UTR chỉ lấy bảng sau header A = Mã ca kiểm thử, N = Trạng thái thực thi. Giữ hàng A là ID, E mục tiêu và I expected result không rỗng. Dedup theo ID xuyên workbook. Bỏ summary/template/formula rows và không cộng hai bản UTC/UTR. Kết quả:

| File set | Unique cases | Đạt | Không đạt | Bị chặn | Chưa chạy |
|---|---:|---:|---:|---:|---:|
| UTC | 4.878 | 0 | 0 | 0 | 4.878 |
| UTR | 4.878 | 13 | 0 | 1 | 4.864 |

14 UTR có actual result, evidence field và date field. Tính chất evidence field chưa xác minh độc lập ở audit; ghi số theo report, không bảo đảm mọi link/attachment còn truy cập được. UTR có một mã lỗi duy nhất. Không suy ra tổng bug của dự án từ workbook này.

S22 lịch sử 01/11 ghi 69 HTTP operation chạy lần đầu, 59 pass, 10 fail, suite 1324 pass. Sau sửa nullable bind, focus 178 pass, 20/20 requests trên 10 API lỗi pass, suite 1326 pass. Không cộng lần chạy lặp hoặc nói 69 re-test. S23 ghi đợt 17/12: 665 Study Web test (123 files), 1742 Study API passed, 13 AI passed; 18/12 smoke Docker riêng. Đây là kết quả báo cáo trước D, không phải lần chạy mới. S23 có các issue grading, bundle budget, enrollment seed, object storage; #25 có commit fix và trace source nhưng chưa xác minh toàn bộ defects closed.

## Metric không đủ nguồn tổng hợp

- Tổng tables sau mọi migration và runtime DB: MISSING_SOURCE cho snapshot DB triển khai; bảng baseline và model riêng đã đếm. Không cộng schema chồng lặp hoặc suy ra applied migrations.
- Tổng screen thật, mobile screen: unverified vì alias, child route động và widget; 80 feature ID Study, 42 route path Work và 4 GoRoute root Mobile là đơn vị source. 45 Work Mobile view IDs đã tái lập theo inventory; trạng thái WIRED là nhãn trong tài liệu chứ chưa xác minh runtime từng view.
- Tổng business use cases/BD docs, tất cả module: chưa có taxonomy nhất quán. S53 có hai trang sơ đồ UC với 17 và 16 ellipse, chưa deduplicate semantic use cases; S27 có ERD/AC, 103+21 package API DD và 83 screen DD; không cộng file chapter thành deliverable độc lập.
- Tổng executed/pass/fail tests và bugs logged/resolved toàn thời gian: MISSING_SOURCE cho registry nhất quán. Chỉ dùng report từng đợt và UTR; không trộn UTC với automated tests.
- Deployment: source config local dev, production package và demo Study public; staging độc lập, live Work/AI, production adoption, user scale thực tế đều unverified.
