# Quản Lý Kho & Đơn Hàng (SQLite cục bộ)

Ứng dụng web nội bộ dành cho cửa hàng nhỏ để quản lý **tồn kho**, **đơn hàng (COD / chuyển khoản CK)**, **vận đơn** và **báo cáo bán hàng** theo ngày / tuần / tháng / khoảng thời gian tùy chỉnh (giờ Việt Nam `Asia/Ho_Chi_Minh`).

Toàn bộ dữ liệu được lưu trong một file **SQLite cục bộ** tại `./data/app.db` — chạy hoàn toàn offline trên máy tính sau khi cài đặt gói phụ thuộc.

---

## Yêu cầu hệ thống

- **Node.js**: phiên bản `20` trở lên (khuyến nghị Node 22 LTS).
- **npm**: đi kèm với Node.js.
- Không cần cài Docker, PostgreSQL hay MySQL.

---

## Cài đặt và chạy ứng dụng

1. Mở Terminal tại thư mục dự án và cài đặt các gói phụ thuộc:

```bash
npm install
```

2. Khởi tạo hoặc cập nhật schema cơ sở dữ liệu (an toàn, không xóa dữ liệu cũ):

```bash
npm run db:setup
```

3. Chạy ở chế độ phát triển (1 lệnh duy nhất):

```bash
npm run dev
```

4. Mở trình duyệt truy cập: `http://localhost:3000`

### Chạy bản production

```bash
npm run build
npm run start
```

---

## Tài khoản đăng nhập mặc định

| Vai trò | Tên đăng nhập | Mật khẩu | Quyền hạn |
| --- | --- | --- | --- |
| Quản trị (`admin`) | `admin` | `admin123` | Toàn quyền: thêm/sửa giá sản phẩm, điều chỉnh tồn kho, sửa vận đơn ở trạng thái Đang giao/Đã giao, quản lý nhân viên |
| Nhân viên (`staff`) | `staff` | `staff123` | Tạo/sửa đơn Mới, tạo vận đơn & chuyển trạng thái, sửa vận đơn ở trạng thái Đã tạo đơn/Đã giao vận chuyển, nhập kho, xem báo cáo |

> **CẢNH BÁO BẢO MẬT**: Hãy đăng nhập bằng `admin` và **đổi mật khẩu mặc định ngay** sau lần sử dụng đầu tiên tại mục **Nhân viên → Đặt lại MK**.

---

## Luồng trạng thái đơn hàng & bước tạo vận đơn (v1.1)

Hệ thống sử dụng **6 trạng thái chính** và **1 trạng thái phụ (Hủy)**, được kiểm soát chặt chẽ trên máy chủ:

| Mã (`enum`) | Nhãn tiếng Việt | Ý nghĩa & thao tác cho phép |
| --- | --- | --- |
| `new` | Mới | Đơn vừa tạo, cho phép **Sửa đơn**, **Hủy đơn**, hoặc bấm **Đánh dấu đã tạo đơn** (mở biểu mẫu vận đơn). |
| `waybill_created` | Đã tạo đơn | Đã nhập **Mã vận đơn**, **Phí vận chuyển**, **Tổng COD**. Khóa sửa sản phẩm trong đơn. Cho phép chuyển sang **Đã giao vận chuyển**, **Sửa vận đơn**, hoặc **Hủy đơn**. |
| `handed_to_carrier` | Đã giao vận chuyển | Đã bàn giao cho đơn vị vận chuyển. Cho phép **Đang giao hàng**, **Hoàn hàng**, **Sửa vận đơn**. |
| `delivering` | Đang giao hàng | Bưu tá đang giao. Cho phép **Đã giao hàng**, **Hoàn hàng**. Chỉ `admin` được **Sửa vận đơn**. |
| `delivered` | Đã giao hàng | Đã giao thành công cho khách (`delivered_at`). **Không tự động đánh dấu đã thu tiền** — cửa hàng tự xác nhận thu tiền COD/CK thủ công. Cho phép **Hoàn hàng** nếu phát sinh đổi trả. Chỉ `admin` được **Sửa vận đơn**. |
| `returned` | Hoàn hàng | Trạng thái kết thúc. Bắt buộc nhập lý do, tự động hoàn kho **1 lần duy nhất** với loại biến động **`Hoàn kho hoàn hàng` (`order_return`)**. Không tính vào doanh số/SL báo cáo (hiển thị tách riêng). |
| `cancelled` | Hủy | Trạng thái kết thúc phụ (chỉ từ `new` hoặc `waybill_created`). Bắt buộc nhập lý do, hoàn kho với loại **`Hoàn kho hủy đơn` (`cancel_return`)**. Không tính vào báo cáo (hiển thị tách riêng). |

