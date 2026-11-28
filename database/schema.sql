-- Fashion House - PostgreSQL logical schema
-- Chương III: Database per Service. Run each schema with the service owner.

CREATE SCHEMA IF NOT EXISTS identity_service;
CREATE SCHEMA IF NOT EXISTS catalog_service;
CREATE SCHEMA IF NOT EXISTS cart_service;
CREATE SCHEMA IF NOT EXISTS order_service;
CREATE SCHEMA IF NOT EXISTS notification_service;

CREATE TABLE IF NOT EXISTS identity_service.users (
  id UUID PRIMARY KEY,
  full_name VARCHAR(50) NOT NULL,
  email VARCHAR(254) NOT NULL UNIQUE,
  phone VARCHAR(20) NOT NULL UNIQUE CHECK (phone ~ '^\+?[0-9]{8,15}$'),
  password_hash TEXT NOT NULL,
  role VARCHAR(10) NOT NULL CHECK (role IN ('CUSTOMER', 'ADMIN')),
  status VARCHAR(10) NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE', 'SUSPENDED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS catalog_service.products (
  id UUID PRIMARY KEY,
  name_vi VARCHAR(160) NOT NULL,
  name_en VARCHAR(160) NOT NULL,
  description_vi TEXT NOT NULL DEFAULT '',
  description_en TEXT NOT NULL DEFAULT '',
  category VARCHAR(30) NOT NULL DEFAULT 'CLOTHING'
    CHECK (category IN ('NEW', 'CLOTHING', 'ACCESSORIES')),
  category_id UUID,
  price BIGINT NOT NULL CHECK (price >= 0),
  images JSONB NOT NULL DEFAULT '[]'::jsonb,
  status VARCHAR(10) NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE', 'INACTIVE')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS catalog_service.product_variants (
  id UUID PRIMARY KEY,
  product_id UUID NOT NULL REFERENCES catalog_service.products(id) ON DELETE CASCADE,
  size VARCHAR(20) NOT NULL,
  color VARCHAR(50) NOT NULL,
  stock_quantity INTEGER NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
  UNIQUE (product_id, size, color)
);

CREATE TABLE IF NOT EXISTS catalog_service.reviews (
  id UUID PRIMARY KEY,
  product_id UUID NOT NULL REFERENCES catalog_service.products(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL,
  customer_name_snapshot VARCHAR(100) NOT NULL DEFAULT '',
  order_id UUID NOT NULL,
  rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT NOT NULL DEFAULT '',
  status VARCHAR(10) NOT NULL DEFAULT 'VISIBLE'
    CHECK (status IN ('VISIBLE', 'HIDDEN', 'PENDING')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS cart_service.carts (
  id UUID PRIMARY KEY,
  customer_id UUID NOT NULL UNIQUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS cart_service.cart_items (
  id UUID PRIMARY KEY,
  cart_id UUID NOT NULL REFERENCES cart_service.carts(id) ON DELETE CASCADE,
  product_id UUID NOT NULL,
  variant_id UUID NOT NULL,
  product_name_snapshot VARCHAR(160) NOT NULL,
  size VARCHAR(20) NOT NULL,
  color VARCHAR(50) NOT NULL,
  unit_price BIGINT NOT NULL CHECK (unit_price >= 0),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  UNIQUE (cart_id, variant_id)
);

CREATE TABLE IF NOT EXISTS order_service.orders (
  id UUID PRIMARY KEY,
  order_code VARCHAR(20) NOT NULL DEFAULT '',
  customer_id UUID NOT NULL,
  receiver_name VARCHAR(100) NOT NULL,
  receiver_phone VARCHAR(20) NOT NULL CHECK (receiver_phone ~ '^\+?[0-9]{8,15}$'),
  shipping_address TEXT NOT NULL,
  subtotal BIGINT NOT NULL CHECK (subtotal >= 0),
  status VARCHAR(10) NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'SHIPPING', 'COMPLETED', 'CANCELLED')),
  idempotency_key VARCHAR(120) UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  cancelled_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS order_service.order_items (
  id UUID PRIMARY KEY,
  order_id UUID NOT NULL REFERENCES order_service.orders(id) ON DELETE CASCADE,
  product_id UUID NOT NULL,
  variant_id UUID NOT NULL,
  product_name_snapshot VARCHAR(160) NOT NULL,
  size VARCHAR(20) NOT NULL,
  color VARCHAR(50) NOT NULL,
  unit_price BIGINT NOT NULL CHECK (unit_price >= 0),
  quantity INTEGER NOT NULL CHECK (quantity > 0)
);

CREATE TABLE IF NOT EXISTS notification_service.notifications (
  id UUID PRIMARY KEY,
  recipient_id UUID NOT NULL,
  event_type VARCHAR(80) NOT NULL,
  title_vi VARCHAR(200) NOT NULL,
  title_en VARCHAR(200) NOT NULL,
  message_vi TEXT NOT NULL,
  message_en TEXT NOT NULL,
  read_at TIMESTAMPTZ,
  delivery_status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
    CHECK (delivery_status IN ('PENDING', 'SENT', 'FAILED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
