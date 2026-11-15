# Kiến trúc chính thức - Fashion Web Microservices

> Phiên bản: 1.0  
> Trạng thái: Đã chốt cho MVP  
> Phạm vi: Website thương mại điện tử thời trang đa ngôn ngữ Việt/Anh

## 1. Quyết định kiến trúc

Hệ thống sử dụng kiến trúc microservices với React SPA ở frontend, API
Gateway ở lớp public và các backend service độc lập theo nghiệp vụ.

```text
React SPA
    |
    v
API Gateway
    |
    +--> Identity Service
    +--> Catalog Service
    +--> Cart Service
    +--> Order Service
    +--> Notification Service
              |
              v
          RabbitMQ

Mỗi service nghiệp vụ sở hữu một PostgreSQL database riêng.
Redis được dùng cho cache và dữ liệu tạm thời.
```

### Nguyên tắc bắt buộc

1. Frontend chỉ gọi API Gateway, không gọi trực tiếp service nội bộ.
2. Mỗi service chỉ truy cập database của chính nó.
3. Không join trực tiếp database giữa các service.
4. REST dùng cho request cần phản hồi ngay.
5. RabbitMQ dùng cho event bất đồng bộ.
6. Order lưu snapshot sản phẩm và giá tại thời điểm mua.
7. Checkout phải hỗ trợ idempotency để chống tạo đơn trùng.
8. Mọi request có `requestId` và `correlationId`.
9. API hỗ trợ hai locale `vi` và `en`.
10. Notification lỗi không được làm rollback order đã tạo.

## 2. Technology stack chính thức

### Frontend

| Khu vực | Công nghệ |
|---|---|
| UI framework | React 19 |
| Ngôn ngữ | TypeScript |
| Build | Vite |
| Routing | React Router |
| Server state | TanStack Query |
| Client state | Zustand |
| Form | React Hook Form |
| Validation | Zod |
| Internationalization | i18next + react-i18next |
| Unit/component test | Vitest + React Testing Library |
| E2E test | Playwright |

### Backend

| Khu vực | Công nghệ |
|---|---|
| Runtime | Node.js |
| Framework | NestJS |
| HTTP adapter | Fastify |
| Ngôn ngữ | TypeScript |
| ORM | Prisma |
| Database | PostgreSQL |
| Message broker | RabbitMQ |
| Cache | Redis |
| Authentication | JWT |
| Password hashing | Argon2id |
| API documentation | OpenAPI/Swagger |

### Runtime và delivery

```text
Docker
Docker Compose
GitHub Actions
```

Kubernetes, Azure Container Apps và các nền tảng orchestration khác không
thuộc MVP.

## 3. Các service

### 3.1. API Gateway

API Gateway là cổng public duy nhất.

**Trách nhiệm:**

- Routing request đến service phù hợp.
- Xác thực JWT ở lớp gateway.
- Kiểm tra role cơ bản.
- CORS và rate limiting.
- Tạo và truyền `requestId`, `correlationId`.
- Chuyển tiếp `Accept-Language`.
- Chuẩn hóa response và error.
- Ẩn địa chỉ service nội bộ.

Gateway không chứa nghiệp vụ order, inventory hoặc truy cập database trực
tiếp.

### 3.2. Identity Service

**Sở hữu:**

- Đăng ký, đăng nhập, refresh và logout.
- Profile và đổi mật khẩu.
- Role `CUSTOMER` và `ADMIN`.
- Trạng thái tài khoản.

**Database:** `identity_db`

**API chính:**

```http
POST  /api/v1/auth/register
POST  /api/v1/auth/login
POST  /api/v1/auth/refresh
POST  /api/v1/auth/logout
GET   /api/v1/users/me
PATCH /api/v1/users/me
POST  /api/v1/users/me/change-password
```

Password phải được hash bằng Argon2id. Refresh token phải được lưu trong
HttpOnly cookie; không lưu refresh token trong `localStorage`.

### 3.3. Catalog Service

**Sở hữu:**

- Sản phẩm, danh mục và hình ảnh.
- Variant, size, màu và giá.
- Nội dung sản phẩm đa ngôn ngữ.
- Tồn kho đơn giản cho MVP.
- Review và trạng thái hiển thị sản phẩm.

**Database:** `catalog_db`

**API chính:**

```http
GET    /api/v1/products
GET    /api/v1/products/{id}
POST   /api/v1/products
PATCH  /api/v1/products/{id}
PATCH  /api/v1/products/{id}/status
GET    /api/v1/categories
GET    /api/v1/products/{id}/reviews
POST   /api/v1/products/{id}/reviews
```

