# 06 — Nội dung chính thức đề xuất cho Portfolio

Nội dung sau là copy dự kiến dùng trực tiếp. Các mã [Sxx], [U01], [Rxx], [Mxx] là chỉ dẫn mapping sang evidence/status/metric, được render bằng link hoặc chú thích nguồn, không hiển thị mã nội bộ. Snapshot 21/12/2026 theo [01](01_SOURCE_AUDIT.md) và [03](03_PROJECT_METRICS.md). Các claim về vai trò có attribution theo [04](04_PERSONAL_CONTRIBUTIONS.md).

## Trang dự án — Study2Work

### 01 — Tổng quan

**Study2Work · Từ học tập đến cơ hội nghề nghiệp**

Xây dựng hệ thống Study2Work hỗ trợ học tập và kết nối việc làm cho sinh viên.

Tôi đảm nhiệm vai trò Tech Lead, Fullstack Engineer và System Designer, từ nghiên cứu yêu cầu, thiết kế nghiệp vụ, API và dữ liệu đến phát triển, kiểm thử, triển khai và vận hành. Study2Work kết nối môi trường học tập, thực hành và xây dựng hồ sơ năng lực với cơ hội nghề nghiệp cho sinh viên Học viện Nông nghiệp Việt Nam. [U01, S01]

- Lĩnh vực: EdTech & HRTech
- Thời gian: 2026
- Người dùng mục tiêu: Sinh viên VNUA, giảng viên, mentor và doanh nghiệp
- Trạng thái: Đang phát triển · Study Web có demo công khai [R01/R02]
- Vai trò: Tech Lead · Fullstack Engineer · System Designer
- Repository: Study2Work trên GitHub
- CTA chính: Trải nghiệm Study Web
- CTA phụ: Đọc Engineering Case Study

Dùng logo Study2Work hiện có. Demo panel dùng nguyên dữ liệu demoAccess đã được phê duyệt, tiêu đề “Trải nghiệm tài khoản Học viên” và phạm vi login, hồ sơ, logout hiện có. Không đưa giá trị credential vào handoff.

### 02 — Business Problem & Solution

**Kết nối việc học với năng lực và cơ hội nghề nghiệp**

Sinh viên cần một nơi để tiếp cận khóa học, thực hành, theo dõi tiến độ và thể hiện năng lực. Quá trình tìm việc thường yêu cầu các kỹ năng và minh chứng khác với điểm học tập. Doanh nghiệp cũng cần thông tin phù hợp để tìm kiếm và đánh giá ứng viên.

Study2Work hướng đến một nền tảng phục vụ sinh viên VNUA, có khả năng kết nối với hệ sinh thái đào tạo và tuyển dụng của Học viện. Tôi xây dựng hành trình mục tiêu từ kiến thức đến công việc, trong đó kết quả học tập có thể trở thành bằng chứng cho hồ sơ nghề nghiệp. [U01, S01]

**Hành trình sản phẩm**

Học → Thực hành → Đánh giá → Bằng chứng kỹ năng → Hồ sơ nghề nghiệp → Cơ hội phù hợp → Ứng tuyển → Tuyển dụng.

Study có luồng khóa học, tiến độ, quiz, submission, mentor và admin. Work có luồng việc làm, CV, hồ sơ và ứng tuyển trong source. Chia sẻ bằng chứng kỹ năng giữa Study và Work, job matching mở rộng và tích hợp chính thức với Học viện là định hướng phát triển. [S01, S04, S12]

### 03 — Project Scale

**Quy mô phát triển theo source và tài liệu**

| Số | Nhãn | Chú thích |
|---:|---|---|
| 6 | Ứng dụng | Source · Web, API, Mobile và AI [M01] |
| 121 | HTTP operations Study | Source · 19 Work và 4 AI operation v1 được kiểm kê riêng [M02] |
| 103 | API Detail Design Study | Design [M03] |
| 83 | Thiết kế màn hình Study | Design [M04] |
| ~122 nghìn | Dòng mã sản phẩm | Source · 6 app, loại test, dependency và build [M05] |
| 4.878 | Ca kiểm thử màn hình | Designed · 83 UTC workbook [M06] |
| 36 | Bảng baseline Study | Schema source [M07] |
| 2.000–3.000 | Sinh viên | Target scale [M08] |

