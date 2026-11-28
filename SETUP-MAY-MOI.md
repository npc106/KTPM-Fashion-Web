# Hướng dẫn Cài đặt, Chạy dự án trên Máy mới & Lệnh Git (Fashion House)

Tài liệu này tổng hợp đầy đủ các bước từ cài đặt môi trường trên một máy tính mới, cách khởi chạy toàn bộ hệ thống Microservices (PostgreSQL + Backend API Gateway + React Frontend), tài khoản đăng nhập mẫu, cho đến các lệnh Git để quản lý và gộp code.

---

## Phần 1. Công cụ cần cài đặt trên máy mới

Trên máy tính mới (Windows / macOS / Linux), hãy cài đặt 3 phần mềm sau:

1. **Git**: [https://git-scm.com/downloads](https://git-scm.com/downloads)
2. **Node.js (Bản LTS >= 20.x)**: [https://nodejs.org/](https://nodejs.org/)
3. **Docker Desktop** *(khuyên dùng để chạy PostgreSQL)*: [https://www.docker.com/products/docker-desktop/](https://www.docker.com/products/docker-desktop/)
   - *Lưu ý:* Nếu máy mới không cài được Docker, hệ thống Backend đã có cơ chế **tự động chuyển sang lưu trữ JSON cục bộ (`server/data/*.json`)** nên vẫn chạy và demo được 100% tính năng.

Kiểm tra nhanh trong **PowerShell** hoặc **Terminal**:

```powershell
git --version
node --version
npm --version
docker --version
```

---

## Phần 2. Các bước Setup và Chạy dự án trên máy mới

### Bước 1: Clone mã nguồn từ GitHub

Mở **PowerShell** tại thư mục bạn muốn lưu dự án (ví dụ `D:\KTPM`):

```powershell
cd D:\KTPM
git clone https://github.com/npc106/KTPM-Fashion-Web.git
cd .\KTPM-Fashion-Web
```

*(Nếu muốn lấy nhánh cụ thể, ví dụ `main` hoặc `feature/database-identity`)*:
```powershell
git checkout main
git pull origin main
```

### Bước 2: Cài đặt thư viện (Dependencies)

Chạy lệnh sau tại thư mục gốc của dự án (nơi có file `package.json`):

```powershell
npm install
```

### Bước 3: Tạo file cấu hình môi trường (`.env`)

Copy file mẫu `.env.example` thành `.env`:

```powershell
Copy-Item .env.example .env
```

Nội dung mặc định trong `.env`:
```env
DATABASE_URL=postgresql://fashion_house:fashion_house_dev@localhost:5432/fashion_house
PORT=3001
CLIENT_ORIGIN=http://localhost:5173
AUTH_SECRET=replace-this-with-a-long-random-secret
ADMIN_NAME=Fashion House Admin
ADMIN_EMAIL=admin@fashionhouse.local
ADMIN_PHONE=0900000000
ADMIN_PASSWORD=Admin123!
```

### Bước 4: Khởi động Database PostgreSQL (Bằng Docker)

1. Mở phần mềm **Docker Desktop** và đợi báo trạng thái *Engine running*.
2. Chạy lệnh khởi tạo container PostgreSQL:

```powershell
docker compose up -d identity-db
```

Kiểm tra xem container đã chạy (`healthy`) chưa:
```powershell
docker compose ps
```

> **Tự động khởi tạo Schema & Seed dữ liệu:** Ngay khi bật Backend ở Bước 5, hệ thống sẽ tự động tạo đủ 5 schema chuẩn Microservices (`identity_service`, `catalog_service`, `cart_service`, `order_service`, `notification_service`), tạo sẵn 12 sản phẩm song ngữ Việt/Anh, đánh giá mẫu và đơn hàng mẫu.

### Bước 5: Chạy Backend và Frontend

Bạn có thể chọn **1 trong 2 cách** sau:

#### Cách A: Chạy 1 lệnh duy nhất (Khuyên dùng)
Chạy lệnh sau tại thư mục dự án (sẽ tự động chạy cả Backend cổng 3001 và Frontend cổng 5173 cùng lúc):
```powershell
npm run dev:all
```

#### Cách B: Chạy 2 cửa sổ Terminal song song
- **Terminal 1 — Chạy Backend API Gateway & Services (Cổng 3001):**
  ```powershell
  npm run dev:server
  ```
  *Khi thấy dòng chữ sau là Backend đã sẵn sàng:*
  ```text
  Fashion House API Gateway listening on http://localhost:3001
  ```

- **Terminal 2 — Chạy Giao diện Frontend Vite (Cổng 5173):**
  ```powershell
  npm run dev
  ```

*Mở trình duyệt truy cập địa chỉ:* **`http://localhost:5173`**

---

## Phần 3. Tài khoản đăng nhập có sẵn để Demo / Chấm điểm

Khi chạy `npm run dev:server`, hệ thống tự động tạo sẵn 2 tài khoản mặc định:

| Vai trò | Email đăng nhập | Mật khẩu | Quyền hạn & Dữ liệu mẫu đi kèm |
| :--- | :--- | :--- | :--- |
| **Quản trị viên (`ADMIN`)** | `admin@fashionhouse.local` | `Admin123!` | Quản lý đơn hàng (duyệt trạng thái, xem chi tiết, thống kê doanh thu), Quản lý sản phẩm (thêm/sửa/ẩn sản phẩm Việt-Anh), Duyệt/Ẩn đánh giá, Quản lý & phân quyền User. |
| **Khách hàng (`CUSTOMER`)** | `customer@fashionhouse.local` | `Customer123!` | Tìm kiếm & lọc 12 sản phẩm, Giỏ hàng, Đặt hàng, Hủy đơn `PENDING`, Đổi thông tin/mật khẩu. Có sẵn đơn `#DH0001` đã hoàn tất (`COMPLETED`) để test **Đánh giá sản phẩm (1–5 sao)** ngay. |

*(Ngoài ra bạn có thể bấm **"Đăng ký ngay"** trên màn hình đăng nhập để tạo tài khoản mới bất kỳ).*

---

## Phần 4. Tổng hợp các lệnh Git thường dùng

### 1. Kiểm tra trạng thái & nhánh hiện tại
```powershell
git remote -v          # Kiểm tra link GitHub đang kết nối
git branch -a          # Xem danh sách các nhánh
git status             # Xem các file vừa thêm hoặc chỉnh sửa
```

### 2. Lưu code và gộp từ nhánh phụ (`feature/database-identity`) vào `main`
```powershell
# Bước 1: Đưa toàn bộ thay đổi vào vùng Staging
git add .

# Bước 2: Commit lưu lại thay đổi
git commit -m "feat: hoan thien he thong ban hang da ngon ngu microservices"

# Bước 3: Chuyển sang nhánh main
git checkout main

# Bước 4: Gộp code từ nhánh feature/database-identity vào main
git merge feature/database-identity

# Bước 5: Đẩy code nhánh main lên GitHub
git push origin main
```

### 3. Cập nhật code mới nhất từ GitHub về máy
```powershell
git pull origin main
```

---

## Phần 5. Các lệnh kiểm tra & Xử lý sự cố thường gặp

### 1. Kiểm tra Build toàn dự án (TypeScript + Vite)
Trước khi nộp bài hoặc push code, chạy lệnh sau để đảm bảo không có lỗi biên dịch:
```powershell
npm run build
```

### 2. Xóa Database cũ và làm mới lại từ đầu (Reset DB)
Nếu muốn xóa sạch dữ liệu cũ trong Docker PostgreSQL để tạo lại từ đầu:
```powershell
docker compose down -v
docker compose up -d identity-db
npm run dev:server
```

### 3. Lỗi `[vite] http proxy error: /api/auth/login (ECONNREFUSED)`
- **Nguyên nhân:** Mới chỉ chạy `npm run dev` (Frontend) mà chưa bật `npm run dev:server` (Backend ở cổng 3001).
- **Cách khắc phục:** Mở thêm 1 cửa sổ Terminal và chạy `npm run dev:server`.
