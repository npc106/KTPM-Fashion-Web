import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { isPostgresConnected, pool } from "./store.js";

export type ProductCategory = "NEW" | "CLOTHING" | "ACCESSORIES";
export type ProductStatus = "ACTIVE" | "INACTIVE";
export type ReviewStatus = "VISIBLE" | "HIDDEN" | "PENDING";

export interface ProductVariant {
  id: string;
  productId: string;
  size: string;
  color: string;
  stockQuantity: number;
}

export interface CatalogProduct {
  id: string;
  category: ProductCategory;
  name: { vi: string; en: string };
  description: { vi: string; en: string };
  price: number;
  image: string;
  images: string[];
  colors: string[];
  sizes: string[];
  variants: ProductVariant[];
  status: ProductStatus;
  totalStock: number;
  averageRating: number;
  reviewCount: number;
  createdAt: string;
}

export interface ProductReview {
  id: string;
  productId: string;
  productName?: { vi: string; en: string };
  customerId: string;
  customerName: string;
  orderId: string;
  rating: number;
  comment: string;
  status: ReviewStatus;
  createdAt: string;
}

interface ProductRow {
  id: string;
  name_vi: string;
  name_en: string;
  description_vi: string;
  description_en: string;
  category: ProductCategory;
  price: string | number;
  images: string[] | string;
  status: ProductStatus;
  created_at: Date;
}

interface VariantRow {
  id: string;
  product_id: string;
  size: string;
  color: string;
  stock_quantity: number;
}

interface ReviewRow {
  id: string;
  product_id: string;
  name_vi?: string;
  name_en?: string;
  customer_id: string;
  customer_name_snapshot: string;
  order_id: string;
  rating: number;
  comment: string;
  status: ReviewStatus;
  created_at: Date;
}

const DATA_DIR = path.resolve(process.cwd(), "server", "data");
const CATALOG_JSON_PATH = path.join(DATA_DIR, "catalog.json");

interface LocalCatalogStore {
  products: CatalogProduct[];
  reviews: ProductReview[];
}