### Biểu mẫu "Đánh dấu đã tạo đơn" (vận đơn)

Gồm đúng 3 trường:

1. **Mã vận đơn** (bắt buộc, tự cắt khoảng trắng, **duy nhất không phân biệt hoa/thường** trên toàn hệ thống, có thể tìm kiếm trên trang Đơn hàng).
2. **Phí vận chuyển** (bắt buộc, nhập qua ô tiền tệ định dạng dấu chấm; máy chủ tự tính lại `grand_total = total_amount + shipping_fee`).
3. **Tổng COD**:
   - Với đơn **COD**: mặc định bằng `tiền hàng + phí vận chuyển`, tự cập nhật khi đổi phí ship **cho đến khi** người dùng sửa tay (sau đó giữ nguyên giá trị nhập tay và hiển thị gợi ý).
   - Với đơn **CK**: khóa cố định `0đ` kèm ghi chú *"Đơn CK không thu COD"*.

---

## Di trú dữ liệu cũ an toàn (v1.0 → v1.1)

Lệnh `npm run db:setup` (và lúc khởi động server) tự động nâng cấp `./data/app.db` **an toàn và lũy đẳng (idempotent)**, không xóa dữ liệu hiện có:

- Ánh xạ trạng thái cũ: `new → new`, `shipping → delivering`, `completed → delivered`, `cancelled → cancelled`.
- Tự động điền `cod_amount = grand_total` cho đơn COD và `cod_amount = 0` cho đơn CK cũ.
- Bổ sung các cột `tracking_code`, `waybill_created_at`, `delivered_at`, `returned_at` và chỉ mục duy nhất không phân biệt hoa/thường cho mã vận đơn.
- Bổ sung loại biến động kho `order_return` (Hoàn kho hoàn hàng).

---

## Định dạng tiền tệ & xuất CSV

- Toàn bộ số tiền hiển thị trong giao diện đều dùng định dạng `formatMoney` (dấu chấm phân cách nghìn + hậu tố `đ`, ví dụ: `0đ`, `1.000đ`, `150.000đ`, `1.000.000đ`).
- Mọi ô nhập tiền (đơn giá, phí vận chuyển, tổng COD) dùng thành phần `MoneyInput`, tự định dạng khi gõ, hỗ trợ dán `1.000.000đ` và luôn gửi **số nguyên VND** lên máy chủ.
- Cơ sở dữ liệu và các file **CSV xuất ra** (kèm UTF-8 BOM mở chuẩn trên Excel) giữ nguyên **số nguyên VND thô** (không có dấu chấm hay `đ`) để dễ tính tổng.

---

## Các lệnh kiểm tra & bảo trì

- `npm run db:setup` — Tạo/nâng cấp bảng và nạp dữ liệu mẫu (an toàn khi chạy nhiều lần).
- `npm run db:reset` — Xóa file SQLite cũ, tạo lại bảng và dữ liệu mẫu (**chỉ dùng khi muốn xóa trắng dữ liệu**).
- `npm run test` — Chạy bộ kiểm thử tự động (Vitest) trên cơ sở dữ liệu SQLite tạm.
- `npm run lint` — Kiểm tra kiểu TypeScript.
- `npm run typecheck` — Kiểm tra kiểu TypeScript (`tsc --noEmit`).
- `npm run build` — Đóng gói frontend (Vite) và backend (esbuild).
