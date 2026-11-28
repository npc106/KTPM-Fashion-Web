# KTPM-Fashion-Web

## Fashion House - Multi-language E-Commerce Microservices MVP

The project contains a React 19 + TypeScript storefront and a Node.js + Express + TypeScript backend implementing the 5 logical microservices (`identity_service`, `catalog_service`, `cart_service`, `order_service`, `notification_service`) following the **Database per Service** pattern in PostgreSQL.

### Implemented Features (Đề tài 2)
1. **Đăng ký / Đăng nhập (`identity_service`)**: Customer registration, login, session restore, and Admin account management.
2. **Quản lý sản phẩm (`catalog_service`)**: Bilingual VI/EN product catalog, variant/stock management, Admin product CRUD and status toggling (`ACTIVE` / `INACTIVE`).
3. **Tìm kiếm và lọc sản phẩm (`catalog_service`)**: Combined search by keyword, price range, size, color, category, and sorting.
4. **Giỏ hàng (`cart_service`)**: Persistent per-customer cart in PostgreSQL (`cart_service.carts` & `cart_service.cart_items`), quantity adjustments, and subtotal calculation.
5. **Đặt hàng (`order_service`)**: Checkout with shipping validation, `Idempotency-Key` protection, stock verification/deduction, and `order_items` snapshot storage.
6. **Quản lý đơn hàng (`order_service`)**: Customer order history, `PENDING` order cancellation, and Admin state machine transitions (`PENDING -> SHIPPING -> COMPLETED / CANCELLED`) with revenue statistics.
7. **Đánh giá sản phẩm (`catalog_service`)**: 1–5 star ratings and comments stored in `catalog_service.reviews`, verified against `COMPLETED` orders (`FR-05`), plus Admin review moderation (`VISIBLE` / `HIDDEN`).
8. **Hỗ trợ Việt / Anh (`i18n` + bilingual schema)**: Instant VI/EN switching across Customer and Admin interfaces and bilingual notifications (`notification_service`).

### Chạy dự án trên máy local

**Yêu cầu**
- Node.js bản LTS (đã kiểm tra với Node 24) và npm.
- Docker Desktop: chỉ cần khi muốn dùng PostgreSQL. Không có Docker thì backend vẫn chạy và lưu dữ liệu vào `server/data/*.json`.

**1. Cài thư viện** (chỉ cần làm một lần)

```powershell
npm install
```

**2. Tạo file `.env`** (chỉ cần làm một lần, nếu chưa có)

```powershell
Copy-Item .env.example .env
```

`DATABASE_URL` trong `.env` trỏ tới PostgreSQL ở cổng 5432. Nếu PostgreSQL không chạy, backend tự chuyển sang lưu JSON và ghi cảnh báo trong log. Đây là hành vi bình thường.

**3. (Tùy chọn) Bật PostgreSQL bằng Docker**

```powershell
docker compose up -d identity-db
docker compose ps
```

Chờ đến khi cột `STATUS` hiện `healthy`. Khi backend khởi động, nó tự tạo schema, 12 sản phẩm mẫu và các tài khoản mặc định.

**4. Chạy frontend và backend**

Cách nhanh nhất, một lệnh chạy cả hai:

```powershell
npm run dev:all
```

- Frontend: http://localhost:5173
- Backend API: http://localhost:3001 (kiểm tra bằng `http://localhost:3001/api/health`)

Hoặc chạy hai terminal riêng:

```powershell
# Terminal 1: backend (cổng 3001)
npm run dev:server

# Terminal 2: frontend (cổng 5173)
npm run dev
```

Nếu chỉ chạy `npm run dev` mà không chạy backend, terminal của Vite sẽ báo `http proxy error ... ECONNREFUSED`. Chạy thêm `npm run dev:server` là hết lỗi.

**Tài khoản có sẵn**

| Vai trò | Email | Mật khẩu |
| :--- | :--- | :--- |
| Quản trị viên (ADMIN) | `admin@fashionhouse.local` | `Admin123!` |
| Khách hàng (CUSTOMER) | `customer@fashionhouse.local` | `Customer123!` |

Khách hàng có sẵn đơn `#DH0001` đã hoàn tất, dùng để thử đánh giá sản phẩm. Tài khoản admin vào trang quản trị sản phẩm và đơn hàng.

Khách chưa đăng nhập có thể xem và tìm kiếm sản phẩm. Khi bấm thêm vào giỏ, đặt hàng, đánh giá hoặc xem đơn hàng, hệ thống sẽ mở form đăng nhập.

**Biến môi trường** (đặt trong `.env`)