const SEED_PRODUCTS: Array<{
  id: string;
  category: ProductCategory;
  nameVi: string;
  nameEn: string;
  descriptionVi: string;
  descriptionEn: string;
  price: number;
  image: string;
  colors: string[];
  sizes: string[];
}> = [
  {
    id: "11111111-1111-4111-8111-111111111101",
    category: "CLOTHING",
    nameVi: "Bộ linen thanh lịch",
    nameEn: "Refined linen set",
    descriptionVi:
      "Thiết kế thoáng nhẹ cho những ngày cần một vẻ ngoài chỉn chu.",
    descriptionEn:
      "A lightweight, polished set for days that call for effortless elegance.",
    price: 890000,
    image:
      "https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=900&q=85",
    colors: ["Đen", "Be"],
    sizes: ["S", "M", "L"],
  },
  {
    id: "11111111-1111-4111-8111-111111111102",
    category: "NEW",
    nameVi: "Áo lụa cổ đổ",
    nameEn: "Cowl neck silk blouse",
    descriptionVi:
      "Chất liệu mềm rủ, dễ kết hợp cho cả ngày làm việc và buổi tối.",
    descriptionEn:
      "A fluid silhouette that moves from workday to evening with ease.",
    price: 589000,
    image:
      "https://images.unsplash.com/photo-1551488831-00ddcb6c6bd3?auto=format&fit=crop&w=900&q=85",
    colors: ["Trắng", "Xanh navy", "Be"],
    sizes: ["S", "M", "L", "XL"],
  },
  {
    id: "11111111-1111-4111-8111-111111111103",
    category: "CLOTHING",
    nameVi: "Blazer dáng chuẩn",
    nameEn: "Tailored everyday blazer",
    descriptionVi:
      "Đường cắt gọn gàng, tạo lớp layer hoàn hảo cho tủ đồ hiện đại.",
    descriptionEn:
      "A clean cut that adds the perfect layer to a modern wardrobe.",
    price: 1250000,
    image:
      "https://images.unsplash.com/photo-1591369822096-ffd140ec948f?auto=format&fit=crop&w=900&q=85",
    colors: ["Đen", "Be"],
    sizes: ["S", "M", "L"],
  },
  {
    id: "11111111-1111-4111-8111-111111111104",
    category: "ACCESSORIES",
    nameVi: "Túi da Everyday",
    nameEn: "Everyday leather bag",
    descriptionVi:
      "Ngăn chứa tiện dụng với phom dáng tối giản, bền đẹp theo thời gian.",
    descriptionEn:
      "A practical interior and timeless shape made for everyday movement.",
    price: 990000,
    image:
      "https://images.unsplash.com/photo-1548036328-c9fa89d128fa?auto=format&fit=crop&w=900&q=85",
    colors: ["Đen", "Be"],
    sizes: ["ONE SIZE"],
  },
  {
    id: "11111111-1111-4111-8111-111111111105",
    category: "NEW",
    nameVi: "Quần suông cạp cao",
    nameEn: "High-waist wide-leg trousers",
    descriptionVi: "Phom quần tôn dáng với chất vải đứng vừa đủ và thoải mái.",
    descriptionEn:
      "A flattering silhouette with just the right amount of structure.",
    price: 549000,
    image:
      "https://images.unsplash.com/photo-1506629905607-d9d6adf5cda4?auto=format&fit=crop&w=900&q=85",
    colors: ["Xanh navy", "Be", "Rêu"],
    sizes: ["S", "M", "L", "XL"],
  },
  {
    id: "11111111-1111-4111-8111-111111111106",
    category: "ACCESSORIES",
    nameVi: "Khuyên tai Halo",
    nameEn: "Halo gold hoops",
    descriptionVi: "Điểm nhấn nhỏ cho diện mạo hàng ngày, nhẹ và dễ đeo.",
    descriptionEn: "A lightweight everyday accent that completes any look.",
    price: 280000,
    image:
      "https://images.unsplash.com/photo-1535632066927-ab7c9ab60908?auto=format&fit=crop&w=900&q=85",
    colors: ["Be"],
    sizes: ["ONE SIZE"],
  },
  {
    id: "11111111-1111-4111-8111-111111111107",
    category: "CLOTHING",
    nameVi: "Áo thun cotton basic",
    nameEn: "Essential cotton tee",
    descriptionVi:
      "Chất liệu cotton 100% mềm mịn, phom regular dễ phối với mọi trang phục hàng ngày.",
    descriptionEn:
      "100% combed cotton with a relaxed regular fit for effortless daily styling.",
    price: 299000,
    image:
      "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=900&q=85",
    colors: ["Đen", "Trắng", "Xanh navy", "Be"],
    sizes: ["S", "M", "L", "XL"],
  },
  {
    id: "11111111-1111-4111-8111-111111111108",
    category: "CLOTHING",
    nameVi: "Áo sơ mi linen tay dài",
    nameEn: "Long-sleeve linen shirt",
    descriptionVi:
      "Phom sơ mi thanh lịch thoáng mát, thích hợp mặc đi làm hoặc dạo phố cuối tuần.",
    descriptionEn:
      "Breathable woven linen shirt designed for both office comfort and weekend outings.",
    price: 429000,
    image:
      "https://images.unsplash.com/photo-1596755094514-f87e34085b2c?auto=format&fit=crop&w=900&q=85",
    colors: ["Trắng", "Be", "Rêu"],
    sizes: ["S", "M", "L", "XL"],
  },
  {
    id: "11111111-1111-4111-8111-111111111109",
    category: "ACCESSORIES",
    nameVi: "Túi tote vải canvas",
    nameEn: "Minimalist canvas tote",
    descriptionVi:
      "Túi canvas dày dặn đựng vừa laptop 15 inch, quai đeo chắc chắn và tiện lợi.",
    descriptionEn:
      "Heavyweight canvas tote that fits a 15-inch laptop with reinforced shoulder straps.",
    price: 259000,
    image:
      "https://images.unsplash.com/photo-1544816155-12df9643f363?auto=format&fit=crop&w=900&q=85",
    colors: ["Be", "Đen", "Rêu"],
    sizes: ["ONE SIZE"],
  },
  {
    id: "11111111-1111-4111-8111-111111111110",
    category: "CLOTHING",
    nameVi: "Quần short kaki",
    nameEn: "Tailored chino shorts",
    descriptionVi:
      "Quần short kaki phom đứng trẻ trung, chất vải co giãn nhẹ tạo sự thoải mái tối đa.",
    descriptionEn:
      "Clean-cut chino shorts crafted from stretch cotton twill for all-day movement.",
    price: 349000,
    image:
      "https://images.unsplash.com/photo-1591195853828-11db59a44f6b?auto=format&fit=crop&w=900&q=85",
    colors: ["Be", "Đen", "Xanh navy", "Rêu"],
    sizes: ["S", "M", "L", "XL"],
  },
  {
    id: "11111111-1111-4111-8111-111111111111",
    category: "NEW",
    nameVi: "Áo khoác bomber nhẹ",
    nameEn: "Lightweight bomber jacket",
    descriptionVi:
      "Áo khoác bomber 2 lớp chống gió nhẹ, khóa kéo kim loại cao cấp và bo viền gọn gàng.",
    descriptionEn:
      "Two-layer wind-resistant bomber jacket with ribbed trims and sleek metal hardware.",
    price: 589000,
    image:
      "https://images.unsplash.com/photo-1551028719-00167b16eac5?auto=format&fit=crop&w=900&q=85",
    colors: ["Đen", "Rêu", "Xanh navy"],
    sizes: ["M", "L", "XL"],
  },
  {
    id: "11111111-1111-4111-8111-111111111112",
    category: "ACCESSORIES",
    nameVi: "Khăn choàng lụa họa tiết",
    nameEn: "Printed silk scarf",
    descriptionVi:
      "Khăn lụa satin mềm mượt có thể quàng cổ, buộc tóc hoặc trang trí túi xách.",
    descriptionEn:
      "Lustrous satin silk scarf versatile enough for neck styling, hair, or bag accenting.",
    price: 245000,
    image:
      "https://images.unsplash.com/photo-1601924994987-69e26d50dc26?auto=format&fit=crop&w=900&q=85",
    colors: ["Be", "Trắng", "Xanh navy"],
    sizes: ["ONE SIZE"],
  },
];

