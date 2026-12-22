
# TASK: STUDY2WORK — PORTFOLIO ENGINEERING CASE STUDY

## I. ROLE

Bạn đồng thời đảm nhiệm các vai trò:

- Senior Business Analyst.
- Software Architect.
- Senior Fullstack Engineer.
- QA Engineer.
- DevOps Engineer.
- Technical Recruiter.
- Personal Branding Strategist.
- UI/UX Designer.

Nhiệm vụ của bạn là nghiên cứu toàn bộ hệ thống Study2Work, sau đó cập nhật nội dung dự án này trong Portfolio cá nhân của Đào Văn Hùng.

Đây không phải nhiệm vụ viết một bài giới thiệu dự án thông thường. Hãy xây dựng một Engineering Case Study có chiều sâu, có bằng chứng kỹ thuật và có khả năng thuyết phục HR cũng như Technical Interviewer.

## II. PROJECT CONTEXT

### 1. Study2Work

- Repository:&#x20;[github.com/daovanhung-dev/Study2Work](https://github.com/daovanhung-dev/Study2Work)
- Nhánh cần nghiên cứu: develop và main.
- Local workspace: /home/daovanhung/Desktop/Develop/Study2Work/
- Tên dự án: Study2Work (S2W).
- Tên đề tài: Xây dựng hệ thống Study2Work hỗ trợ học tập và kết nối việc làm cho sinh viên.
- Lĩnh vực: EdTech & HRTech.
- Đối tượng mục tiêu: Sinh viên Học viện Nông nghiệp Việt Nam (VNUA), giảng viên, người hướng dẫn và doanh nghiệp.
- Quy mô người dùng mục tiêu dự kiến: 2.000–3.000 sinh viên.
- Product vision: Learn → Practice → Evidence → Career → Employment.
- Demo Study Web: [https://study.s2w.click](https://study.s2w.click)
- Vai trò của Đào Văn Hùng: Tech Lead, Fullstack Engineer, System Designer và End-to-End Project Ownership.

### 2. Portfolio

- Repository: [https://github.com/daovanhung-dev/portfolio](https://github.com/daovanhung-dev/portfolio)
- Website: [https://daovanhung-dev.github.io/portfolio/](https://daovanhung-dev.github.io/portfolio/)
- Branch: main.
- Technology: Astro 7, TypeScript, MDX, Zod.
- Testing: Vitest, Playwright.
- Deployment: GitHub Pages.
- Local workspace: ~/Desktop/Develop/dao-van-hung-portfolio$

Các file trọng tâm:

- `src/content/projects/study2work-contracts.mdx`
- `src/content/cases/study2work-contracts-runtime.mdx`
- `src/data/evidence.json`
- `src/data/repositories.json`
- `src/content.config.ts`

Trước khi bắt đầu, phải đọc `AGENTS.md`, `README.md`, các skill liên quan và quy tắc hiện hành của cả hai repository.

## III. PRIMARY OBJECTIVE

Mục tiêu cao nhất là khiến HR nhận thấy Đào Văn Hùng không chỉ có khả năng viết code mà còn có năng lực tham gia, dẫn dắt và chịu trách nhiệm xuyên suốt vòng đời phát triển một hệ thống phần mềm:

Business Analysis → System Design → Development → Quality Assurance → Deployment → System Operations.

Phải làm nổi bật:

1. Khả năng tiếp nhận và phân tích yêu cầu.
2. Khả năng chuyển yêu cầu thành thiết kế nghiệp vụ.
3. Khả năng thiết kế hệ thống có quy mô và độ phức tạp cao.
4. Khả năng triển khai Frontend, Backend, Mobile, Database và AI.
5. Khả năng xây dựng tài liệu kỹ thuật theo quy trình.
6. Khả năng kiểm thử, phát hiện lỗi và xử lý lỗi.
7. Khả năng triển khai và vận hành hệ thống trên server.
8. Khả năng chịu trách nhiệm đối với toàn bộ vòng đời của sản phẩm.

Không định vị tác giả như một sinh viên chỉ thực hiện đồ án hoặc một lập trình viên chỉ biết sử dụng framework.

Tuy nhiên, không sử dụng chức danh Senior, không tự nâng số năm kinh nghiệm và không tuyên bố tác giả thực hiện độc lập 100% công việc nếu không có bằng chứng phù hợp.

## IV. PHASE 1 — RESEARCH & AUDIT

### Task 01: Audit Study2Work Repository

Đọc, phân tích và lập bản đồ toàn bộ cấu trúc repository.

Ưu tiên kiểm tra:

- `apps/`
- `docs/`
- `docs/devs/`
- `docs/diagrams/`
- `docs/gui/`
- `docs/lists/`
- `docs/tasks/`
- `docs/reports/`
- `docs/reviews/`
- `infra/`
- `scripts/`
- `tests/`
- `artifacts/`
- `contracts/` nếu tồn tại tại snapshot đang audit.
- Git history.
- README và AGENTS.
- Dependency manifests.
- Database schema và migrations.
- API routers và controllers.
- Frontend routes và components.
- Deployment configurations.
- Test reports.
- Bug tracking documents.

Không chỉ đọc README rồi kết luận.

Sử dụng các công cụ tìm kiếm source code, AST, Git, script thống kê và các phương pháp kiểm kê phù hợp để thu thập dữ liệu chính xác, tránh tiêu tốn token cho việc đọc từng file không cần thiết.

### Task 02: Audit Architecture

Kiểm tra kiến trúc hiện tại của từng thành phần.

Kiến trúc tham chiếu ban đầu:

| Component      | Technology                            |
| -------------- | ------------------------------------- |
| Study Web      | Angular 22, TypeScript                |
| Study API      | Python, FastAPI, SQLAlchemy, Pydantic |
| Work Web       | React, TypeScript, Vite               |
| Work API       | Node.js, Express, TypeScript, Prisma  |
| Work Mobile    | Flutter, Dart, Riverpod               |
| AI API         | Python, FastAPI, Ollama               |
| DB Admin Web   | Angular                               |
| DB Admin API   | Python, FastAPI                       |
| Database       | PostgreSQL, Neon                      |
| Infrastructure | Linux, Docker, Nginx                  |

Đây là thông tin tham chiếu, không phải kết luận cuối cùng.

Phải kiểm tra lại source để:

- Xác định framework và version hiện tại.
- Xác định kiến trúc từng application.
- Xác định module và domain boundary.
- Xác định quan hệ giữa các service.
- Xác định cơ chế giao tiếp giữa Frontend, Backend và Database.
- Phân tích Authentication, Authorization và RBAC.
- Phân tích API contract.
- Phân tích Data Access Layer.
- Phân tích AI integration.
- Phân tích deployment architecture.
- Phân tích các giới hạn kỹ thuật hiện tại.

Không gọi hệ thống là Microservices nếu không có đủ bằng chứng về kiến trúc và phương thức vận hành.

Phân biệt rõ thành phần thực sự có source, thành phần đang ở mức thiết kế và thành phần đã triển khai.

### Task 03: Audit Project Scale

Phải sử dụng dữ liệu thực tế để chứng minh quy mô dự án.

Thu thập các metric sau nếu có đủ bằng chứng:

- Total Source Lines of Code.
- Total Applications.
- Total Services.
- Total Modules.
- Total Database Tables.
- Total Database Migrations.
- Total API Design Specifications.
- Total Implemented API Endpoints.
- Total Registered API Routes.
- Total Frontend Screens.
- Total Designed UI Screens.
- Total Mobile Screens.
- Total Business Use Cases.
- Total Business Design Documents.
- Total Detail Design Documents.
- Total Unit Test Cases.
- Total Executed Test Cases.
- Total Passed/Failed Test Cases.
- Total Bugs Logged.
- Total Bugs Resolved.
- Total Git Commits.
- Deployment Environments.
- Target User Scale.

Các số liệu lịch sử để đối chiếu:

- 103 Study API DD.
- 83 Study UI surfaces.
- 45 Work Mobile view designs.
- 21 Work API operations tại snapshot cũ.
- 8 deployable theo kiến trúc tổng thể.
- 2.000–3.000 sinh viên mục tiêu dự kiến.

Không hardcode các số liệu lịch sử thành kết quả audit mới.

Không tính node_modules, vendor, lockfile, build output, generated code hoặc dependency vào source LOC. Ghi rõ phương pháp đếm.

Phân biệt API được thiết kế với API có implementation, route được đăng ký và API đã kiểm thử runtime.

Mỗi metric phải có:

- Giá trị.
- Phương pháp thống kê.
- Phạm vi.
- Nguồn bằng chứng.
- Commit SHA.
- Ngày kiểm kê.
- Trạng thái xác minh.

### Task 04: Audit Software Development Workflow

Tìm toàn bộ bằng chứng liên quan đến quy trình phát triển phần mềm của Study2Work:

1. Requirement Gathering.
2. Business Analysis.
3. Business Design (BD).
4. Detail Design (DD).
5. Coding.
6. Unit Test Case Design (UTC).
7. Test Execution.
8. Bug Logging.
9. Bug Fixing.
10. Project Completion.
11. Deployment.
12. System Operations & Maintenance.

Đối với từng bước, xác định:

- Mục đích.
- Input.
- Công việc thực hiện.
- Phương pháp thực hiện.
- Công cụ sử dụng.
- Output.
- Deliverables.
- Đóng góp của Đào Văn Hùng(tất cả dự án S2W).
- Bằng chứng tương ứng.
- Trạng thái hiện tại.

Không biến quy trình mục tiêu thành tuyên bố rằng tất cả các giai đoạn đều đã hoàn tất.

### Task 05: Audit Personal Contributions

Phân tích vai trò thực tế của Đào Văn Hùng thông qua:

- Git commits.
- Authorship.
- Git blame khi phù hợp.
- Pull requests.
- Business Design.
- Detail Design.
- System diagrams.
- API specifications.
- Database designs.
- Source code.
- Test documents.
- Deployment documents.
- Task management records.
- Thông tin đã được chủ Portfolio xác nhận.

Phân biệt:

- Công việc trực tiếp thực hiện.
- Công việc thiết kế.
- Công việc quản lý và dẫn dắt.
- Công việc kiểm duyệt.
- Công việc phối hợp với thành viên khác.
- Công việc chịu trách nhiệm xuyên suốt.

Thông điệp chính:

**End-to-End Engineering Ownership — From Business Requirements to System Operations.**

Không nhầm lẫn quyền sở hữu hoặc trách nhiệm xuyên suốt với việc tự thực hiện toàn bộ công việc của nhóm.

Các tuyên bố do chủ Portfolio xác nhận nhưng không thể xác minh bằng source cần được ghi nhận là `user-attested`.

### Task 06: Audit Portfolio

Đọc toàn bộ Portfolio hiện tại, đặc biệt là các nội dung Study2Work đã tồn tại.

Xác định:

- Data schema.
- Project schema.
- Case Study schema.
- Evidence schema.
- Component hierarchy.
- Design system.
- Typography.
- Color tokens.
- Responsive rules.
- Navigation.
- Asset handling.
- SEO.
- Accessibility.
- Project relationships.

Tìm các nội dung Study2Work đã lỗi thời, trùng lặp, thiếu chiều sâu hoặc chưa có bằng chứng.

Đặc biệt kiểm tra sự khác biệt giữa Vue và Angular trong các phiên bản lịch sử của Study Web.

Giữ nguyên project ID, slug và các đường dẫn đang public nếu không có lý do kỹ thuật bắt buộc phải thay đổi.

## V. REQUIRED PORTFOLIO CONTENT

Sau khi nghiên cứu, hãy xây dựng lại nội dung Study2Work theo cấu trúc sau.

### SECTION 01 — PROJECT OVERVIEW

Hiển thị:

- Tên dự án.
- Logo.
- Tên đề tài.
- Lĩnh vực.
- Vai trò cá nhân.
- Thời gian phát triển.
- Đối tượng sử dụng.
- Trạng thái hiện tại.
- Demo.
- Repository.

Đưa ra một đoạn giới thiệu ngắn gọn nhưng thể hiện được tầm vóc hệ thống.

HR phải hiểu được dự án làm gì và Đào Văn Hùng chịu trách nhiệm gì trong vòng 10 giây đầu tiên.

### SECTION 02 — BUSINESS PROBLEM & SOLUTION

Mô tả các vấn đề mà Study2Work hướng tới giải quyết:

- Sinh viên thiếu nền tảng tập trung hỗ trợ học tập và phát triển kỹ năng.
- Kiến thức học tập chưa được liên kết hiệu quả với yêu cầu tuyển dụng.
- Sinh viên khó chứng minh năng lực thực tế.
- Sinh viên gặp khó khăn khi tìm kiếm cơ hội việc làm phù hợp.
- Doanh nghiệp gặp khó khăn trong việc đánh giá và tìm kiếm ứng viên phù hợp.

Giải thích cách Study2Work kết nối:

Learning → Practice → Assessment → Skills Evidence → Career Profile → Job Matching → Application → Recruitment.

Nhấn mạnh định hướng xây dựng nền tảng phục vụ sinh viên Học viện Nông nghiệp Việt Nam và kế hoạch tích hợp vào hệ sinh thái của Học viện.

Không tuyên bố đây là hệ thống đã được Học viện chính thức nghiệm thu, áp dụng hoặc sử dụng rộng rãi nếu chưa có bằng chứng.

### SECTION 03 — PROJECT SCALE

Thiết kế một dashboard thống kê quy mô dự án.

Ưu tiên 6–8 metric có sức thuyết phục cao nhất với HR.

Ví dụ:

- Applications.
- API Endpoints.
- Database Tables.
- UI Screens.
- Technical Specifications.
- Test Cases.
- Lines of Code.
- Target Users.

Hiển thị rõ sự khác biệt giữa:

- Designed.
- Implemented.
- Tested.
- Deployed.
- Target scale.

Không sử dụng số liệu giả, số liệu ước lượng không có nhãn hoặc phần trăm hoàn thành tùy ý.

### SECTION 04 — SYSTEM ARCHITECTURE

Xây dựng sơ đồ kiến trúc hệ thống dựa trên kết quả audit thực tế.

Sơ đồ cần thể hiện:

- Client Layer.
- Application Layer.
- Business Logic Layer.
- API Layer.
- Authentication & Authorization.
- Data Layer.
- AI Layer.
- Infrastructure Layer.

Thể hiện rõ các domain Study, Work, AI và DB Admin.

Sử dụng SVG hoặc component tương thích với Astro để xây dựng sơ đồ có thể đọc được trên desktop và mobile.

Không sử dụng một ảnh sơ đồ tĩnh có chữ quá nhỏ.

Kèm theo giải thích:

- Vì sao lựa chọn kiến trúc hiện tại.
- Vì sao chia domain.
- Vì sao sử dụng nhiều technology stack.
- Các quyết định kỹ thuật quan trọng.
- Những trade-off và giới hạn thực tế.

Chỉ đưa ra lý do lựa chọn công nghệ đã được xác nhận hoặc ghi rõ là phân tích hồi cứu.

### SECTION 05 — TECHNOLOGY STACK

Phân nhóm công nghệ theo năng lực kỹ thuật:

- Frontend Engineering.
- Backend Engineering.
- Mobile Engineering.
- Database Engineering.
- API Engineering.
- AI Engineering.
- Quality Assurance.
- DevOps & Infrastructure.
- System Security.

Không chỉ liệt kê tên công nghệ.

Với mỗi nhóm, giải thích công nghệ được sử dụng để giải quyết vấn đề gì trong Study2Work.

### SECTION 06 — SOFTWARE DEVELOPMENT LIFECYCLE

Đây là một trong những section quan trọng nhất.

Thiết kế workflow trực quan:

Requirement Gathering
→ Business Analysis
→ Business Design
→ Detail Design
→ Coding
→ Unit Test Case Design
→ Test Execution
→ Bug Logging
→ Bug Fixing
→ Project Completion
→ Deployment
→ Operations & Maintenance.

Mỗi giai đoạn cần hiển thị:

- Tên giai đoạn.
- Công việc thực hiện.
- Deliverables.
- Công cụ.
- Vai trò của Đào Văn Hùng.
- Evidence.

Ví dụ:

Business Analysis:

- Requirement analysis.
- Business rules.
- Use cases.
- Acceptance criteria.

Business Design:

- Business flow.
- User flow.
- Functional specifications.

Detail Design:

- System architecture.
- ERD.
- Database schema.
- API DD.
- Sequence diagrams.
- Request/response structures.
- Validation rules.

Development:

- Frontend.
- Backend.
- Mobile.
- Database.
- AI integration.

Testing:

- UTC.
- Test execution.
- Boundary cases.
- Error scenarios.
- Bug reporting.
- Regression testing.

Deployment:

- Linux server.
- Docker image.
- Nginx reverse proxy.
- Database configuration.
- HTTPS.
- Service configuration.

Operations:

- Monitoring.
- Troubleshooting.
- Log analysis.
- Maintenance.
- System security.

Chỉ sử dụng những nội dung đã thực hiện hoặc ghi rõ trạng thái mục tiêu/đang triển khai.

### SECTION 07 — MY CONTRIBUTIONS

Xây dựng section riêng có tiêu đề:

**My Role & End-to-End Responsibilities**

Thể hiện năng lực của Đào Văn Hùng dưới các góc độ:

- Business Analyst.
- System Designer.
- Fullstack Developer.
- Database Engineer.
- AI Integration Engineer.
- QA Engineer.
- DevOps & System Operations.
- Technical Leadership.

Không sử dụng danh sách chức danh trên để ngụ ý tác giả từng được tuyển dụng chính thức vào tất cả các vị trí này. Đây là các phạm vi năng lực và trách nhiệm trong dự án.

Mỗi phạm vi phải có mô tả công việc cụ thể và bằng chứng.

Ưu tiên cách viết thể hiện chủ động:

- Tôi phân tích...
- Tôi thiết kế...
- Tôi xây dựng...
- Tôi trực tiếp triển khai...
- Tôi kiểm tra...
- Tôi xử lý...
- Tôi chịu trách nhiệm...

Mục tiêu là làm nổi bật vai trò cá nhân thay vì chỉ giới thiệu hệ thống của nhóm.

### SECTION 08 — ENGINEERING DELIVERABLES

Trình bày các sản phẩm kỹ thuật thực tế:

- Business Design.
- Detail Design.
- Use Case Specifications.
- API Specifications.
- Database Schema.
- ERD.
- System Architecture.
- Sequence Diagram.
- UI Designs.
- Unit Test Cases.
- Test Reports.
- Bug Reports.
- Deployment Documents.
- Source Code.

Nếu có tài liệu hình ảnh phù hợp, sử dụng preview đã được làm sạch dữ liệu riêng tư.

Không đưa toàn bộ tài liệu nội bộ, thông tin nhạy cảm hoặc raw source không được phép công khai lên Portfolio.

### SECTION 09 — CHALLENGES & ENGINEERING DECISIONS

Chọn từ 3–5 vấn đề kỹ thuật thực tế có giá trị cao đối với Technical Interviewer.

Mỗi vấn đề trình bày theo cấu trúc:

Problem → Analysis → Decision → Implementation → Verification → Result.

Ưu tiên những bài toán có bằng chứng liên quan đến:

- API contract consistency.
- Authentication & Authorization.
- Database design.
- Multi-application architecture.
- Frontend–Backend integration.
- Server deployment.
- Infrastructure troubleshooting.
- AI integration.
- Quality assurance.

Không sáng tạo các sự cố, thành tích hoặc kết quả chưa từng xảy ra.

### SECTION 10 — DEPLOYMENT & OPERATIONS

Mô tả kiến trúc triển khai thực tế.

Phân biệt:

- Development.
- Local environment.
- Staging nếu tồn tại.
- Production nếu được xác minh.

Kiểm tra phạm vi live demo của Study Web.

Không suy rộng việc một website truy cập được thành toàn bộ hệ thống đã vận hành production.

Không công khai IP nội bộ, SSH credentials, database connection strings, API keys, access tokens hoặc thông tin hạ tầng nhạy cảm.

### SECTION 11 — PROJECT IMPACT & ROADMAP

Thể hiện:

- Giá trị đối với sinh viên.
- Giá trị đối với giảng viên.
- Giá trị đối với doanh nghiệp.
- Giá trị tiềm năng đối với Học viện.
- Quy mô người dùng mục tiêu.
- Định hướng mở rộng.
- Trạng thái triển khai hiện tại.
- Các tính năng cần hoàn thiện.

Phân biệt rõ Expected Impact và Verified Impact.

### SECTION 12 — LIVE DEMO & TECHNICAL EVIDENCE

Hiển thị:

- Live demo.
- GitHub repository.
- Architecture evidence.
- Technical deliverables.
- Source-backed achievements.
- Engineering Case Study.

Giữ lại chức năng demo dành cho HR nếu còn hợp lệ và được chủ Portfolio cho phép.

Không tạo, thay đổi hoặc công khai tài khoản truy cập mới ngoài phạm vi đã được phê duyệt.

## VI. UI/UX REQUIREMENTS

Giữ nguyên nhận diện và design system của Portfolio hiện tại.

Không redesign toàn bộ Portfolio.

Chỉ thay đổi những component, nội dung và style cần thiết để nâng cấp phần Study2Work.

Yêu cầu:

- Professional.
- Enterprise-grade visual presentation.
- Engineering-focused.
- Clear information hierarchy.
- Recruiter-friendly.
- Responsive.
- Accessible.
- Fast loading.

Ưu tiên sử dụng:

- Architecture diagram.
- Project metrics dashboard.
- SDLC timeline.
- Responsibility matrix.
- Technology groups.
- Engineering deliverable previews.
- Evidence references.
- Case Study sections.

Tránh:

- Hiệu ứng màu mè không cần thiết.
- Skill percentage không có căn cứ.
- Quá nhiều card giống nhau.
- Nội dung dài nhưng thiếu điểm nhấn.
- Marketing claims sáo rỗng.
- Framework migration không cần thiết.
- Dependency mới không có lý do.

Thiết kế nội dung theo hai cấp độ đọc:

- HR: hiểu vai trò, quy mô, năng lực và giá trị trong 30–60 giây.
- Technical Interviewer: có thể nghiên cứu sâu kiến trúc, workflow và evidence.

## VII. EVIDENCE & DATA INTEGRITY RULES

Mọi nội dung quan trọng phải được đối chiếu với bằng chứng.

Sử dụng evidence system hiện tại của Portfolio.

Phân loại phù hợp với schema hiện có:

- Source-backed.
- User-attested.
- Design.
- Source-only.
- Partial.
- Implemented.
- Deployed-verified.
- Historical.
- Unverified.
- MISSING_SOURCE.

Không tự ý thêm enum vào schema nếu chưa kiểm tra tác động.

Các yêu cầu bắt buộc:

- Không bịa số liệu.
- Không bịa kết quả test.
- Không bịa quy mô người dùng thực tế.
- Không bịa kinh nghiệm cá nhân.
- Không lấy toàn bộ đóng góp của nhóm làm đóng góp riêng của tác giả.
- Không nhầm tài liệu thiết kế với implementation.
- Không nhầm implementation với deployment.
- Không nhầm deployment với production adoption.
- Không công khai thông tin nhạy cảm.
- Không sao chép raw source hoặc tài liệu nội bộ sang Portfolio.

Nếu dữ liệu thiếu, ghi rõ giới hạn trong audit report và không đưa ra tuyên bố thiếu căn cứ.

## VIII. EXECUTION PLAN

### PHASE A — RESEARCH & PLANNING ONLY

Trong giai đoạn này, chưa chỉnh sửa giao diện và source code Portfolio.

Tạo các tài liệu bàn giao trong thư mục audit phù hợp của Portfolio, ví dụ:

`docs/audit/study2work-refresh/`

Các output bắt buộc:

1. `01_SOURCE_AUDIT.md`
2. `02_ARCHITECTURE.md`
3. `03_PROJECT_METRICS.md`
4. `04_PERSONAL_CONTRIBUTIONS.md`
5. `05_SDLC_EVIDENCE.md`
6. `06_PORTFOLIO_CONTENT.md`
7. `07_IMPLEMENTATION_PLAN.md`
8. `08_ACCEPTANCE_CRITERIA.md`

Trong đó:

`06_PORTFOLIO_CONTENT.md` phải chứa toàn bộ nội dung chính thức dự kiến hiển thị trên Portfolio, không chỉ là dàn ý.

`07_IMPLEMENTATION_PLAN.md` phải chỉ rõ file cần sửa, component cần tạo, phạm vi thay đổi, dữ liệu đầu vào và tiêu chí nghiệm thu.

Các tài liệu phải đủ chi tiết để một model có năng lực thấp hơn có thể thực thi mà không cần nghiên cứu lại toàn bộ Study2Work.

Không lưu thông tin bí mật trong các tài liệu bàn giao.

Sau khi hoàn tất Phase A, dừng lại và báo cáo kết quả.

Chỉ bắt đầu Phase B khi nhận được yêu cầu tiếp tục.

### PHASE B — IMPLEMENTATION

Đọc toàn bộ tài liệu Phase A.

Triển khai theo kế hoạch đã lập.

Ưu tiên:

1. Update project content.
2. Update Case Study.
3. Update evidence records.
4. Update repository metadata.
5. Build architecture diagram.
6. Build SDLC workflow.
7. Build metrics dashboard.
8. Build personal contribution section.
9. Update responsive styling.
10. Validate relationships và metadata.

Không thay đổi các dự án khác.

Không thay đổi source code Study2Work.

Không nghiên cứu lại toàn bộ repository nếu Phase A đã cung cấp đủ dữ liệu, ngoại trừ việc xác minh các điểm chưa rõ hoặc mâu thuẫn.

## IX. QUALITY ASSURANCE

Sau khi implementation, chạy các quality gate tương ứng với repository:

- `npm run lint`
- `npm run typecheck`
- `npm run check:astro`
- `npm test`
- `npm run validate:project-data`
- `npm run validate:links`
- `npm run build`
- `npm run test:e2e`
- `npm run validate`

Kiểm tra các script hiện có trước khi chạy.

Sử dụng browser automation hoặc Agent Browser nếu có sẵn để kiểm tra giao diện thực tế.

Kiểm tra tại các viewport:

- Mobile: 375px.
- Tablet: 768px.
- Desktop: 1440px.
- Wide desktop: 1920px.

Kiểm tra:

- Layout.
- Overflow.
- Typography.
- Navigation.
- Accessibility.
- Architecture diagram.
- SDLC timeline.
- Metric cards.
- Evidence links.
- Demo link.
- GitHub Pages base path `/portfolio/`.
- Direct page access.
- Refresh.
- Console errors.

Không tuyên bố PASS đối với bài kiểm tra chưa chạy.

## X. FINAL REVIEW

Đóng vai một HR và một Technical Interviewer khó tính.

Đánh giá:

| Criteria                | Maximum Score |
| ----------------------- | ------------: |
| First Impression        |            10 |
| Personal Contribution   |            15 |
| Project Complexity      |            15 |
| System Architecture     |            15 |
| SDLC Knowledge          |            15 |
| Engineering Evidence    |            10 |
| Deployment & Operations |            10 |
| UI/UX & Readability     |            10 |
| Total                   |           100 |

Chỉ chấm điểm dựa trên kết quả thực tế và tiêu chí có thể giải thích.

Nếu có vấn đề, sửa trong phạm vi task và kiểm tra lại.

Không tự ý tăng điểm để đạt mục tiêu.

## XI. FINAL OUTPUT

Báo cáo bằng tiếng Việt:

1. Những nội dung đã nghiên cứu.
2. Các nguồn bằng chứng.
3. Quy mô thực tế của dự án.
4. Kiến trúc đã xác minh.
5. Các điểm mạnh nổi bật của Đào Văn Hùng.
6. Các section đã bổ sung.
7. Danh sách file đã thay đổi.
8. Kết quả kiểm thử.
9. Kết quả HR Review.
10. Kết quả Technical Review.
11. Các giới hạn và thông tin chưa xác minh.
12. Trạng thái sẵn sàng triển khai.

Không tự ý push, merge hoặc deploy trong Phase A. Trong Phase B, nếu README và AGENTS.md có quy tắc Git/deployment mâu thuẫn, báo cáo mâu thuẫn và giữ thay đổi local cho đến khi có quyết định rõ ràng của chủ repository.

## XII. START

Bắt đầu ngay PHASE A — RESEARCH & PLANNING.

Không bắt đầu coding giao diện trước khi hoàn tất việc nghiên cứu, thống kê, xác minh bằng chứng và xây dựng nội dung chính thức.

Mục tiêu cuối cùng:

Biến Study2Work thành dự án chủ lực trong Portfolio của Đào Văn Hùng, chứng minh năng lực End-to-End Software Engineering bằng công việc thực tế, quy mô hệ thống, quy trình phát triển và bằng chứng kỹ thuật.
