---
id: huong-dan-cap-nhat-ung-dung-sau-khi-trien-khai-docker
title: "Cập nhật ứng dụng sau khi triển khai Docker"
writtenOn: "2026-12-12"
---

## Mục tiêu và quy trình

Sau khi ứng dụng được triển khai bằng Docker, mỗi khi source code thay đổi, chúng ta có thể build Docker image phiên bản mới, chuyển image lên server và thay thế container đang hoạt động.

Quá trình này không yêu cầu cài đặt lại môi trường hoặc build mã nguồn trực tiếp trên server.

Quy trình cập nhật:

```text
Update Source Code
    → Build New image
    → Docker Save
    → SCP (SSH)
    → Docker Load
    → Replace container
    → Verify
```

## 2. Build Docker image phiên bản mới

Thực hiện tại máy máy phát triển sau khi hoàn thành việc cập nhật source code:

```bash
docker build -t my-app:2.0 .
```

Kiểm tra image:

```bash
docker images
```

Sử dụng tag theo phiên bản giúp quản lý lịch sử cập nhật và hỗ trợ rollback khi xảy ra lỗi.

## 3. Đóng gói Docker image

Đóng gói image thành file `.tar`:

```bash
docker save -o my-app-v2.tar my-app:2.0
```

Nén image để giảm dung lượng truyền tải:

```bash
gzip -k my-app-v2.tar
```

Tạo checksum để kiểm tra tính toàn vẹn:

```bash
sha256sum my-app-v2.tar.gz > my-app-v2.tar.gz.sha256
```

## 4. Chuyển image lên server qua SSH

Tạo thư mục triển khai trên server:

```bash
ssh username@server-ip "mkdir -p ~/deploy"
```

Thực hiện tại máy máy phát triển:

```bash
scp my-app-v2.tar.gz my-app-v2.tar.gz.sha256 \
    username@server-ip:~/deploy/
```

Kết nối server:

```bash
ssh username@server-ip
cd ~/deploy
```

## 5. Nạp Docker image mới

Kiểm tra tính toàn vẹn của file:

```bash
sha256sum -c my-app-v2.tar.gz.sha256
```

Nếu checksum hợp lệ, tiến hành nạp image:

```bash
docker load -i my-app-v2.tar.gz
```

Kiểm tra danh sách image:

```bash
docker images
```

## 6. Cập nhật container

### 6.1. Sử dụng Docker Run

Dừng và xóa container cũ:

```bash
docker stop my-app
docker rm my-app
```

Khởi chạy container bằng image mới:

```bash
docker run -d \
    --name my-app \
    --restart unless-stopped \
    -p 127.0.0.1:8000:8000 \
    my-app:2.0
```

Cần giữ nguyên các cấu hình Environment, Volume, Network và Port Mapping của container trước đó nếu có.

### 6.2. Sử dụng Docker Compose

Cập nhật phiên bản image trong file `compose.yaml`:

```yaml
services:
  app:
    image: my-app:2.0
    restart: unless-stopped
    ports:
      - "127.0.0.1:8000:8000"
```

Đối với hệ thống đang hoạt động, chỉ thay đổi trường `image` và giữ nguyên các cấu hình còn lại.

Khởi chạy lại container ứng dụng:

```bash
docker compose up -d --no-deps --pull never app
```

Docker Compose sẽ thay thế container cũ bằng container sử dụng image mới mà không cần khởi động lại các dịch vụ phụ thuộc.

## 7. Kiểm tra sau khi cập nhật

Kiểm tra trạng thái container:

```bash
docker compose ps
```

Kiểm tra log ứng dụng:

```bash
docker compose logs --tail=100 app
```

Kiểm tra khả năng phản hồi của ứng dụng:

```bash
curl -fsS http://127.0.0.1:8000
```

Giám sát tài nguyên:

```bash
docker stats
```

Đối với Docker Run, sử dụng `docker ps` và `docker logs my-app` để kiểm tra container.

## 8. Rollback khi xảy ra lỗi

Rollback là quá trình khôi phục ứng dụng về phiên bản ổn định trước đó.

Cập nhật lại image trong `compose.yaml`:

```yaml
image: my-app:1.0
```

Khởi chạy lại container:

```bash
docker compose up -d --no-deps --pull never app
```

Cần giữ lại image phiên bản trước để có thể rollback. Nếu phiên bản mới đã thay đổi schema Database, cần kiểm tra khả năng tương thích trước khi rollback.

## 9. Cập nhật hệ thống có nhiều container

Đối với hệ thống sử dụng Backend, PostgreSQL, Redis hoặc các dịch vụ độc lập, chỉ cần cập nhật image của thành phần có thay đổi.

| Nội dung thay đổi | Build Backend | Build Database |
|---|---|---|
| Cập nhật source code | Có | Không |
| Thêm API | Có | Không |
| Sửa lỗi nghiệp vụ | Có | Không |
| Thêm thư viện | Có | Không |
| Thay đổi schema Database | Tùy trường hợp | Không, sử dụng Migration |
| Nâng cấp Database | Tùy trường hợp | Sử dụng image mới |

Việc tách Backend và Database thành các container độc lập giúp giảm thời gian triển khai và hạn chế ảnh hưởng đến các dịch vụ không thay đổi.

## Lưu ý khi triển khai

- Không lưu dữ liệu quan trọng trong writable layer của container.
- Sử dụng Docker Volume để duy trì dữ liệu.
- Không xóa Database Volume khi cập nhật ứng dụng.
- Không đóng gói mật khẩu, API Key hoặc JWT Secret vào image.
- Giữ nguyên các thông tin xác thực cần thiết giữa các phiên bản.
- Sử dụng Database Migration để quản lý thay đổi schema.
- Sao lưu Database trước khi thực hiện Migration.
- Đánh phiên bản image để hỗ trợ quản lý và rollback.
- Kiểm tra ứng dụng sau mỗi lần cập nhật.
- Không sử dụng `docker compose down -v` khi cần giữ dữ liệu.
- Việc thay thế container đơn lẻ có thể gây gián đoạn dịch vụ.
- Sử dụng `sudo` nếu tài khoản hiện tại chưa có quyền thực thi Docker.

## Kết luận

Docker cho phép cập nhật ứng dụng bằng cách thay thế container thông qua image phiên bản mới mà không cần cấu hình lại toàn bộ môi trường thực thi.

Khi kết hợp Docker Compose, Docker Volume, Database Migration và quản lý phiên bản image, quá trình cập nhật trở nên đơn giản, có khả năng kiểm soát và hạn chế ảnh hưởng đến dữ liệu hiện có.