const SAMPLE_REVIEWS: ProductReview[] = [
  {
    id: "22222222-2222-4222-8222-222222222201",
    productId: "11111111-1111-4111-8111-111111111101",
    productName: { vi: "Bộ linen thanh lịch", en: "Refined linen set" },
    customerId: "00000000-0000-4000-8000-000000000001",
    customerName: "Nguyễn Minh Anh",
    orderId: "33333333-3333-4333-8333-333333333301",
    rating: 5,
    comment:
      "Vải linen rất mát và đứng phom, đường may tỉ mỉ. Mình mặc size M rất vừa vặn!",
    status: "VISIBLE",
    createdAt: new Date(Date.now() - 86400000 * 3).toISOString(),
  },
  {
    id: "22222222-2222-4222-8222-222222222202",
    productId: "11111111-1111-4111-8111-111111111102",
    productName: { vi: "Áo lụa cổ đổ", en: "Cowl neck silk blouse" },
    customerId: "00000000-0000-4000-8000-000000000002",
    customerName: "Trần Thu Hà",
    orderId: "33333333-3333-4333-8333-333333333302",
    rating: 5,
    comment: "Áo lụa mềm mịn, mặc đi làm cực kỳ sang. Giao hàng nhanh.",
    status: "VISIBLE",
    createdAt: new Date(Date.now() - 86400000 * 2).toISOString(),
  },
  {
    id: "22222222-2222-4222-8222-222222222203",
    productId: "11111111-1111-4111-8111-111111111105",
    productName: { vi: "Quần suông cạp cao", en: "High-waist wide-leg trousers" },
    customerId: "00000000-0000-4000-8000-000000000003",
    customerName: "Lê Hoàng Nam",
    orderId: "33333333-3333-4333-8333-333333333303",
    rating: 4,
    comment: "Quần lên dáng chuẩn, chất vải dày dặn vừa phải.",
    status: "VISIBLE",
    createdAt: new Date(Date.now() - 86400000).toISOString(),
  },
];

function readLocalCatalog(): LocalCatalogStore {
  try {
    if (existsSync(CATALOG_JSON_PATH)) {
      const parsed = JSON.parse(
        readFileSync(CATALOG_JSON_PATH, "utf8"),
      ) as LocalCatalogStore;
      if (parsed.products.length < SEED_PRODUCTS.length) {
        for (const item of SEED_PRODUCTS) {
          if (!parsed.products.some((p) => p.id === item.id)) {
            const variants: ProductVariant[] = [];
            for (const size of item.sizes) {
              for (const color of item.colors) {
                variants.push({
                  id: randomUUID(),
                  productId: item.id,
                  size,
                  color,
                  stockQuantity: 25,
                });
              }
            }
            parsed.products.push({
              id: item.id,
              category: item.category,
              name: { vi: item.nameVi, en: item.nameEn },
              description: { vi: item.descriptionVi, en: item.descriptionEn },
              price: item.price,
              image: item.image,
              images: [item.image],
              colors: item.colors,
              sizes: item.sizes,
              variants,
              status: "ACTIVE",
              totalStock: variants.reduce((s, v) => s + v.stockQuantity, 0),
              averageRating: 5,
              reviewCount: 0,
              createdAt: new Date().toISOString(),
            });
          }
        }
        writeLocalCatalog(parsed);
      }
      return parsed;
    }
  } catch {
    // ignore
  }
  const products: CatalogProduct[] = SEED_PRODUCTS.map((item) => {
    const variants: ProductVariant[] = [];
    for (const size of item.sizes) {
      for (const color of item.colors) {
        variants.push({
          id: randomUUID(),
          productId: item.id,
          size,
          color,
          stockQuantity: 25,
        });
      }
    }
    return {
      id: item.id,
      category: item.category,
      name: { vi: item.nameVi, en: item.nameEn },
      description: { vi: item.descriptionVi, en: item.descriptionEn },
      price: item.price,
      image: item.image,
      images: [item.image],
      colors: item.colors,
      sizes: item.sizes,
      variants,
      status: "ACTIVE",
      totalStock: variants.reduce((s, v) => s + v.stockQuantity, 0),
      averageRating: 5,
      reviewCount: 1,
      createdAt: new Date().toISOString(),
    };
  });
  const store: LocalCatalogStore = {
    products,
    reviews: [...SAMPLE_REVIEWS],
  };
  writeLocalCatalog(store);
  return store;
}