Nguồn kiểm kê: develop 055c5ca3, 21/12/2026. Operation là method/path trong router v1, không phải số endpoint đã chạy thực tế. Bảng baseline chưa gồm trạng thái database sau triển khai. Quy mô người dùng là mục tiêu sản phẩm.

**Tiến độ QA được ghi nhận**

83 UTR workbook chứa 4.878 ID ca kiểm thử; 13 đạt, một bị chặn, 4.864 chưa chạy trong snapshot đã kiểm kê. Báo cáo test ngày 17/12 ghi nhận 665 Study Web, 1.742 Study API và 13 AI tests passed. [S20–S23]

### 04 — System Architecture

**Monorepo đa ứng dụng theo miền nghiệp vụ**

Study Web (Angular 22) → Study API (FastAPI) → PostgreSQL.

Work Web (React) → Work API (Express) → Prisma → PostgreSQL/Neon.

Work Mobile (Flutter Student/Business) → direct data, SQLite và Gemini HTTP ở phạm vi prototype.

Study Web → AI API (FastAPI) → Ollama cho chat, Judge0 adapter cho chạy mã.

Study API bổ sung object storage, email và worker xử lý báo cáo. Cấu hình Docker/Nginx tổ chức các thành phần Study và PostgreSQL. Database control plane DB Admin từng tồn tại trong snapshot lịch sử; cây source chính hiện tại gồm sáu ứng dụng. [S02–S19, S24, S47–S50]

**Các lựa chọn kỹ thuật**

- Phân chia Study, Work và AI giúp nhóm quản lý quy tắc nghiệp vụ và luồng dữ liệu theo từng miền. Chi phí là hợp đồng tích hợp và đồng bộ phiên bản.
- Study API tổ chức module theo API/actor với model, validation, query và view. Cách tổ chức này giúp lần theo contract đến implementation và test, nhưng cần giữ DD và caller đồng bộ.
- Work Web sử dụng server API, còn Mobile giữ direct-data prototype. Hướng cải thiện là đưa quyền truy cập dữ liệu nhạy cảm và nghiệp vụ về server.
- Sowi có API riêng cho chat và streaming, adapter cho thực thi mã. Việc kết nối dependencies và giới hạn tài nguyên cần được kiểm tra theo môi trường.

Các nhận định về trade-off là phân tích hồi cứu từ source hiện tại. Tích hợp dữ liệu Study → Work nằm trong roadmap.

### 05 — Technology Stack

**Công nghệ theo bài toán kỹ thuật**

| Nhóm | Nội dung |
|---|---|
| Frontend Engineering | Angular 22 và TypeScript cho Study, React 19/Vite cho Work; tổ chức route, session, workspace và trạng thái UI. [S02/S03/S14/S38] |
| Backend Engineering | FastAPI, Pydantic, SQLAlchemy cho Study; Express/Prisma cho Work, tổ chức handler, validation, query và transaction. [S04/S12/S40/S39] |
| Mobile Engineering | Flutter, Riverpod và go_router cho ứng dụng Student/Business, SQLite hỗ trợ dữ liệu local. [S15/S33/S46] |
| Database Engineering | PostgreSQL, Neon, Alembic và Prisma migrations; schema, quan hệ và tiến độ học tập nhất quán. [S09–S11/S13/S35] |
| API Engineering | Detail Design, HTTP envelope, trace ID, role và error mapping trước khi nối client. [S04/S05/S52] |
| AI Engineering | Sowi chat/stream, Ollama, Judge0 adapter và Gemini HTTP prototype trong Work Mobile. [S17–S19/S15] |
| Quality Assurance | UTC/UTR, pytest, Vitest, kiểm tra HTTP và Firefox theo report. [S20–S23] |
| DevOps & Infrastructure | Linux, Docker image, Compose, Nginx, PostgreSQL và readiness checks. [S23–S25/S50] |
| System Security | JWT, role guards phía client, kiểm tra bearer/claim và quyền truy cập ở server. [S08/S12/S34] |

