---
id: huong-dan-build-docker-image-va-trien-khai-len-server-qua-ssh
title: "Build Docker image và triển khai lên server qua SSH"
writtenOn: "2026-12-12"
---

## Mục tiêu và quy trình

Thay vì cài đặt môi trường và build mã nguồn trực tiếp trên server, chúng ta có thể đóng gói ứng dụng thành Docker image tại máy máy phát triển, sau đó chuyển image lên server thông qua SSH để triển khai.

Phương pháp này giúp đồng nhất môi trường thực thi, hạn chế lỗi dependency và giảm khối lượng công việc trên server.

Quy trình triển khai:

```text
Source Code
    → Dockerfile
    → Docker Build
    → Docker Save
    → SCP (SSH)
    → Docker Load
    → Docker Run
```

## Chuẩn bị môi trường

Máy máy phát triển và server cần được cài đặt Docker. server cần hỗ trợ kết nối SSH.

Kiểm tra Docker:

```bash
docker --version
docker compose version
```

Kiểm tra kiến trúc CPU để đảm bảo image tương thích giữa hai máy:

```bash
uname -m
```

## Tạo Dockerfile

Dockerfile định nghĩa môi trường thực thi, thư viện, source code và câu lệnh khởi chạy ứng dụng.

Ví dụ đối với ứng dụng Python FastAPI:

```dockerfile
FROM python:3.12-slim

WORKDIR /app

COPY requirements.txt .

RUN pip install --no-cache-dir -r requirements.txt

COPY . .

EXPOSE 8000

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
```

| Câu lệnh | Ý nghĩa |
|---|---|
| FROM | Khai báo base image. |
| WORKDIR | Thiết lập thư mục làm việc. |
| COPY | Sao chép file vào image. |
| RUN | Thực thi lệnh trong quá trình build. |
| EXPOSE | Khai báo port ứng dụng. |
| CMD | Câu lệnh khởi chạy container. |

Tạo file `.dockerignore` để loại bỏ các file không cần thiết và thông tin nhạy cảm khỏi build context:

```text
.git
.venv
__pycache__
.env
.env.*
node_modules
*.tar
*.tar.gz
*.pem
```

## Build Docker image

Thực hiện tại thư mục chứa Dockerfile:

```bash
docker build -t my-app:1.0 .
```

Trong đó:

- `-t`: Đặt tên và phiên bản cho image.
- `my-app`: Tên image.
- `1.0`: Phiên bản image.
- `.`: Build context tại thư mục hiện tại.

Kiểm tra image đã tạo:

```bash
docker images
```

Chạy thử ứng dụng trước khi triển khai:

```bash
docker run --rm -p 127.0.0.1:8000:8000 my-app:1.0
```

## Đóng gói Docker image

Sử dụng `docker save` để đóng gói Docker image thành file `.tar`:

```bash
docker save -o my-app.tar my-app:1.0
```

Nén file để giảm dung lượng truyền tải:

```bash
gzip -k my-app.tar
```

Kiểm tra dung lượng và tạo checksum:

```bash
ls -lh my-app.tar.gz

sha256sum my-app.tar.gz > my-app.tar.gz.sha256
```

Checksum được sử dụng để kiểm tra tính toàn vẹn của file sau khi truyền lên server.

## Chuyển image lên server qua SSH

Kiểm tra kết nối SSH:

```bash
ssh username@server-ip
```

Tạo thư mục triển khai trên server:

```bash
ssh username@server-ip "mkdir -p ~/deploy"
```

Tại máy máy phát triển, sử dụng SCP để chuyển file:

```bash
scp my-app.tar.gz my-app.tar.gz.sha256 \
    username@server-ip:~/deploy/
```

| Tham số | Ý nghĩa |
|---|---|
| scp | Sao chép file thông qua SSH. |
| my-app.tar.gz | File Docker image cần chuyển. |
| username | Tài khoản trên server. |
| server-ip | Địa chỉ IP của server. |
| ~/deploy/ | Thư mục lưu trữ trên server. |

Trường hợp SSH sử dụng port khác port mặc định 22:

```bash
scp -P 2222 my-app.tar.gz my-app.tar.gz.sha256 \
    username@server-ip:~/deploy/
```

## Nạp image trên server

Kết nối server:

```bash
ssh username@server-ip
```

Truy cập thư mục triển khai:

```bash
cd ~/deploy
```

Kiểm tra tính toàn vẹn của file:

```bash
sha256sum -c my-app.tar.gz.sha256
```

Nếu checksum hợp lệ, tiến hành nạp image:

```bash
docker load -i my-app.tar.gz
```

Kiểm tra image:

```bash
docker images
```

## Khởi chạy container

```bash
docker run -d \
    --name my-app \
    --restart unless-stopped \
    -p 127.0.0.1:8000:8000 \
    my-app:1.0
```

| Tham số | Ý nghĩa |
|---|---|
| -d | Chạy container dưới nền. |
| --name | Đặt tên container. |
| --restart unless-stopped | Tự khởi động lại container, trừ khi được dừng thủ công. |
| -p | Ánh xạ port giữa Host và container. |
| my-app:1.0 | image được sử dụng để khởi chạy. |

Kiểm tra trạng thái hoạt động:

```bash
docker ps
docker logs my-app
curl http://127.0.0.1:8000
```

Ứng dụng được bind vào địa chỉ `127.0.0.1` của server, phù hợp khi sử dụng Nginx Reverse Proxy để cung cấp dịch vụ công khai.

## Lệnh quản trị Docker

| Câu lệnh | Chức năng |
|---|---|
| `docker images` | Kiểm tra danh sách image. |
| `docker ps` | Kiểm tra container đang chạy. |
| `docker ps -a` | Kiểm tra tất cả container. |
| `docker logs -f my-app` | Theo dõi log. |
| `docker stop my-app` | Dừng container. |
| `docker start my-app` | Khởi động container. |
| `docker restart my-app` | Khởi động lại container. |
| `docker rm my-app` | Xóa container đã dừng. |
| `docker stats` | Giám sát tài nguyên. |
| `docker exec -it my-app sh` | Truy cập container. |

## Lưu ý khi triển khai

- Không đóng gói mật khẩu, API Key, JWT Secret hoặc file `.env` vào image.
- Cung cấp cấu hình và secret tại thời điểm khởi chạy container.
- Sử dụng Docker Volume để lưu trữ dữ liệu cần duy trì lâu dài.
- Sử dụng Docker Compose để quản lý hệ thống có nhiều container như Backend, PostgreSQL và Redis.
- Đánh phiên bản image để hỗ trợ cập nhật và rollback.
- Ưu tiên SSH Key thay cho xác thực bằng mật khẩu.
- Sử dụng Nginx Reverse Proxy và HTTPS khi cung cấp dịch vụ công khai.
- Sử dụng `sudo` đối với các câu lệnh Docker nếu tài khoản hiện tại chưa có quyền thực thi.

## Kết luận

Việc tách quá trình build khỏi môi trường Production giúp server tập trung vào vận hành ứng dụng mà không cần lưu trữ source code hay cài đặt trực tiếp các công cụ phát triển.

Đây là phương pháp triển khai phù hợp với các hệ thống Self-hosted, đặc biệt khi chưa sử dụng container Registry hoặc quy trình CI/CD tự động.

Bài viết sử dụng môi trường Linux và ứng dụng FastAPI làm ví dụ. Dockerfile, cấu hình mạng và port cần được điều chỉnh phù hợp với từng dự án.