Inventory chưa tách thành service riêng trong MVP. Khi checkout, Order
Service phải kiểm tra lại tồn kho tại Catalog Service.

### 3.4. Cart Service

**Sở hữu:**

- Active cart của customer.
- Cart item và số lượng.
- Giá snapshot tạm thời.
- Subtotal.

**Database:** `cart_db`

**API chính:**

```http
GET    /api/v1/cart
POST   /api/v1/cart/items
PATCH  /api/v1/cart/items/{itemId}
DELETE /api/v1/cart/items/{itemId}
DELETE /api/v1/cart
```

Giá trong cart chỉ là giá tạm thời. Giá và tồn kho phải được xác minh lại
trước khi tạo order.

### 3.5. Order Service

**Sở hữu:**

- Order và order item.
- Thông tin giao hàng.
- Product snapshot.
- Trạng thái và lịch sử trạng thái.
- Idempotency key.

**Database:** `order_db`

**API chính:**

```http
POST  /api/v1/orders
GET   /api/v1/orders
GET   /api/v1/orders/{id}
POST  /api/v1/orders/{id}/cancel
GET   /api/v1/admin/orders
PATCH /api/v1/admin/orders/{id}/status
```

**Trạng thái chính thức:**

```text
PENDING
    +--> SHIPPING --> COMPLETED
    |
    +--> CANCELLED
```

Customer chỉ được hủy order ở trạng thái `PENDING`. Admin được cập nhật
trạng thái theo quyền.

Request tạo order bắt buộc có header:

```http
Idempotency-Key: <unique-request-id>
```

Request lặp lại với cùng key phải trả về order đã tạo trước đó, không tạo
order thứ hai.

### 3.6. Notification Service

**Sở hữu:**

- In-app notification.
- Trạng thái đã đọc.
- Lịch sử gửi.
- Retry và dead-letter message.

**Database:** `notification_db`

**API chính:**

```http
GET   /api/v1/notifications
PATCH /api/v1/notifications/{id}/read
POST  /api/v1/notifications/read-all
```

Notification Service nhận event từ RabbitMQ. Lỗi notification không được
làm thất bại transaction tạo order.

## 4. Database

PostgreSQL là database chính thức. Local có thể chạy một PostgreSQL
container nhưng phải tách database hoặc schema:

```text
identity_db
catalog_db
cart_db
order_db
notification_db
```

Mỗi service dùng Prisma Migrate và chỉ có quyền truy cập database của mình.

### Quy tắc dữ liệu

- Tiền dùng integer theo đơn vị nhỏ nhất, không dùng `float` hoặc `double`.
- Email và số điện thoại có unique constraint.
- Order item lưu tên, SKU, size, màu, giá và số lượng tại thời điểm mua.
- Sản phẩm đã xuất hiện trong order không bị xóa cứng.
- Không dùng foreign key xuyên database service.
- Tồn kho phải được kiểm tra sát thời điểm checkout.

## 5. Thiết kế đa ngôn ngữ

Hệ thống chỉ hỗ trợ:

```text
vi - Tiếng Việt
en - English
```

### Frontend

Translation UI đặt trong:

```text
apps/web/src/shared/i18n/locales/vi.json
apps/web/src/shared/i18n/locales/en.json
```

Chỉ sử dụng `i18next` và `react-i18next`.

### Nội dung sản phẩm

Catalog Service dùng bảng translation:

```text
product_translations
- product_id
- locale
- name
- description
- slug
```

Không dùng thiết kế cố định `nameVi`, `nameEn`, `descriptionVi`,
`descriptionEn`.

### Request và error

Frontend gửi:

```http
Accept-Language: vi
```

Locale mặc định là `vi`.

Backend trả error code và message key, không trả câu thông báo cố định:

```json
{
  "code": "INSUFFICIENT_STOCK",
  "messageKey": "order.insufficientStock"
}
```

Frontend chịu trách nhiệm dịch `messageKey`.

## 6. Giao tiếp giữa service

### REST

Dùng REST cho:

- Login và register.
- Lấy sản phẩm.
- Thao tác cart.
- Checkout.
- Xem order.
- Admin cập nhật order.

### RabbitMQ

Các event chính:

```text
USER_REGISTERED
ORDER_CREATED
ORDER_STATUS_CHANGED
REVIEW_CREATED
REVIEW_APPROVED
```

Event phải có envelope:

```json
{
  "eventId": "uuid",
  "eventType": "ORDER_CREATED",
  "eventVersion": 1,
  "occurredAt": "ISO-8601",
  "correlationId": "uuid",
  "payload": {}
}
```

