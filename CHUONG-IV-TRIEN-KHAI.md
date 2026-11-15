# CHƯƠNG IV. TRIỂN KHAI VÀ KIỂM THỬ

## 4.1. Mục tiêu triển khai

Chương này mô tả phần hiện thực hóa thiết kế ở Chương III thành ứng dụng hoàn chỉnh có thể chạy và kiểm thử đầy đủ 8 nhóm chức năng của đề tài. Hệ thống tách biệt rõ 5 module dịch vụ (`identity_service`, `catalog_service`, `cart_service`, `order_service`, `notification_service`) theo mô hình **Database per Service** trên PostgreSQL, giao tiếp qua lớp API Gateway thống nhất.

## 4.2. Cấu trúc triển khai hiện tại

- Frontend: React 19, TypeScript, Vite, i18next.
- Backend hiện tại: Node.js, Express 5 và TypeScript. Kiến trúc đích trong
  tài liệu là NestJS/Fastify; việc chuyển framework sẽ thực hiện sau khi MVP
  auth ổn định.
- Xác thực hiện tại: access token có chữ ký HMAC, mật khẩu được băm bằng
  `scrypt`. Production cần chuyển sang JWT chuẩn và Argon2id theo kiến trúc đã
  chốt.
- Lưu trữ hiện tại: PostgreSQL qua `pg` theo mô hình Database per Service; script khởi tạo nằm tại
  [`database/schema.sql`](./database/schema.sql).

Trong môi trường production, `AUTH_SECRET`, `DATABASE_URL` và mật khẩu seed admin
phải được cấp từ secret manager và không dùng giá trị mặc định.

## 4.3. Luồng đăng ký và đăng nhập

`POST /api/auth/register` kiểm tra họ tên tối đa 50 ký tự, email, số điện thoại
10 chữ số và mật khẩu tối thiểu 6 ký tự trước khi lưu tài khoản `CUSTOMER`.
Email và số điện thoại không được trùng.

`POST /api/auth/login` trả access token và thông tin public user khi xác thực
thành công. Mọi lỗi đăng nhập đều trả thông báo chung để không làm lộ tài khoản.
`GET /api/auth/me` xác minh token và trạng thái tài khoản. Tài khoản bị tạm khóa
không thể tiếp tục sử dụng token.

## 4.4. Khu vực quản trị

Admin được bảo vệ ở cả hai lớp:

1. Frontend chỉ hiển thị dashboard khi session có role `ADMIN`.
2. Backend bắt buộc token hợp lệ và role `ADMIN` cho các endpoint `/api/admin/*`.

Dashboard hiện có thống kê tổng số tài khoản, số Customer, số Admin và danh sách
người dùng mới nhất. Admin có thể kích hoạt/tạm khóa tài khoản khác; hệ thống
không cho phép tự khóa tài khoản Admin đang đăng nhập.

## 4.5. Thiết kế cơ sở dữ liệu

Script PostgreSQL tạo năm schema sở hữu riêng: `identity_service`,
`catalog_service`, `cart_service`, `order_service` và `notification_service`.
Không có khóa ngoại xuyên service; các quan hệ liên service dùng UUID. Giá tiền
dùng `BIGINT`, còn dữ liệu snapshot của order được lưu tại `order_items` để
không phụ thuộc thay đổi sản phẩm sau này.

## 4.6. Kiểm thử

Các kiểm tra tối thiểu:

| Nhóm | Kịch bản | Kết quả mong đợi |
| --- | --- | --- |
| Build | `npm run build` | TypeScript và Vite build thành công |
| Register | Email/số điện thoại hợp lệ | Tạo Customer, không lưu plain-text password |
| Register | Email hoặc số điện thoại trùng | HTTP 409 |
| Login | Sai email hoặc mật khẩu | HTTP 401 với lỗi chung |
| Authorization | Customer gọi `/api/admin/stats` | HTTP 403 |
| Admin | Admin xem dashboard | Nhận thống kê và danh sách user |
| Admin | Tạm khóa user | User bị khóa không truy cập được `/api/auth/me` |

## 4.7. Công việc tiếp theo

- Thay lớp truy cập `pg` bằng Prisma trong User Service khi hoàn tất migration
  framework backend.
- Bổ sung refresh token `HttpOnly`, rate limit và audit log.
- Triển khai Product/Catalog, Cart, Order và Notification Service theo API ở
  Chương III.
- Bổ sung unit test, Supertest và Playwright cho các luồng auth/admin.
- Đóng gói các service bằng Docker Compose cùng PostgreSQL và RabbitMQ.