### 06 — Software Development Lifecycle

**Từ yêu cầu tới vận hành**

| Giai đoạn | Công việc, deliverable và vai trò |
|---|---|
| Requirement Gathering | Tôi tiếp nhận nhu cầu học tập và kết nối nghề nghiệp, xác định nhóm người dùng và mục tiêu sản phẩm. Deliverable: problem statement, ghi chú. Công cụ: Markdown, trao đổi nhóm. Định hướng. [U01/S44] |
| Business Analysis | Tôi phân tích actor, use case và quy tắc nghiệp vụ. Deliverable: sơ đồ Use Case Study2Work. Công cụ: draw.io. Có source truy vết. [S01] |
| Business Design | Tôi chuyển luồng nghiệp vụ thành hành trình học và việc làm. Deliverable: business flow, activity diagram, phân chia domain. Công cụ: draw.io, Markdown. Thiết kế. [S27/S16] |
| Detail Design | Tôi thiết kế API, data flow, schema, request/response và screen mapping. Deliverable: API DD, screen DD, ERD. Công cụ: Markdown, Excel, draw.io. Thiết kế có kiểm kê. [S05/S06/S26/S27] |
| Coding | Tôi triển khai và tích hợp frontend, backend, dữ liệu và AI cùng nhóm. Deliverable: sáu app source. Công cụ: Angular, React, Flutter, FastAPI, Express. Đang triển khai. [S41/U01] |
| Unit Test Case Design | Tôi tổ chức phân tích các trường hợp hợp lệ, lỗi và boundary. Deliverable: 4.878 UTC màn hình cùng test source. Công cụ: Excel, pytest, Vitest. Thiết kế. [S20/S42/S43] |
| Test Execution | Tôi rà soát API và màn hình, ghi lại kết quả thực thi. Deliverable: UTR và test report. Công cụ: HTTP testing, Firefox, pytest, Vitest. Có báo cáo từng đợt. [S21–S23] |
| Bug Logging | Tôi ghi nhận lỗi và mức ảnh hưởng theo luồng nghiệp vụ. Deliverable: UTR bug reference và review. Công cụ: Excel, Markdown. Ghi nhận theo phạm vi audit. [S21/S23] |
| Bug Fixing | Tôi sửa lỗi dựa trên trace nguồn và kiểm thử lại. Deliverable: nullable bind fix, course progress lifecycle. Công cụ: SQL, Python, pytest. Có report và commit. [S09/S22] |
| Project Completion | Tôi rà soát tiến độ, các luồng đã làm và giới hạn. Deliverable: review checklist và tracker. Công cụ: Markdown, Git. Đang hoàn thiện. [S28/S23] |
| Deployment | Tôi đóng gói hệ thống Study với Docker, PostgreSQL, Nginx và đưa Study Web lên demo. Deliverable: production package và live demo. Công cụ: Linux, Compose. Có smoke và demo. [S23–S25/R01/R02] |
| Operations & Maintenance | Tôi theo dõi tình trạng service, xử lý dependency và cấu hình vận hành. Deliverable: readiness probe, tài liệu troubleshooting. Công cụ: health check, logs, Docker. Đóng góp được xác nhận, phạm vi runtime còn kiểm chứng. [U01/S23/S31] |

### 07 — My Role & End-to-End Responsibilities

**Vai trò của tôi trong vòng đời Study2Work**

