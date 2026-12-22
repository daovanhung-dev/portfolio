# 02 — Kiến trúc hệ thống

Snapshot D/M và mã evidence theo [01_SOURCE_AUDIT](01_SOURCE_AUDIT.md). Ngày kiểm kê 21/12/2026.

## Kiến trúc theo source D

```mermaid
flowchart TB
  subgraph Study
    SW["Study Web · Angular 22"]
    SA["Study API · FastAPI"]
    SL["Guest / Student / Mentor / Admin · models, validate, view, query"]
    SD["Study PostgreSQL · Alembic"]
    SW -->|"HTTP /api/v1 · session bearer"| SA --> SL --> SD
    SL --> ST["Object storage / email / report worker"]
  end
  subgraph Work
    WW["Work Web · React"]
    WA["Work API · Express"]
    WM["Work Mobile · Flutter student/business"]
    WD["Work PostgreSQL / Neon"]
    WW -->|"HTTP /api/v1 · JWT"| WA -->|Prisma| WD
    WM -->|"direct data · prototype"| WD
    WM --> SQLite["SQLite cache"]
    WM --> Gemini["Gemini HTTP · prototype"]
  end
  subgraph AI
    AIAPI["AI API · FastAPI"]
    O["Ollama"]
    J["Judge0"]
    AIAPI --> O
    AIAPI --> J
  end
  SW -->|"Sowi chat / stream / code"| AIAPI
  subgraph Infra
    N["Nginx / Docker · Study package"]
    N --> SW
    N --> SA
    N --> AIAPI
  end
  DB["DB Admin Web/API · lịch sử H"]
  SA -. "Evidence / career integration · target" .-> WA
```

Đường liền là kết nối có source/config; đường nét đứt là hướng phát triển. DB Admin là nhánh lịch sử, không nối vào topology D.

| Domain/app | Dependencies khai báo | Boundary và trạng thái |
|---|---|---|
| Study Web | Angular ^22.2.0, TS, Angular Router | Lazy groups, session service, API envelope, màn hình feature. 80 thư mục ID source trên D. |
| Study API | Python >=3.12,<3.15, FastAPI >=0.124, SQLAlchemy >=2.0.45, Pydantic >=2.12, psycopg >=3.2 | Composition root mount v1, trace, CORS/config; middleware, helpers; router → view → validate/query/models → Session. |
| Work Web | React ^19, Router ^7.1, Vite ^6, TanStack Query ^5, Zustand ^5, Zod ^3 | Public và protected layouts, API client, 42 JSX path entries gồm alias. |
| Work API | Express ^4.21.2, TS 5.7.3, Prisma ^6.3 | Composition createApp, createV1Router, auth middleware; jobs, CV, applications, student/business. |
| Work Mobile | Flutter/Dart, Riverpod ^3.3.2, go_router ^18, postgres ^3.5, SQLite, HTTP | Hai flavor, direct database và Gemini theo source; prototype cần trust boundary phía server. |
| AI API | FastAPI, Python, HTTP | 4 route v1, chat legacy + Sowi chat/stream + code run. Ollama và Judge0 adapters. |
| DB Admin | Angular/FastAPI, snapshot H | Local control plane lịch sử, không có trong D/M. |

Versions là constraint trong manifest, không tuyên bố phiên bản runtime đã cài. Evidence S02–S04, S08–S19, S30–S40, S46–S49.

## Luồng và quyết định

1. Study session: Angular gọi Study API, xử lý envelope và session theo role. Backend bearer claim và validation ở S08, composition S32; kiểm tra quyền sở hữu/role ở view theo endpoint, chẳng hạn kiểm tra enrollment tại S09. UI guard hỗ trợ trải nghiệm; quyền truy cập do server quyết định. Không suy diễn mọi endpoint đã được security audit.
2. Study API chia package bằng số API và actor; model định kiểu, validate kiểm tra input, query biểu diễn SQL, view điều phối và quản lý transaction. S04 wiring, S05 DD. Lợi ích hồi cứu là trace ID/contract và phạm vi thay đổi rõ; chi phí là nhiều file, cần cập nhật đồng bộ DD, caller, và test.
3. Work API compose public routes rồi ensureAuthenticated, checkRole student/business tại các nhánh; Prisma qua dependency factory. S12/S13/S30. Work Web dùng HTTP, Mobile direct-data tạo khác biệt authorization và consistency; đường nâng cấp là đưa quyền truy cập dữ liệu nhạy cảm về server.
4. AI API độc lập, Angular Sowi sử dụng chat/stream và code run; server adapter cho Ollama/Judge0 (S17–S19). Lợi ích hồi cứu là tách tải và lỗi tích hợp AI khỏi nghiệp vụ Study; cần đo timeout, CORS, mạng bridge, quyền, sandbox và giới hạn tài nguyên. Không tuyên bố toàn bộ code execution đã live.
5. Study #25 hoàn tất lesson và cập nhật enrollment khi aggregate #37 hoàn thành trong cùng transaction; rollback khi lỗi (S09/S07). Giữ trạng thái đọc lại khóa hoàn thành. D và M có khác biệt payment lifecycle.
6. Layer hạ tầng: Compose D định nghĩa 7 service entries (Postgres, Study server, worker, migrate, seed, Web, AI), trong đó migration/seed là job hỗ trợ. Docker images và Nginx config S24/S25/S50. Local PostgreSQL 17 trong package; Neon là lựa chọn DB/source lịch sử, chưa xác minh DB production đang dùng. Health, worker và storage chỉ mô tả theo config.

Monorepo đa ứng dụng với các boundary nghiệp vụ, các stack phù hợp từng nhóm ứng dụng. Các lý do lựa chọn nêu trên là phân tích hồi cứu. Chưa có chứng cứ vận hành độc lập đầy đủ để dùng mô tả microservices. Tích hợp skill evidence từ Study sang CV/Work vẫn là roadmap.
