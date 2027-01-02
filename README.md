# Quản Lý Kho & Đơn Hàng v2.0

Ứng dụng web nội bộ cho cửa hàng nhỏ: quản lý **tồn kho**, **đơn hàng COD / chuyển khoản (CK)**, **vận đơn** và **báo cáo bán hàng** theo ngày / tuần (Thứ 2 – Chủ nhật) / tháng / khoảng ngày tùy chọn, theo múi giờ Việt Nam `Asia/Ho_Chi_Minh`.

Toàn bộ dữ liệu nằm trong một file SQLite cục bộ `./data/app.db`, chạy offline trên máy sau khi cài gói phụ thuộc. Không cần Docker, PostgreSQL hay MySQL.

---

## 1. Cài đặt và chạy

### Yêu cầu

- **Node.js 20+** (khuyến nghị Node 22 LTS) và **npm** đi kèm.
- Hệ điều hành: Windows, macOS hoặc Linux.

### Các bước chung

Mở terminal tại thư mục dự án:

```bash
npm install
npm run db:setup
npm run dev
```

Mở trình duyệt tại `http://localhost:3000`.

> `npm run db:setup` an toàn với dữ liệu cũ: tự động nâng cấp schema từ phiên bản trước lên v2.0 tại chỗ, giữ nguyên đơn hàng/sản phẩm/tài khoản và chạy lại nhiều lần không bị lỗi.

### Windows (PowerShell / CMD)

```powershell
cd duong-dan\den\store-manager
npm install
npm run db:setup
npm run dev
```

### macOS / Linux

```bash
cd /duong-dan/den/store-manager
npm install
npm run db:setup
npm run dev
```

### Chạy bản production

```bash
npm run build
npm run start
```

### Các lệnh có sẵn

| Lệnh | Mô tả |
| --- | --- |
| `npm run dev` | Chạy máy chủ phát triển tại cổng 3000 |
| `npm run build` | Build bản production (Next.js) |
| `npm run start` | Chạy bản production đã build |
| `npm run db:setup` | Khởi tạo / nâng cấp CSDL tại chỗ, nạp dữ liệu mẫu (idempotent) |
| `npm run db:reset` | **Xóa sạch** CSDL và tạo lại dữ liệu mẫu ban đầu |
| `npm run test` | Chạy bộ kiểm thử Vitest |
| `npm run lint` | Kiểm tra ESLint |
| `npm run typecheck` | Kiểm tra TypeScript |

---

## 2. Tài khoản mặc định

| Vai trò | Tên đăng nhập | Mật khẩu | Quyền |
| --- | --- | --- | --- |
| Quản trị (admin) | `admin` | `admin123` | Toàn quyền: tạo/ sửa đơn, chuyển trạng thái, quản lý sản phẩm & đơn giá, nhập/ điều chỉnh kho, xem báo cáo, quản lý nhân viên |
| Nhân viên (staff) | `staff` | `staff123` | Tạo đơn hàng, chuyển trạng thái đơn, xem tồn kho & lịch sử kho, xem báo cáo; **không** được đổi giá, chỉnh tồn kho hay quản lý nhân viên |

Tài khoản nhân viên/quản trị mới do quản trị viên tạo tại mục **Nhân viên**.

### Dữ liệu mẫu

`db:setup` tạo sẵn (idempotent, không tự sinh đơn hàng giả):

- 2 tài khoản: `admin` / `admin123`, `staff` / `staff123`
- Sản phẩm `A`: giá `100.000đ`, tồn kho `10`
- Sản phẩm `B`: giá `150.000đ`, tồn kho `20`

---

## 3. Cơ sở dữ liệu, sao lưu và khôi phục