function writeLocalCatalog(store: LocalCatalogStore): void {
  mkdirSync(DATA_DIR, { recursive: true });
  writeFileSync(CATALOG_JSON_PATH, JSON.stringify(store, null, 2), "utf8");
}

function enrichLocalProducts(store: LocalCatalogStore): CatalogProduct[] {
  return store.products.map((p) => {
    const visibleRevs = store.reviews.filter(
      (r) => r.productId === p.id && r.status === "VISIBLE",
    );
    const avg =
      visibleRevs.length > 0
        ? Number(
            (
              visibleRevs.reduce((s, r) => s + r.rating, 0) / visibleRevs.length
            ).toFixed(1),
          )
        : 0;
    const totalStock = p.variants.reduce((s, v) => s + v.stockQuantity, 0);
    return {
      ...p,
      totalStock,
      averageRating: avg,
      reviewCount: visibleRevs.length,
    };
  });
}

export async function ensureCatalogSchemaAndSeed(): Promise<void> {
  if (!isPostgresConnected) {
    readLocalCatalog();
    return;
  }

  await pool.query(`
    CREATE SCHEMA IF NOT EXISTS catalog_service;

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

    ALTER TABLE catalog_service.products
      ADD COLUMN IF NOT EXISTS category VARCHAR(30) NOT NULL DEFAULT 'CLOTHING';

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

    ALTER TABLE catalog_service.reviews
      ADD COLUMN IF NOT EXISTS customer_name_snapshot VARCHAR(100) NOT NULL DEFAULT '';
  `);

  // Always ensure all 12 seed products exist in the catalog
  for (const item of SEED_PRODUCTS) {
    const inserted = await pool.query(
      `INSERT INTO catalog_service.products
        (id, name_vi, name_en, description_vi, description_en, category, price, images, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, 'ACTIVE')
       ON CONFLICT (id) DO NOTHING
       RETURNING id`,
      [
        item.id,
        item.nameVi,
        item.nameEn,
        item.descriptionVi,
        item.descriptionEn,
        item.category,
        item.price,
        JSON.stringify([item.image]),
      ],
    );

    if ((inserted.rowCount ?? 0) > 0) {
      for (const size of item.sizes) {
        for (const color of item.colors) {
          await pool.query(
            `INSERT INTO catalog_service.product_variants
              (id, product_id, size, color, stock_quantity)
             VALUES ($1, $2, $3, $4, 25)
             ON CONFLICT (product_id, size, color) DO NOTHING`,
            [randomUUID(), item.id, size, color],
          );
        }
      }
    }
  }

  for (const rev of SAMPLE_REVIEWS) {
    await pool.query(
      `INSERT INTO catalog_service.reviews
        (id, product_id, customer_id, customer_name_snapshot, order_id, rating, comment, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'VISIBLE')
       ON CONFLICT (id) DO NOTHING`,
      [
        rev.id,
        rev.productId,
        rev.customerId,
        rev.customerName,
        rev.orderId,
        rev.rating,
        rev.comment,
      ],
    );
  }
}

