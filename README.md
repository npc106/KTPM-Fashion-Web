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

### Run locally

```powershell
npm install
npm run dev
```

In a second terminal:

```powershell
npm run dev:server
```

To start the PostgreSQL database first:

```powershell
docker compose up -d identity-db
Copy-Item .env.example .env
npm run dev:server
```

Open the URL printed by Vite. The development administrator account is:

```text
Email:    admin@fashionhouse.local
Password: Admin123!
```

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