- **Vị trí CSDL:** `./data/app.db` (có thể đổi qua biến môi trường `DATABASE_PATH`, xem `.env.example`).
- **Sao lưu:** dừng ứng dụng (hoặc dừng ghi dữ liệu), sau đó sao chép file `data/app.db` ra nơi an toàn (USB, ổ cứng khác, cloud). Nếu đang chạy có thể có thêm `data/app.db-wal` / `data/app.db-shm`; an toàn nhất là dừng ứng dụng rồi sao chép cả file `data/app.db` (và hai file đi kèm nếu có).
- **Khôi phục:** dừng ứng dụng, chép file sao lưu đè vào `data/app.db`, sau đó chạy `npm run db:setup` để đảm bảo schema đúng phiên bản hiện tại.
- **Đặt lại dữ liệu:** `npm run db:reset` — **cảnh báo: xóa toàn bộ dữ liệu hiện có** và tạo lại dữ liệu mẫu.
- Ứng dụng bật `PRAGMA foreign_keys = ON` và chế độ `WAL` để giao dịch an toàn, nhất quán.

### Nâng cấp từ phiên bản cũ lên v2.0

`npm run db:setup` tự động nâng cấp file `data/app.db` cũ tại chỗ, không mất dữ liệu:

- Thêm trường `source` (nguồn đơn); đơn cũ nhận giá trị `unknown` — hiển thị **Chưa xác định**.
- Thêm trường `ck_amount` (Tổng CK); đơn CK cũ nhận tổng tiền cũ (`grand_total`), đơn COD cũ có `ck_amount = 0`; đơn COD cũ được điền `cod_amount` theo tổng tiền cũ.
- Đổi tên cột `shipping_fee` thành `actual_shipping_fee` và giữ nguyên giá trị (hiển thị **Phí VC thực tế**).
- Chuyển trạng thái cũ: `shipping` → `delivering` (Đang giao hàng), `completed` → `delivered` (Đã giao hàng); giữ `new`, `cancelled`.
- Chuẩn hóa loại biến động kho cũ; giữ nguyên đơn hàng, sản phẩm, tài khoản và lịch sử.

Nên sao lưu `data/app.db` trước khi nâng cấp phiên bản.

---

## 4. Nghiệp vụ chính v2.0

### Đơn hàng & tồn kho

- Tạo đơn trừ tồn kho ngay trong **một giao dịch**; chặn bán vượt tồn kho (tồn kho không bao giờ âm, kiểm tra ở máy chủ).
- Giá và tên sản phẩm được **chốt tại thời điểm tạo đơn** (snapshot), đổi giá sau này không ảnh hưởng đơn cũ.
- Chỉ được sửa nội dung đơn khi trạng thái là **Mới**.
- Mỗi đơn có **nguồn đơn** bắt buộc khi tạo mới: Threads, Facebook, Instagram, Zalo, TikTok, Khác. Đơn cũ hiển thị **Chưa xác định** (`unknown`) và không được phép chọn khi tạo đơn mới.
- Chống tạo trùng khi bấm lại/nạp lại trang bằng khóa idempotency; sau khi tạo thành công hiển thị màn hình với nút **Tạo đơn mới**, **Trở về** và liên kết **Xem chi tiết đơn**.

### Tiền & thanh toán

- **Tiền hàng** (`total_amount`): tổng tiền sản phẩm theo giá snapshot.
- **Phí VC thực tế** (`actual_shipping_fee`): nhập khi đánh dấu **Đã tạo đơn** (cùng mã vận đơn).
- **Tổng COD** (`cod_amount`) và **Tổng CK** (`ck_amount`): đúng một khoản khác 0 tương ứng hình thức thanh toán, được kiểm tra ở máy chủ.
  - Đơn COD: Tổng COD ban đầu bằng tiền hàng, Tổng CK = 0.
  - Đơn CK: Tổng CK ban đầu bằng tiền hàng, có thể sửa; Tổng COD = 0.
- Khi tạo vận đơn:
  - COD: Tổng COD mặc định = tiền hàng + Phí VC thực tế, tự cập nhật khi nhập phí cho đến khi người dùng sửa tay.
  - CK: hiển thị Tổng CK hiện tại và gợi ý tiền hàng + Phí VC thực tế, **không tự ghi đè** số tiền khách đã chuyển.