export async function listCatalogProducts(options?: {
  includeInactive?: boolean;
}): Promise<CatalogProduct[]> {
  const includeInactive = options?.includeInactive ?? false;
  if (!isPostgresConnected) {
    const store = readLocalCatalog();
    const enriched = enrichLocalProducts(store);
    return includeInactive
      ? enriched
      : enriched.filter((p) => p.status === "ACTIVE");
  }

  const productsResult = await pool.query<ProductRow>(
    `SELECT id, name_vi, name_en, description_vi, description_en, category, price, images, status, created_at
     FROM catalog_service.products
     ${includeInactive ? "" : "WHERE status = 'ACTIVE'"}
     ORDER BY created_at DESC`,
  );

  const variantsResult = await pool.query<VariantRow>(
    `SELECT id, product_id, size, color, stock_quantity
     FROM catalog_service.product_variants`,
  );

  const reviewStatsResult = await pool.query<{
    product_id: string;
    avg_rating: string;
    review_count: string;
  }>(
    `SELECT product_id,
            COALESCE(AVG(rating), 0)::numeric(10,1)::text AS avg_rating,
            COUNT(*)::text AS review_count
     FROM catalog_service.reviews
     WHERE status = 'VISIBLE'
     GROUP BY product_id`,
  );

  const variantsByProduct = new Map<string, ProductVariant[]>();
  for (const row of variantsResult.rows) {
    const list = variantsByProduct.get(row.product_id) ?? [];
    list.push({
      id: row.id,
      productId: row.product_id,
      size: row.size,
      color: row.color,
      stockQuantity: row.stock_quantity,
    });
    variantsByProduct.set(row.product_id, list);
  }

  const statsByProduct = new Map<string, { avg: number; count: number }>();
  for (const row of reviewStatsResult.rows) {
    statsByProduct.set(row.product_id, {
      avg: Number(row.avg_rating),
      count: Number(row.review_count),
    });
  }

  return productsResult.rows.map((row) => {
    const variants = variantsByProduct.get(row.id) ?? [];
    const sizes = Array.from(new Set(variants.map((v) => v.size)));
    const colors = Array.from(new Set(variants.map((v) => v.color)));
    const totalStock = variants.reduce((sum, v) => sum + v.stockQuantity, 0);
    const parsedImages: string[] = Array.isArray(row.images)
      ? row.images
      : typeof row.images === "string"
        ? (JSON.parse(row.images) as string[])
        : [];
    const stats = statsByProduct.get(row.id) ?? { avg: 0, count: 0 };

    return {
      id: row.id,
      category: row.category ?? "CLOTHING",
      name: { vi: row.name_vi, en: row.name_en },
      description: { vi: row.description_vi, en: row.description_en },
      price: Number(row.price),
      image:
        parsedImages[0] ??
        "https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=900&q=85",
      images: parsedImages,
      colors: colors.length > 0 ? colors : ["Đen"],
      sizes: sizes.length > 0 ? sizes : ["M"],
      variants,
      status: row.status,
      totalStock,
      averageRating: stats.avg,
      reviewCount: stats.count,
      createdAt: row.created_at.toISOString(),
    };
  });
}

export async function getCatalogProductById(
  productId: string,
): Promise<CatalogProduct | undefined> {
  const all = await listCatalogProducts({ includeInactive: true });
  return all.find((p) => p.id === productId);
}

export interface VariantInput {
  size: string;
  color: string;
  stockQuantity: number;
}

/**
 * Cleans admin-entered variants: trims labels, drops blank size/colour,
 * merges duplicate size+colour pairs (last one wins) and clamps stock to a
 * non-negative integer. Each size+colour pair is its own stock line.
 */
export function normalizeVariantInputs(
  variants: VariantInput[],
): VariantInput[] {
  const byKey = new Map<string, VariantInput>();
  for (const variant of variants) {
    const size = String(variant.size ?? "").trim();
    const color = String(variant.color ?? "").trim();
    if (!size || !color) continue;
    const stock = Number.isFinite(variant.stockQuantity)
      ? Math.max(0, Math.round(variant.stockQuantity))
      : 0;
    byKey.set(`${size}\u0000${color}`, { size, color, stockQuantity: stock });
  }
  return Array.from(byKey.values());
}

function deriveOptions(variants: VariantInput[]): {
  sizes: string[];
  colors: string[];
} {
  return {
    sizes: Array.from(new Set(variants.map((v) => v.size))),
    colors: Array.from(new Set(variants.map((v) => v.color))),
  };
}