| Phạm vi | Đóng góp |
|---|---|
| Business Analysis | Tôi khởi xướng ý tưởng, phân tích nhu cầu sinh viên và xây dựng các use case theo hành trình học tập tới việc làm. [U01/S01] |
| System Design | Tôi thiết kế boundary Study/Work/AI, sơ đồ, API DD, screen DD và mô hình dữ liệu. [U01/S01/S05/S06/S27] |
| Fullstack Development | Tôi tham gia xây dựng hệ thống ở nhiều layer, từ Angular Study đến backend API, điều phối logic và tích hợp client. [U01/S02–S04/S12] |
| Database Engineering | Tôi xây dựng thiết kế dữ liệu, schema, migration và logic tiến độ học gắn với transaction. [U01/S09–S11] |
| AI Integration | Tôi tham gia tích hợp luồng Sowi chat/stream, Ollama và đóng gói AI service. [U01/S17–S19/S31] |
| Quality Assurance | Tôi thiết kế quy trình UTC, UTR, phân tích lỗi API/UI và kiểm tra hồi quy theo từng phần hệ thống. [U01/S20–S23] |
| DevOps & Operations | Tôi trực tiếp tham gia triển khai và vận hành các miền sản phẩm. Bằng chứng public hiện xác nhận demo Study và quy trình đóng gói Study. [U01/S24/S25/R01/R02] |
| Technical Leadership | Tôi chịu trách nhiệm xuyên suốt về thiết kế, chất lượng, tiến độ và phối hợp triển khai với nhóm. [U01/S28/S45] |

Git history ghi nhận 232 nonmerge commits trên develop từ định danh tác giả của tôi. Các commit tiêu biểu gồm Angular scaffold, sơ đồ use case, API/screen DD, course progress, AI readiness và production packaging. [04_PERSONAL_CONTRIBUTIONS]

### 08 — Engineering Deliverables

**Từ tài liệu thiết kế đến sản phẩm kỹ thuật**

- Use Case và Business Design — sơ đồ Study2Work, actor mapping, activity flow. [S01/S27]
- Detail Design — 103 API DD Study, 21 Work DD, 83 screen DD Study, 17 module DD Mobile với 45 view IDs. [S05/S06/S16/S29]
- Database Design — ERD, schema PostgreSQL, Alembic/Prisma migration và transaction. [S09–S11/S13/S27/S35]
- API Specifications — request/response, business code, validation, integration mapping và workbook API. [S05/S26/S52]
- UI Design — các workspace Student, Mentor, Admin và Guest; Work Student/Business. [S06/S14/S16]
- QA — workbook UTC/UTR, automated test source, test và bug review reports. [S20–S23/S36]
- Deployment — Compose, Nginx, production packaging và readiness checks. [S24/S25/S31/S50]
- Source Code — sáu app, version history và technical decisions. [S41]

CTA: Xem sơ đồ Use Case · Xem API DD · Xem Screen DD · Xem source deployment. Dùng preview tự dựng từ các số liệu tổng hợp, link file công khai an toàn. Không chép workbook hay tài liệu nội bộ.

### 09 — Challenges & Engineering Decisions

**Những bài toán kỹ thuật tôi đã tham gia xử lý**

- Giữ API DD, router và Angular caller đồng bộ khi contract thay đổi. [S04–S07/S52]
- Tổ chức quyền truy cập và session theo actor. [S08/S12/S34]
- Đảm bảo nhất quán giữa hoàn thành lesson và enrollment. [S09]
- Tích hợp Sowi streaming và đóng gói AI dependencies. [S17–S19/S23]
- Kiểm thử API nullable filter và đóng gói Study trên Docker. [S22–S25]

CTA: Đọc phân tích Engineering Case Study và bằng chứng.

### 10 — Deployment & Operations

**Thiết kế và đưa hệ thống lên môi trường chạy**

Hệ thống Study có gói Docker gồm Web, API, PostgreSQL, AI và các service hỗ trợ migration/worker. Nginx đảm nhiệm phân phối Web và proxy theo cấu hình repository. [S24/S25/S50]