- Mọi số tiền hiển thị theo định dạng `1.000.000đ`; ô nhập tiền tự định dạng dấu chấm khi gõ và trả về số nguyên VND.

### Trạng thái đơn hàng

Thứ tự trạng thái chính (máy chủ kiểm tra chuyển trạng thái hợp lệ, không nhảy cóc):

`Mới` → `Đã tạo đơn` → `Đã giao vận chuyển` → `Đang giao hàng` → `Đã giao hàng`

- **Hủy** (`cancelled`): từ `Mới`, `Đã tạo đơn`.
- **Hoàn hàng** (`returned`): từ `Đã giao vận chuyển`, `Đang giao hàng`, `Đã giao hàng`.
- Hủy hoặc hoàn hàng hoàn lại tồn kho **đúng một lần**, có lý do và ghi log; đơn hủy/hoàn không tính vào doanh số báo cáo bán hàng và được đếm riêng.
- Mọi lần chuyển trạng thái đều được ghi lịch sử (ai, khi nào, từ đâu đến đâu, ghi chú).

### Danh sách đơn & bộ lọc

- Lọc kết hợp trạng thái (kèm số đếm), hình thức COD/CK, nguồn đơn, khoảng ngày và tìm kiếm (mã đơn, mã vận đơn, tên, SĐT, địa chỉ...).
- Bộ lọc nằm trên URL query string; đổi bộ lọc tự về trang 1; có nút **Xóa bộ lọc**.
- Phân trang phía máy chủ; chân bảng tổng hợp Tiền hàng, Phí VC thực tế, Tổng COD, Tổng CK của các đơn khớp bộ lọc.
- Xuất CSV danh sách đơn đang lọc.

### Báo cáo

- Kỳ báo cáo: ngày, tuần (Thứ 2 – Chủ nhật), tháng, tùy chọn khoảng ngày; múi giờ `Asia/Ho_Chi_Minh`.
- Lọc theo hình thức thanh toán và nguồn đơn.
- Chỉ tiêu: số đơn hợp lệ, số lượng bán theo sản phẩm, tổng số lượng (Σ), doanh thu tiền hàng, tổng Phí VC thực tế, tổng COD, tổng CK, số đơn hoàn hàng, số đơn đã hủy, phân bổ theo nguồn, cơ cấu COD/CK.
- Biểu đồ cột Recharts theo ngày, theo sản phẩm, theo nguồn; bảng chi tiết sản phẩm; xuất CSV (tiền là số nguyên VND).

### Phân quyền

- **Quản trị:** toàn bộ chức năng.
- **Nhân viên:** tạo đơn, chuyển trạng thái đơn, xem tồn kho & lịch sử kho, xem báo cáo. Không được đổi giá, nhập/ điều chỉnh tồn kho, xóa/ngừng bán sản phẩm hay quản lý nhân viên — phân quyền được kiểm tra ở máy chủ.

---

## 5. Giao diện

- Sidebar trái cố định 260px, nền tối `slate-900`, thứ tự menu: **1. Tổng quan**, **2. Tạo đơn hàng** (nút chính nổi bật), **3. Đơn hàng**, **4. Tồn kho**, **5. Báo cáo**, **6. Nhân viên** (chỉ admin). Cuối sidebar hiển thị thông tin người dùng và nút đăng xuất.
- Trên mobile dùng ngăn kéo (Sheet) với cùng thứ tự menu.
- Màu chính teal `#0F766E`, nền `slate-50`, thẻ trắng, viền `slate-200`, bo góc thẻ/hộp thoại 12px, nút/ô nhập 8px, badge bo tròn hoàn toàn; chỉ dùng giao diện sáng, toàn bộ tiếng Việt.
- Font **Be Vietnam Pro** (400/500/600/700) tải qua `next/font/google`.
- Trạng thái tải dùng Skeleton, trạng thái rỗng có biểu tượng + thông báo tiếng Việt + hành động, xác nhận thao tác quan trọng bằng AlertDialog, thông báo bằng Sonner.
- Badge trạng thái / thanh toán / nguồn đơn được định nghĩa tập trung trong biến thể Badge; badge nguồn đơn là chấm màu + nhãn (không dùng logo mạng xã hội).