export async function createCatalogProduct(input: {
  nameVi: string;
  nameEn: string;
  descriptionVi: string;
  descriptionEn: string;
  category: ProductCategory;
  price: number;
  image?: string;
  variants: VariantInput[];
}): Promise<CatalogProduct> {
  const id = randomUUID();
  const imageUrl =
    input.image?.trim() ||
    "https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=900&q=85";
  const variantInputs = normalizeVariantInputs(input.variants);
  if (variantInputs.length === 0) {
    throw new Error("At least one size/colour variant is required");
  }
  const { sizes, colors } = deriveOptions(variantInputs);

  if (!isPostgresConnected) {
    const store = readLocalCatalog();
    const variants: ProductVariant[] = variantInputs.map((v) => ({
      id: randomUUID(),
      productId: id,
      size: v.size,
      color: v.color,
      stockQuantity: v.stockQuantity,
    }));
    const created: CatalogProduct = {
      id,
      category: input.category,
      name: { vi: input.nameVi.trim(), en: input.nameEn.trim() },
      description: {
        vi: input.descriptionVi.trim(),
        en: input.descriptionEn.trim(),
      },
      price: Math.max(0, Math.round(input.price)),
      image: imageUrl,
      images: [imageUrl],
      colors,
      sizes,
      variants,
      status: "ACTIVE",
      totalStock: variants.reduce((s, v) => s + v.stockQuantity, 0),
      averageRating: 0,
      reviewCount: 0,
      createdAt: new Date().toISOString(),
    };
    store.products.unshift(created);
    writeLocalCatalog(store);
    return created;
  }

  await pool.query(
    `INSERT INTO catalog_service.products
      (id, name_vi, name_en, description_vi, description_en, category, price, images, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, 'ACTIVE')`,
    [
      id,
      input.nameVi.trim(),
      input.nameEn.trim(),
      input.descriptionVi.trim(),
      input.descriptionEn.trim(),
      input.category,
      Math.max(0, Math.round(input.price)),
      JSON.stringify([imageUrl]),
    ],
  );

  for (const v of variantInputs) {
    await pool.query(
      `INSERT INTO catalog_service.product_variants
        (id, product_id, size, color, stock_quantity)
       VALUES ($1, $2, $3, $4, $5)`,
      [randomUUID(), id, v.size, v.color, v.stockQuantity],
    );
  }

  const created = await getCatalogProductById(id);
  if (!created) throw new Error("Failed to load created product");
  return created;
}

export async function updateCatalogProduct(
  productId: string,
  input: {
    nameVi: string;
    nameEn: string;
    descriptionVi: string;
    descriptionEn: string;
    category: ProductCategory;
    price: number;
    image?: string;
    /** When omitted, existing variants and stock are left untouched. */
    variants?: VariantInput[];
  },
): Promise<CatalogProduct | undefined> {
  const variantInputs = input.variants
    ? normalizeVariantInputs(input.variants)
    : undefined;
  if (variantInputs && variantInputs.length === 0) {
    throw new Error("At least one size/colour variant is required");
  }

  if (!isPostgresConnected) {
    const store = readLocalCatalog();
    const target = store.products.find((p) => p.id === productId);
    if (!target) return undefined;
    target.name = { vi: input.nameVi.trim(), en: input.nameEn.trim() };
    target.description = {
      vi: input.descriptionVi.trim(),
      en: input.descriptionEn.trim(),
    };
    target.category = input.category;
    target.price = Math.max(0, Math.round(input.price));
    if (input.image?.trim()) {
      target.image = input.image.trim();
      target.images = [input.image.trim()];
    }
    if (variantInputs) {
      // Reuse ids of variants that still exist so references stay valid.
      const previousIds = new Map(
        target.variants.map((v) => [`${v.size}\u0000${v.color}`, v.id]),
      );
      target.variants = variantInputs.map((v) => ({
        id:
          previousIds.get(`${v.size}\u0000${v.color}`) ?? randomUUID(),
        productId,
        size: v.size,
        color: v.color,
        stockQuantity: v.stockQuantity,
      }));
      const { sizes, colors } = deriveOptions(variantInputs);
      target.sizes = sizes;
      target.colors = colors;
    }
    target.totalStock = target.variants.reduce(
      (s, v) => s + v.stockQuantity,
      0,
    );
    writeLocalCatalog(store);
    return getCatalogProductById(productId);
  }

  const existing = await getCatalogProductById(productId);
  if (!existing) return undefined;

  const imageUrl = input.image?.trim() || existing.image;
  await pool.query(
    `UPDATE catalog_service.products
     SET name_vi = $2,
         name_en = $3,
         description_vi = $4,
         description_en = $5,
         category = $6,
         price = $7,
         images = $8::jsonb,
         updated_at = now()
     WHERE id = $1`,
    [
      productId,
      input.nameVi.trim(),
      input.nameEn.trim(),
      input.descriptionVi.trim(),
      input.descriptionEn.trim(),
      input.category,
      Math.max(0, Math.round(input.price)),
      JSON.stringify([imageUrl]),
    ],
  );

  if (variantInputs) {
    // Drop only the size/colour lines the admin removed.
    await pool.query(
      `DELETE FROM catalog_service.product_variants pv
       WHERE pv.product_id = $1
         AND NOT EXISTS (
           SELECT 1 FROM unnest($2::text[], $3::text[]) AS k(size, color)
           WHERE k.size = pv.size AND k.color = pv.color
         )`,
      [
        productId,
        variantInputs.map((v) => v.size),
        variantInputs.map((v) => v.color),
      ],
    );
    // Upsert the rest so each line keeps its id and gets its own stock.
    for (const v of variantInputs) {
      await pool.query(
        `INSERT INTO catalog_service.product_variants
          (id, product_id, size, color, stock_quantity)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (product_id, size, color)
         DO UPDATE SET stock_quantity = EXCLUDED.stock_quantity`,
        [randomUUID(), productId, v.size, v.color, v.stockQuantity],
      );
    }
  }

  return getCatalogProductById(productId);
}