Event không chứa câu thông báo đã dịch. Event chỉ chứa message key,
parameters và locale nếu notification cần dùng.

## 7. Luồng checkout

```text
Customer
  -> React Frontend
  -> API Gateway
  -> Order Service
       -> Cart Service: lấy cart
       -> Catalog Service: kiểm tra giá và tồn kho
       -> Order Service: tạo PENDING order và lưu snapshot
       -> RabbitMQ: publish ORDER_CREATED
       -> Cart Service: xóa hoặc đóng active cart
       -> Frontend: hiển thị kết quả
  -> Notification Service: gửi thông báo
```

Nếu thiếu tồn kho, toàn bộ request thất bại và không tạo order một phần.
Nếu request bị gửi lại với cùng `Idempotency-Key`, hệ thống trả order cũ.

## 8. Cấu trúc monorepo

```text
fashion-platform/
├── apps/
│   ├── web/
│   ├── gateway/
│   ├── identity-service/
│   ├── catalog-service/
│   ├── cart-service/
│   ├── order-service/
│   └── notification-service/
├── packages/
│   ├── api-contracts/
│   ├── event-contracts/
│   ├── shared-config/
│   ├── shared-logger/
│   └── eslint-config/
├── infra/
│   ├── docker/
│   ├── docker-compose.yml
│   └── database/
├── docs/
│   ├── architecture/
│   ├── api/
│   └── events/
├── package.json
└── pnpm-workspace.yaml
```

Quản lý workspace bằng `pnpm`. Shared packages chỉ chứa contract, event
schema, error code, logger và config. Không chia sẻ ORM entity, repository
hoặc business logic giữa các service.

## 9. Docker Compose

Các container chính thức:

```text
web
gateway
identity-service
catalog-service
cart-service
order-service
notification-service
postgres
redis
rabbitmq
```

Mỗi service phải có:

```text
Dockerfile
.env.example
health endpoint
database migration
OpenAPI documentation
README
```

## 10. Kiểm thử và CI

Pipeline GitHub Actions tối thiểu:

```text
npm/pnpm install
lint
typecheck
unit tests
integration tests
frontend build
service builds
Docker image build
```

Phân loại test:

| Loại | Công cụ |
|---|---|
| Frontend unit/component | Vitest + React Testing Library |
| Backend unit | Vitest |
| HTTP integration | Supertest |
| API collection | Postman/Newman |
| End-to-end | Playwright |

## 11. Phạm vi MVP

### Customer

- Đăng ký, đăng nhập và đăng xuất.
- Chuyển đổi tiếng Việt/tiếng Anh.
- Xem, tìm kiếm và lọc sản phẩm.
- Xem chi tiết, chọn variant và thêm vào cart.
- Sửa, xóa cart item và checkout.
- Xem lịch sử order.
- Hủy order `PENDING`.
- Nhận notification.
- Đánh giá sau khi order `COMPLETED`.

### Admin

- Đăng nhập admin.
- CRUD sản phẩm, variant và stock.
- Ẩn hoặc ngừng bán sản phẩm.
- Xem và cập nhật trạng thái order.
- Tra cứu customer.
- Duyệt hoặc ẩn review.
- Xem thống kê order cơ bản.

### Không thuộc MVP

- Thanh toán trực tuyến.
- Tích hợp đơn vị vận chuyển thật.
- Coupon và promotion.
- Hoàn tiền.
- Social login.
- Mobile application.
- Recommendation engine.
- Multi-warehouse inventory.
- OpenSearch.
- Kubernetes.

## 12. Các phương án bị loại bỏ

Đồ án không sử dụng các phương án sau:

```text
Spring Boot cho backend chính
Express độc lập thay cho NestJS
MongoDB hoặc MySQL làm database chính
GraphQL
Kubernetes trong MVP
Inventory Service riêng trong MVP
Payment Service trong MVP
Shipping Service trong MVP
OpenSearch trong MVP
Frontend gọi trực tiếp từng service
Refresh token trong localStorage
```

## 13. Tiêu chí hoàn thành kiến trúc

Kiến trúc được xem là triển khai đúng khi:

1. Frontend chỉ truy cập backend qua Gateway.
2. Các service chạy độc lập bằng Docker Compose.
3. Mỗi service có database hoặc schema sở hữu riêng.
4. API có OpenAPI contract.
5. Event có version và correlation ID.
6. Checkout chống tạo order trùng.
7. Order lưu product snapshot.
8. UI, product data và notification hỗ trợ `vi` và `en`.
9. Notification lỗi không làm mất order.
10. CI chạy được lint, typecheck, test và build.