---

## 6. Kiến trúc & thư viện

### Công nghệ chính

| Thư viện | Vai trò |
| --- | --- |
| **Next.js (App Router) + React + TypeScript** | Ứng dụng full-stack, API routes tại `src/app/api/[...path]`, giao diện tại `src/app` |
| **Tailwind CSS v4** + `@tailwindcss/postcss` | Hệ thống style và design tokens trong `src/app/globals.css` |
| **shadcn/ui** (component chép vào `src/components/ui`) | Button, Input, Label, Select, Dialog, AlertDialog, DropdownMenu, Table, Card, Badge, Tabs, Popover, Calendar, Command, Sheet, Skeleton, Separator, Avatar, Tooltip, Form, Textarea |
| **Radix UI** (`radix-ui`) | Nền tảng primitive của shadcn/ui |
| **lucide-react** | Bộ biểu tượng duy nhất |
| **sonner** | Toast thông báo |
| **recharts** | Biểu đồ cột báo cáo |
| **@tanstack/react-table** | Bảng danh sách đơn (phân trang/lọc phía máy chủ) |
| **react-hook-form** + **@hookform/resolvers** + **zod** | Quản lý và kiểm tra biểu mẫu phía client, schema dùng chung |
| **date-fns** (locale `vi`) | Tính toán ngày tháng và lịch |
| **better-sqlite3** + **drizzle-orm** | CSDL SQLite cục bộ `./data/app.db` |
| **bcryptjs** | Băm mật khẩu |
| **Vitest** | Kiểm thử tự động |

### Thư viện phụ trợ (đi kèm bắt buộc của shadcn/ui hoặc script)

| Thư viện | Lý do |
| --- | --- |
| `clsx`, `tailwind-merge` | Gộp class Tailwind (hàm `cn`) theo chuẩn shadcn/ui |
| `class-variance-authority` | Định nghĩa biến thể Button/Badge theo chuẩn shadcn/ui |
| `cmdk` | Nền tảng component Command của shadcn/ui |
| `tw-animate-css` | Animation cho component Radix/shadcn |
| `tsx` | Chạy script TypeScript cho `db:setup` / `db:reset` |
| `dotenv` | Đọc biến môi trường (`.env`, `DATABASE_PATH`) cho script CSDL |
| `@types/better-sqlite3`, `@types/node`, `@types/react`, `@types/react-dom`, `eslint`, `eslint-config-next`, `@eslint/eslintrc`, `typescript` | Gói phát triển / kiểm tra kiểu / lint |

Không có thư viện ngoài danh sách trên.

### Cấu trúc thư mục chính

```text
src/
  app/
    (app)/                 # Các trang sau đăng nhập (sidebar + mobile Sheet)
      page.tsx             # Tổng quan
      orders/              # Danh sách, tạo mới, chi tiết, sửa đơn
      inventory/           # Tồn kho + lịch sử kho
      reports/             # Báo cáo + biểu đồ
      users/               # Nhân viên (admin)
    api/[...path]/route.ts # API catch-all (Node runtime)
    login/page.tsx         # Đăng nhập
    layout.tsx, globals.css
  components/
    ui/                    # Component shadcn/ui
    sidebar.tsx, order-form.tsx, waybill-dialog.tsx, ...
  contexts/auth-context.tsx
  db/                      # schema, kết nối, migration/seed (setup.ts)
  lib/                     # format tiền, nguồn đơn, validation, timezone, CSV...
  server/                  # auth, API dispatcher, services nghiệp vụ, kiểm thử
data/
  app.db                   # CSDL SQLite cục bộ (không commit)
```