export async function updateCatalogProductStatus(
  productId: string,
  status: ProductStatus,
): Promise<CatalogProduct | undefined> {
  if (!isPostgresConnected) {
    const store = readLocalCatalog();
    const target = store.products.find((p) => p.id === productId);
    if (!target) return undefined;
    target.status = status;
    writeLocalCatalog(store);
    return getCatalogProductById(productId);
  }

  const result = await pool.query(
    `UPDATE catalog_service.products
     SET status = $2, updated_at = now()
     WHERE id = $1`,
    [productId, status],
  );
  if ((result.rowCount ?? 0) === 0) return undefined;
  return getCatalogProductById(productId);
}

export async function verifyAndDeductStock(
  items: Array<{
    productId: string;
    size: string;
    color: string;
    quantity: number;
  }>,
): Promise<
  | {
      ok: true;
      snapshots: Array<{
        variantId: string;
        unitPrice: number;
        nameVi: string;
        nameEn: string;
      }>;
    }
  | {
      ok: false;
      code: "PRODUCT_NOT_FOUND" | "INSUFFICIENT_STOCK";
      productId: string;
    }
> {
  if (!isPostgresConnected) {
    const store = readLocalCatalog();
    const snapshots: Array<{
      variantId: string;
      unitPrice: number;
      nameVi: string;
      nameEn: string;
    }> = [];
    for (const item of items) {
      const product = store.products.find(
        (p) => p.id === item.productId && p.status === "ACTIVE",
      );
      if (!product) {
        return { ok: false, code: "PRODUCT_NOT_FOUND", productId: item.productId };
      }
      const variant =
        product.variants.find(
          (v) => v.size === item.size && v.color === item.color,
        ) ?? product.variants[0];
      if (!variant || variant.stockQuantity < item.quantity) {
        return {
          ok: false,
          code: "INSUFFICIENT_STOCK",
          productId: item.productId,
        };
      }
      variant.stockQuantity -= item.quantity;
      snapshots.push({
        variantId: variant.id,
        unitPrice: product.price,
        nameVi: product.name.vi,
        nameEn: product.name.en,
      });
    }
    writeLocalCatalog(store);
    return { ok: true, snapshots };
  }

  const snapshots: Array<{
    variantId: string;
    unitPrice: number;
    nameVi: string;
    nameEn: string;
  }> = [];

  for (const item of items) {
    const product = await getCatalogProductById(item.productId);
    if (!product || product.status !== "ACTIVE") {
      return { ok: false, code: "PRODUCT_NOT_FOUND", productId: item.productId };
    }
    let variant = product.variants.find(
      (v) => v.size === item.size && v.color === item.color,
    );
    if (!variant) {
      variant =
        product.variants.find((v) => v.size === item.size) ??
        product.variants[0];
    }
    if (!variant || variant.stockQuantity < item.quantity) {
      return {
        ok: false,
        code: "INSUFFICIENT_STOCK",
        productId: item.productId,
      };
    }
    snapshots.push({
      variantId: variant.id,
      unitPrice: product.price,
      nameVi: product.name.vi,
      nameEn: product.name.en,
    });
  }

  for (let i = 0; i < items.length; i++) {
    await pool.query(
      `UPDATE catalog_service.product_variants
       SET stock_quantity = GREATEST(0, stock_quantity - $2)
       WHERE id = $1`,
      [snapshots[i].variantId, items[i].quantity],
    );
  }

  return { ok: true, snapshots };
}

function toProductReview(row: ReviewRow): ProductReview {
  return {
    id: row.id,
    productId: row.product_id,
    productName:
      row.name_vi && row.name_en
        ? { vi: row.name_vi, en: row.name_en }
        : undefined,
    customerId: row.customer_id,
    customerName: row.customer_name_snapshot || "Khách hàng",
    orderId: row.order_id,
    rating: Number(row.rating),
    comment: row.comment,
    status: row.status,
    createdAt: row.created_at.toISOString(),
  };
}

