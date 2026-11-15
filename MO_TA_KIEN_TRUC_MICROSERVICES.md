# Nội dung thuyết trình: Kiến trúc Microservices

## Slide 1 — Lý do lựa chọn Microservices

- Hệ thống thương mại điện tử gồm nhiều nhóm nghiệp vụ riêng biệt:
  **User, Product, Cart, Order và Notification**.
- Mỗi nhóm có dữ liệu và quy tắc xử lý riêng, phù hợp để tách thành các service.
- Dễ phát triển, bảo trì và mở rộng từng phần.
- Các thành viên có thể phát triển và kiểm thử các service song song.
- Có thể khoanh vùng lỗi: lỗi thông báo không làm gián đoạn việc đặt hàng.

**Đánh đổi:** hệ thống có nhiều service và giao tiếp qua mạng nên cần quản lý,
giám sát và triển khai phức tạp hơn monolith.

### Tại sao không chọn MVC nguyên khối?

- MVC nguyên khối phù hợp với hệ thống nhỏ, ít module và quy mô chưa lớn.
- Với dự án này, các nghiệp vụ User, Product, Cart, Order và Notification có
  thể phát triển độc lập.
- Nếu dùng MVC nguyên khối, các module dùng chung codebase và database, dễ tạo
  phụ thuộc, khó mở rộng riêng từng chức năng và lỗi ở một phần có thể ảnh hưởng
  toàn hệ thống.
- Vì vậy, Microservices phù hợp hơn với mục tiêu phát triển, mở rộng và triển
  khai độc lập của dự án.

## Slide 2 — Kiến trúc tổng thể

```text
Browser / React SPA
        |
        v
API Gateway
  |      |       |       |       |
  v      v       v       v       v
User  Product  Cart   Order  Notification
 DB      DB      DB      DB       DB
                         |
                         v
                      RabbitMQ
```

- **Frontend:** giao diện mua sắm và quản trị.
- **API Gateway:** cổng vào duy nhất, định tuyến request và kiểm tra xác thực.
- **User Service:** tài khoản, đăng nhập và phân quyền.
- **Product Service:** sản phẩm, biến thể, tồn kho và đánh giá.
- **Cart Service:** giỏ hàng và tạm tính.
- **Order Service:** tạo đơn, trạng thái và lịch sử đơn.
- **Notification Service:** tiếp nhận sự kiện và gửi thông báo.
- **Database per Service:** mỗi service sở hữu database riêng.

## Slide 3 — Nguyên tắc giao tiếp

- Frontend chỉ gọi backend thông qua **API Gateway**.
- **REST/JSON:** dùng cho các thao tác cần phản hồi ngay như đăng nhập, xem sản
  phẩm, cập nhật giỏ và xem đơn.
- **RabbitMQ:** dùng cho các sự kiện bất đồng bộ như `ORDER_CREATED` và
  `ORDER_STATUS_CHANGED`.
- Các service không truy cập trực tiếp database của nhau; dữ liệu được trao đổi
  qua API hoặc event.
- Request cần được xác thực, phân quyền và có thông tin truy vết khi xảy ra lỗi.
- Lỗi Notification không được làm mất đơn hàng đã tạo thành công.

## Slide 4 — Tác nhân, chức năng và kết quả dự kiến

| Tác nhân | Chức năng chính |
| -------- | --------------- |
| **Customer** | Đăng ký, đăng nhập, xem sản phẩm, quản lý giỏ hàng, đặt hàng, theo dõi đơn và đánh giá sản phẩm |
| **Admin** | Quản lý sản phẩm, tồn kho, đơn hàng, tài khoản khách hàng và đánh giá |

### Kết quả dự kiến

- Website bán quần áo và phụ kiện, hỗ trợ tiếng Việt và tiếng Anh.
- Customer hoàn tất được quy trình mua hàng từ đăng ký đến theo dõi đơn.
- Admin quản lý được hoạt động bán hàng thông qua khu vực quản trị.
- Các service có thể được kiểm thử, triển khai và mở rộng độc lập trong phạm vi
  MVP.