Ngày 18/12, báo cáo smoke ghi nhận checksum gói khớp, PostgreSQL/API trả health thành công, AI streaming qua Ollama local và Web image hiển thị. Kiểm tra network bridge, Judge0 end-to-end, TLS và storage production vẫn cần thực hiện theo môi trường. [S23]

Ngày 21/12, Study Web public trả HTTP 200. Bản kiểm tra demo trước đó ghi nhận đăng nhập Học viên, mở hồ sơ và đăng xuất. [R01/R02]

| Môi trường | Evidence |
|---|---|
| Development/local | Source, config và báo cáo test |
| Production package | Docker smoke theo report 18/12 |
| Public Study Web | Demo công khai, kiểm tra HTTP và luồng Học viên theo ngày |
| Work/AI live, PostgreSQL production, staging | Chưa có bằng chứng runtime đủ phạm vi |

### 11 — Project Impact & Roadmap

**Giá trị kỳ vọng**

Sinh viên có thể tiếp cận tài nguyên học tập, theo dõi tiến độ và xây dựng bằng chứng năng lực. Giảng viên và mentor có thể quản lý nội dung, nhận bài và hỗ trợ người học. Doanh nghiệp có thể tiếp cận hồ sơ, CV và ứng viên phù hợp. Học viện có thể hưởng lợi từ việc kết nối hoạt động học tập với phát triển nghề nghiệp. Quy mô mục tiêu là 2.000–3.000 sinh viên VNUA. [U01/S01]

**Kết quả đã ghi nhận**

Repository có sáu ứng dụng, tài liệu design, QA và production package. Study Web có demo công khai đã thử luồng học viên. [S41/S23/R01/R02]

**Roadmap**

Hoàn thiện và kiểm chứng toàn bộ flow Study; mở rộng UTR; củng cố bảo mật Work Mobile; kiểm tra AI/Judge0 trong môi trường triển khai; tích hợp bằng chứng học tập với hồ sơ nghề nghiệp; mở rộng job matching và phối hợp Học viện. Việc áp dụng chính thức và số người dùng thực tế chưa được đo.

### 12 — Live Demo & Technical Evidence

**Trải nghiệm sản phẩm và kiểm tra kỹ thuật**

- Mở Study Web — trải nghiệm đăng nhập Học viên bằng tài khoản demo hiện có.
- Mở GitHub — kiểm tra source và lịch sử commit.
- Xem Use Case, API DD và screen DD theo snapshot 21/12.
- Đọc Engineering Case Study — quyết định thiết kế, tích hợp, QA và deployment.

Giữ nguyên phần hướng dẫn demo đã được phê duyệt, không hiển thị thêm credentials. Trạng thái live check có ngày, phạm vi rõ ràng.

---

## Trang Engineering Case Study

**Study2Work — Từ thiết kế nghiệp vụ đến triển khai và vận hành**

Vai trò: Tech Lead, Fullstack Engineer và System Designer. Tôi chịu trách nhiệm phát triển hệ thống xuyên suốt từ yêu cầu tới triển khai, phối hợp với các thành viên để xây dựng Study, Work và AI theo từng phạm vi. [U01]

### Bài toán 1 — API contract và tích hợp frontend/backend

- Problem: Các actor học tập có nhiều màn hình và quy tắc nghiệp vụ, thay đổi API có thể gây sai lệch giữa tài liệu và client.
- Analysis: API DD, screen DD và source cần liên kết theo ID, request/response và actor.
- Decision: Tổ chức package theo API, tách model/validation/query/view và sử dụng API client cùng envelope được kiểm soát.
- Implementation: Study router mount 121 operation v1, 103 API DD và 83 screen DD tại snapshot 21/12. Các commit publish DD và Angular scaffold thể hiện phần việc của tôi.
- Verification: Kiểm kê Git/AST, source mapping và các report QA theo ngày.
- Result: Có thể lần theo nghiệp vụ tới route, source và tài liệu; endpoint mới/retired cần tiếp tục cập nhật contract. [S03–S07/S52]

### Bài toán 2 — Authentication và Authorization