export async function listProductReviews(
  productId: string,
  includeHidden = false,
): Promise<ProductReview[]> {
  if (!isPostgresConnected) {
    const store = readLocalCatalog();
    return store.reviews
      .filter(
        (r) =>
          r.productId === productId &&
          (includeHidden || r.status === "VISIBLE"),
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  const result = await pool.query<ReviewRow>(
    `SELECT r.id, r.product_id, r.customer_id, r.customer_name_snapshot, r.order_id,
            r.rating, r.comment, r.status, r.created_at,
            p.name_vi, p.name_en
     FROM catalog_service.reviews r
     JOIN catalog_service.products p ON p.id = r.product_id
     WHERE r.product_id = $1
       ${includeHidden ? "" : "AND r.status = 'VISIBLE'"}
     ORDER BY r.created_at DESC`,
    [productId],
  );
  return result.rows.map(toProductReview);
}

export async function listAllReviewsForAdmin(): Promise<ProductReview[]> {
  if (!isPostgresConnected) {
    const store = readLocalCatalog();
    return store.reviews.map((r) => {
      const p = store.products.find((prod) => prod.id === r.productId);
      return {
        ...r,
        productName: p ? p.name : r.productName,
      };
    });
  }

  const result = await pool.query<ReviewRow>(
    `SELECT r.id, r.product_id, r.customer_id, r.customer_name_snapshot, r.order_id,
            r.rating, r.comment, r.status, r.created_at,
            p.name_vi, p.name_en
     FROM catalog_service.reviews r
     JOIN catalog_service.products p ON p.id = r.product_id
     ORDER BY r.created_at DESC`,
  );
  return result.rows.map(toProductReview);
}

export async function hasCustomerReviewedOrderProduct(
  customerId: string,
  orderId: string,
  productId: string,
): Promise<boolean> {
  if (!isPostgresConnected) {
    const store = readLocalCatalog();
    return store.reviews.some(
      (r) =>
        r.customerId === customerId &&
        r.orderId === orderId &&
        r.productId === productId,
    );
  }

  const result = await pool.query(
    `SELECT 1 FROM catalog_service.reviews
     WHERE customer_id = $1 AND order_id = $2 AND product_id = $3
     LIMIT 1`,
    [customerId, orderId, productId],
  );
  return (result.rowCount ?? 0) > 0;
}

export async function createProductReview(input: {
  productId: string;
  customerId: string;
  customerName: string;
  orderId: string;
  rating: number;
  comment: string;
}): Promise<ProductReview> {
  const id = randomUUID();
  if (!isPostgresConnected) {
    const store = readLocalCatalog();
    const prod = store.products.find((p) => p.id === input.productId);
    const created: ProductReview = {
      id,
      productId: input.productId,
      productName: prod?.name,
      customerId: input.customerId,
      customerName: input.customerName.trim(),
      orderId: input.orderId,
      rating: input.rating,
      comment: input.comment.trim(),
      status: "VISIBLE",
      createdAt: new Date().toISOString(),
    };
    store.reviews.unshift(created);
    writeLocalCatalog(store);
    return created;
  }

  const result = await pool.query<ReviewRow>(
    `INSERT INTO catalog_service.reviews
      (id, product_id, customer_id, customer_name_snapshot, order_id, rating, comment, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'VISIBLE')
     RETURNING id, product_id, customer_id, customer_name_snapshot, order_id, rating, comment, status, created_at`,
    [
      id,
      input.productId,
      input.customerId,
      input.customerName.trim(),
      input.orderId,
      input.rating,
      input.comment.trim(),
    ],
  );
  return toProductReview(result.rows[0]);
}

export async function updateReviewModerationStatus(
  reviewId: string,
  status: ReviewStatus,
): Promise<ProductReview | undefined> {
  if (!isPostgresConnected) {
    const store = readLocalCatalog();
    const target = store.reviews.find((r) => r.id === reviewId);
    if (!target) return undefined;
    target.status = status;
    writeLocalCatalog(store);
    return target;
  }

  const result = await pool.query<ReviewRow>(
    `UPDATE catalog_service.reviews
     SET status = $2
     WHERE id = $1
     RETURNING id, product_id, customer_id, customer_name_snapshot, order_id, rating, comment, status, created_at`,
    [reviewId, status],
  );
  return result.rows[0] ? toProductReview(result.rows[0]) : undefined;
}