| Biến | Ý nghĩa | Mặc định |
| :--- | :--- | :--- |
| `PORT` | Cổng backend | `3001` |
| `CLIENT_ORIGIN` | Địa chỉ frontend được phép gọi API | `http://localhost:5173` |
| `DATABASE_URL` | Chuỗi kết nối PostgreSQL | xem `.env.example` |
| `AUTH_SECRET` | Khóa ký token đăng nhập | đổi trước khi dùng thật |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_PHONE` | Tài khoản admin seed sẵn | `admin@fashionhouse.local` / `Admin123!` / `0900000000` |
| `CUSTOMER_EMAIL`, `CUSTOMER_PASSWORD`, `CUSTOMER_PHONE` | Tài khoản khách seed sẵn | `customer@fashionhouse.local` / `Customer123!` / `0999888777` |

Lưu ý: Vite proxy `/api` và `/uploads` tới `http://localhost:3001` (xem `vite.config.ts`). Nếu đổi `PORT`, phải sửa cả proxy này.

**Các lệnh khác**

| Lệnh | Tác dụng |
| :--- | :--- |
| `npm run build` | Kiểm tra kiểu và build frontend, backend |
| `docker compose stop` | Tắt PostgreSQL, giữ nguyên dữ liệu |
| `docker compose down -v` | Tắt PostgreSQL và **xóa toàn bộ dữ liệu** (tài khoản, đơn hàng) |

**Tải ảnh sản phẩm**

Admin có thể tải ảnh JPEG, PNG hoặc WebP (tối đa 5 MB) khi thêm hoặc sửa sản phẩm. Ảnh được lưu vào `server/uploads/`, thư mục này không được đưa lên git. Ảnh sản phẩm mẫu nằm trong `public/images/products/` (xem `CREDITS.md` ở đó để biết giấy phép).

**Xử lý lỗi thường gặp**

- `ECONNREFUSED` trong terminal Vite: backend chưa chạy, chạy `npm run dev:server`.
- Cổng 3001 hoặc 5173 đã bị chiếm: tắt tiến trình đang dùng cổng đó.
- `docker compose` báo lỗi kết nối: mở Docker Desktop trước.
- Ảnh sản phẩm không hiện sau khi đổi cấu hình: tắt và chạy lại `npm run dev:all`.
- Log có dòng `Using local JSON storage fallback`: PostgreSQL chưa bật, dữ liệu đang lưu trong file JSON.

The backend endpoints currently include:

```text
POST /api/auth/register
POST /api/auth/login
GET  /api/auth/me
GET  /api/admin/stats
GET  /api/admin/users
PATCH /api/admin/users/:id/status
```

The storefront currently mocks:

- Reference-style product listing with left-side filters.
- Product search and category filtering.
- Product detail screen with size, color and quantity controls.
- Add-to-bag, cart summary, quantity changes and subtotal calculation.
- Customer order cards and an admin order-summary preview.
- Vietnamese/English labels for the shopping flow.

### Frontend structure

```text
src/
├── features/
│   └── auth/
│       ├── auth.api.ts         # User Service HTTP client
│       ├── auth.types.ts       # Request/session/error contracts
│       └── auth.validation.ts  # Client-side validation only
│   └── catalog/
│       ├── CatalogPage.tsx     # Storefront, product details and cart preview
│       └── catalog.mock.ts     # Typed product data used until Product Service exists
├── i18n.ts                     # Vietnamese/English UI translations
├── App.tsx                     # Login-to-storefront composition
├── main.tsx
└── styles.css
```

### Database

The complete logical PostgreSQL schema for the five services is in
[`database/schema.sql`](./database/schema.sql). The Identity Service migration
used by Docker is [`database/identity-schema.sql`](./database/identity-schema.sql).
The Identity Service now stores accounts in PostgreSQL. The `identity_service.users`
table is the only owner of identity data; Catalog, Cart, Order and Notification
use their own schemas and reference users by UUID only.

The implementation and test plan are documented in
[`CHUONG-IV-TRIEN-KHAI.md`](./CHUONG-IV-TRIEN-KHAI.md).

Hướng dẫn cài đặt đầy đủ cho máy mới nằm tại
[SETUP-MAY-MOI.md](./SETUP-MAY-MOI.md).

The mock catalog is intentionally isolated in `src/features/catalog`. Replace
the `mockProducts` import with a Product Service adapter when the API contract
is ready. Keep the current `MockProduct` shape aligned with the eventual
`GET /api/products` response, including localized names/descriptions, variants,
price and inventory. Cart state should then move from component state into a
Cart Service client or an application-level store.