- Problem: Student, Mentor, Admin và Work Candidate/Business có quyền và dữ liệu khác nhau.
- Analysis: Route UI cần phù hợp session; server phải kiểm tra bearer, role và quan hệ nghiệp vụ.
- Decision: Tổ chức session service và enforce access tại API boundary.
- Implementation: Study dùng JWT claim validation và kiểm tra enrollment trong view. Work compose auth middleware và role check cho CV/jobs. Work Mobile còn direct data prototype.
- Verification: Truy vết source S08/S12/S34 và kiểm tra luồng enrollment S09; R02 xác nhận một luồng Học viên.
- Result: Ranh giới role hiện diện trong source. Kiểm tra quyền trên toàn bộ endpoint và live environment vẫn cần tiếp tục.

### Bài toán 3 — Nhất quán tiến độ học tập

- Problem: Hoàn thành bài học cuối cần cập nhật tiến độ khóa học và trạng thái enrollment nhất quán.
- Analysis: Nếu lesson progress và enrollment update tách transaction, màn hình có thể phản ánh trạng thái không đồng bộ.
- Decision: Điều phối cập nhật trong cùng transaction, giữ khả năng mở lại khóa học hoàn thành.
- Implementation: Commit 853e8be7, #25 view gọi hàm completion, commit/rollback, mapping #37 aggregate và ST-08/ST-09.
- Verification: Kiểm tra source và ghi nhận local tại S07, S09; chưa đo dữ liệu live.
- Result: Có implementation xử lý lifecycle hoàn thành, cần regression với dữ liệu lịch sử và production migration.

### Bài toán 4 — AI integration và môi trường thực thi

- Problem: Chat và chạy mã cần kết nối model/runner, xử lý stream và giới hạn lỗi dependency.
- Analysis: UI, AI API và Ollama/Judge0 có vòng đời riêng.
- Decision: Dùng AI API để tập trung adapter, stream và readiness.
- Implementation: Sowi Angular gọi chat/chat stream/code run; AI FastAPI có bốn operation v1 và readiness. Commit 88207d5e bổ sung readiness và image.
- Verification: Report 18/12 có SSE token/done với Ollama local trong host network.
- Result: Chat streaming có evidence smoke, Judge0 và bridge network production cần kiểm tra. [S17–S19/S23/S31]

### Bài toán 5 — Chất lượng API và đóng gói deployment

- Problem: Nullable SQL bind gây 10 operation lỗi khi chạy HTTP, và hệ thống cần package tái lập được.
- Analysis: Report 01/11 chỉ ra vấn đề kiểu tham số; source deploy cần phối hợp PostgreSQL/API/Web/AI.
- Decision: Ép kiểu nullable bind rõ ràng, rerun focused tests và HTTP scenarios; đóng gói Compose và checksums.
- Implementation: Report ghi 10 query được sửa. Tôi tham gia đóng gói Study Docker stack qua commit 62959303.
- Verification: 59 pass/10 fail ở lượt đầu, 20/20 HTTP requests qua 10 API đã sửa, full suite 1326 pass sau sửa. Smoke 18/12 kiểm tra manifest checksums, DB/API health, AI chat và Web image.
- Result: Có kết quả regression và package smoke theo report. Live Study public có một luồng Học viên được kiểm tra. [S22/S23/S24/S25/R01/R02]

### Kết luận case study

Study2Work là dự án để tôi thực hành trách nhiệm kỹ thuật xuyên suốt, từ định hình nghiệp vụ, thiết kế hợp đồng, tổ chức source, kiểm thử, xử lý lỗi tới đóng gói và triển khai. Sáu ứng dụng và bộ tài liệu thiết kế thể hiện quy mô công việc. Kế hoạch tiếp theo tập trung vào hoàn thiện UTR, tích hợp Study–Work, hardening Mobile và kiểm chứng vận hành đầy đủ.

Liên kết về Project · Trải nghiệm Study Web · GitHub · Evidence.