---

## 7. Kiểm thử & kiểm tra chất lượng

```bash
npm run test
npm run lint
npm run typecheck
npm run build
```

Bộ test Vitest (`src/server/business-logic.test.ts`) bao phủ:

- Ví dụ chuẩn A=10, B=20: 1×A Facebook COD → A=9, B=20, báo cáo +1 đơn, +1 SL A, +1 tổng SL, +1 nguồn Facebook.
- Chặn bán vượt tồn kho, tồn kho không âm.
- Nguồn đơn bắt buộc và chỉ nhận 6 nguồn hợp lệ cho đơn mới.
- Quy tắc tiền COD/CK (đúng một khoản khác 0, CK sửa được, COD mặc định bằng tiền hàng).
- Gợi ý Phí VC thực tế: COD tự cập nhật đến khi sửa tay; CK giữ nguyên số đã chuyển và chỉ hiển thị gợi ý.
- Chuyển trạng thái hợp lệ/không hợp lệ, ghi log mọi lần chuyển.
- Hủy/hoàn hàng hoàn tồn kho đúng một lần, không tính vào báo cáo (đếm riêng).
- Lọc kết hợp trạng thái + thanh toán + nguồn + tìm kiếm, tổng chân bảng.
- Báo cáo theo nguồn, COD/CK, ngày/tuần/tháng/tùy chọn, múi giờ Việt Nam.
- Snapshot giá bất biến, chỉ sửa đơn ở trạng thái Mới, phân quyền, idempotency.
- Định dạng/đọc tiền và **di chuyển CSDL cũ** (sao lưu trước, giữ nguyên dữ liệu, chạy lại 2 lần không lỗi).

---

## 8. Triển khai online (Docker / Railway / Render)

Dự án có sẵn `Dockerfile`, `.dockerignore`, `railway.json` và `render.yaml`.

> **Quan trọng:** dữ liệu nằm trong SQLite tại `DATABASE_PATH` (mặc định trong container là `/data/app.db`). Trên cloud **bắt buộc gắn persistent volume vào `/data`**, nếu không dữ liệu sẽ mất sau mỗi lần deploy/restart. Không nên deploy lên nền tảng serverless (Vercel) vì filesystem không ghi bền.

### Chạy thử bằng Docker

```bash
docker build -t store-manager .
docker run -d --name store-manager -p 3000:3000 \
  -v store-manager-data:/data \
  -e DATABASE_PATH=/data/app.db \
  store-manager
```

Mở `http://localhost:3000`. Container tự chạy `npm run db:setup` (idempotent) trước khi start.

### Railway

1. Vào https://railway.com → **New Project** → **Deploy from GitHub repo** → chọn repo này.
2. Railway tự nhận `Dockerfile` và `railway.json`.
3. Trong service → **Variables**, thêm `DATABASE_PATH=/data/app.db`.
4. Trong service → **Volumes** → **Add Volume**, mount path `/data`.
5. Deploy xong, vào **Settings → Networking → Generate Domain** để lấy URL public.

### Render

1. Vào https://dashboard.render.com → **New → Blueprint** → chọn repo này. Render đọc `render.yaml` và tự tạo Web Service + Disk `/data` + biến `DATABASE_PATH`.
2. Hoặc tạo Web Service thủ công: Runtime **Docker**, thêm Disk mount `/data` (dung lượng 1GB), env `DATABASE_PATH=/data/app.db`.

> Lưu ý: đổi mật khẩu mặc định `admin/admin123` sau khi deploy lên Internet.

---

## 9. Ghi chú

- Giao diện chỉ có theme sáng, ngôn ngữ tiếng Việt.
- File `SPEC_HOAN_THIEN_v2.0_QuanLyKho_DonHang.md` không có trong thư mục dự án tại thời điểm xây dựng; bản v2.0 được triển khai theo đặc tả chi tiết trong yêu cầu và mã nguồn/README hiện có.
