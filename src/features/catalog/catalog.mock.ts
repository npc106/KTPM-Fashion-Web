export type ProductCategory = "NEW" | "CLOTHING" | "ACCESSORIES";

export interface MockProduct {
  id: string;
  category: ProductCategory;
  name: {
    vi: string;
    en: string;
  };
  description: {
    vi: string;
    en: string;
  };
  price: number;
  image: string;
  colors: string[];
  sizes: string[];
  badge?: "NEW" | "BEST_SELLER";
}

export const mockProducts: MockProduct[] = [
  {
    id: "11111111-1111-4111-8111-111111111101",
    category: "CLOTHING",
    name: { vi: "Bộ linen thanh lịch", en: "Refined linen set" },
    description: {
      vi: "Thiết kế thoáng nhẹ cho những ngày cần một vẻ ngoài chỉn chu.",
      en: "A lightweight, polished set for days that call for effortless elegance.",
    },
    price: 890000,
    image:
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/25/Ramallah_woman2.jpg/960px-Ramallah_woman2.jpg",
    colors: ["Đen", "Be"],
    sizes: ["S", "M", "L"],
    badge: "BEST_SELLER",
  },
  {
    id: "11111111-1111-4111-8111-111111111102",
    category: "NEW",
    name: { vi: "Áo lụa cổ đổ", en: "Cowl neck silk blouse" },
    description: {
      vi: "Chất liệu mềm rủ, dễ kết hợp cho cả ngày làm việc và buổi tối.",
      en: "A fluid silhouette that moves from workday to evening with ease.",
    },
    price: 589000,
    image:
      "https://upload.wikimedia.org/wikipedia/commons/5/5f/Blouse.jpg",
    colors: ["Trắng", "Xanh navy", "Be"],
    sizes: ["S", "M", "L", "XL"],
    badge: "NEW",
  },
  {
    id: "11111111-1111-4111-8111-111111111103",
    category: "CLOTHING",
    name: { vi: "Blazer dáng chuẩn", en: "Tailored everyday blazer" },
    description: {
      vi: "Đường cắt gọn gàng, tạo lớp layer hoàn hảo cho tủ đồ hiện đại.",
      en: "A clean cut that adds the perfect layer to a modern wardrobe.",
    },
    price: 1250000,
    image:
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6d/Skirt_suit.tif/lossy-page1-960px-Skirt_suit.tif.jpg",
    colors: ["Đen", "Be"],
    sizes: ["S", "M", "L"],
  },
  {
    id: "11111111-1111-4111-8111-111111111104",
    category: "ACCESSORIES",
    name: { vi: "Túi da Everyday", en: "Everyday leather bag" },
    description: {
      vi: "Ngăn chứa tiện dụng với phom dáng tối giản, bền đẹp theo thời gian.",
      en: "A practical interior and timeless shape made for everyday movement.",
    },
    price: 990000,
    image:
      "https://images.unsplash.com/photo-1548036328-c9fa89d128fa?auto=format&fit=crop&w=900&q=85",
    colors: ["Đen", "Be"],
    sizes: ["ONE SIZE"],
    badge: "BEST_SELLER",
  },
  {
    id: "11111111-1111-4111-8111-111111111105",
    category: "NEW",
    name: { vi: "Quần suông cạp cao", en: "High-waist wide-leg trousers" },
    description: {
      vi: "Phom quần tôn dáng với chất vải đứng vừa đủ và thoải mái.",
      en: "A flattering silhouette with just the right amount of structure.",
    },
    price: 549000,
    image:
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c3/Trousers%2C_man%27s_%28AM_220-1%29.jpg/960px-Trousers%2C_man%27s_%28AM_220-1%29.jpg",
    colors: ["Xanh navy", "Be", "Rêu"],
    sizes: ["S", "M", "L", "XL"],
    badge: "NEW",
  },
  {
    id: "11111111-1111-4111-8111-111111111106",
    category: "ACCESSORIES",
    name: { vi: "Khuyên tai Halo", en: "Halo gold hoops" },
    description: {
      vi: "Điểm nhấn nhỏ cho diện mạo hàng ngày, nhẹ và dễ đeo.",
      en: "A lightweight everyday accent that completes any look.",
    },
    price: 280000,
    image:
      "https://images.unsplash.com/photo-1535632066927-ab7c9ab60908?auto=format&fit=crop&w=900&q=85",
    colors: ["Be"],
    sizes: ["ONE SIZE"],
  },
  {
    id: "11111111-1111-4111-8111-111111111107",
    category: "CLOTHING",
    name: { vi: "Áo thun cotton basic", en: "Essential cotton tee" },
    description: {
      vi: "Chất liệu cotton 100% mềm mịn, phom regular dễ phối với mọi trang phục hàng ngày.",
      en: "100% combed cotton with a relaxed regular fit for effortless daily styling.",
    },
    price: 299000,
    image:
      "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=900&q=85",
    colors: ["Đen", "Trắng", "Xanh navy", "Be"],
    sizes: ["S", "M", "L", "XL"],
  },
  {
    id: "11111111-1111-4111-8111-111111111108",
    category: "CLOTHING",
    name: { vi: "Áo sơ mi linen tay dài", en: "Long-sleeve linen shirt" },
    description: {
      vi: "Phom sơ mi thanh lịch thoáng mát, thích hợp mặc đi làm hoặc dạo phố cuối tuần.",
      en: "Breathable woven linen shirt designed for both office comfort and weekend outings.",
    },
    price: 429000,
    image:
      "https://images.unsplash.com/photo-1596755094514-f87e34085b2c?auto=format&fit=crop&w=900&q=85",
    colors: ["Trắng", "Be", "Rêu"],
    sizes: ["S", "M", "L", "XL"],
  },
  {
    id: "11111111-1111-4111-8111-111111111109",
    category: "ACCESSORIES",
    name: { vi: "Túi tote vải canvas", en: "Minimalist canvas tote" },
    description: {
      vi: "Túi canvas dày dặn đựng vừa laptop 15 inch, quai đeo chắc chắn và tiện lợi.",
      en: "Heavyweight canvas tote that fits a 15-inch laptop with reinforced shoulder straps.",
    },
    price: 259000,
    image:
      "https://images.unsplash.com/photo-1544816155-12df9643f363?auto=format&fit=crop&w=900&q=85",
    colors: ["Be", "Đen", "Rêu"],
    sizes: ["ONE SIZE"],
  },
  {
    id: "11111111-1111-4111-8111-111111111110",
    category: "CLOTHING",
    name: { vi: "Quần short kaki", en: "Tailored chino shorts" },
    description: {
      vi: "Quần short kaki phom đứng trẻ trung, chất vải co giãn nhẹ tạo sự thoải mái tối đa.",
      en: "Clean-cut chino shorts crafted from stretch cotton twill for all-day movement.",
    },
    price: 349000,
    image:
      "https://upload.wikimedia.org/wikipedia/commons/1/1b/Jawaharlal_Nehru_Khaki_Shorts.jpg",
    colors: ["Be", "Đen", "Xanh navy", "Rêu"],
    sizes: ["S", "M", "L", "XL"],
  },
  {
    id: "11111111-1111-4111-8111-111111111111",
    category: "NEW",
    name: { vi: "Áo khoác bomber nhẹ", en: "Lightweight bomber jacket" },
    description: {
      vi: "Áo khoác bomber 2 lớp chống gió nhẹ, khóa kéo kim loại cao cấp và bo viền gọn gàng.",
      en: "Two-layer wind-resistant bomber jacket with ribbed trims and sleek metal hardware.",
    },
    price: 589000,
    image:
      "https://images.unsplash.com/photo-1551028719-00167b16eac5?auto=format&fit=crop&w=900&q=85",
    colors: ["Đen", "Rêu", "Xanh navy"],
    sizes: ["M", "L", "XL"],
    badge: "NEW",
  },
  {
    id: "11111111-1111-4111-8111-111111111112",
    category: "ACCESSORIES",
    name: { vi: "Khăn choàng lụa họa tiết", en: "Printed silk scarf" },
    description: {
      vi: "Khăn lụa satin mềm mượt có thể quàng cổ, buộc tóc hoặc trang trí túi xách.",
      en: "Lustrous satin silk scarf versatile enough for neck styling, hair, or bag accenting.",
    },
    price: 245000,
    image:
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/54/Colored_silk_scarf_from_India_01.jpg/960px-Colored_silk_scarf_from_India_01.jpg",
    colors: ["Be", "Trắng", "Xanh navy"],
    sizes: ["ONE SIZE"],
  },
];
