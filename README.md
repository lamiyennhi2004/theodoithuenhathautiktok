# Theo dõi thuế nhà thầu TikTok

Công cụ chạy trên trình duyệt để:

- Kết nối **nhiều file Excel theo dõi** và **nhiều thư mục chứa PDF hóa đơn** (TikTok Pte. Ltd., Tokgistic Pte. Ltd.).
- Chọn PDF cần tra → đọc số hóa đơn, ngày, nhà cung cấp, MST, tiền chưa thuế, từng dòng phí.
- So với bảng `Table1` (sheet DATA) của các file theo dõi:
  - **Chưa có** → thêm dòng mới vào cuối bảng của file được chọn, giữ nguyên định dạng và công thức.
  - **Đã có – khớp** → bỏ qua.
  - **Lệch số tiền** → đưa vào **Bảng kê điều chỉnh**.
- Tạo/cập nhật sheet **BK ĐIỀU CHỈNH** (chênh lệch, thuế GTGT, thuế TNDN, tổng cộng, chữ ký).
- **Lưu thẳng vào file Excel gốc** (Chrome/Edge) hoặc tải bản sao.

Mọi xử lý diễn ra trên máy người dùng; file Excel/PDF **không** được tải lên đâu cả.

## Sử dụng

Mở trang (GitHub Pages) bằng **Chrome hoặc Edge** trên máy tính.

1. Cột trái → **📗 File theo dõi → + Thêm**: chọn một hoặc nhiều file `.xlsx`.
2. **📁 Thư mục PDF → + Thêm**: chọn thư mục hóa đơn (quét cả thư mục con). Có thể thêm nhiều thư mục và chọn mỗi thư mục *“Ghi vào”* file theo dõi nào.
3. Lọc *Chưa có / Đã có / Tất cả*, tick file → **Tra dữ liệu**.
4. Kiểm tra tab **Kết quả tra** và **Bảng kê điều chỉnh** → **Lưu vào file Excel** (đóng file trong Excel trước) hoặc **Tải bản sao**.

Lần sau mở lại trang, các file/thư mục đã dùng hiện biểu tượng 🔒 – bấm vào để cấp quyền lại.

## Cấu trúc

```
index.html      giao diện
css/style.css   kiểu dáng
js/core.js      đọc PDF, đọc/ghi .xlsx (không phụ thuộc giao diện)
js/app.js       xử lý giao diện
```

Thư viện dùng qua CDN: [pdf.js](https://mozilla.github.io/pdf.js/), [JSZip](https://stuk.github.io/jszip/).

## Yêu cầu file theo dõi

File `.xlsx` có một Excel Table với cột `Số hóa đơn / chứng từ`, các cột khác nhận theo tên tiêu đề: Chi nhánh, Tên gian hàng, Ngày, Kỳ thuế, Nhà cung cấp, MST, Loại chứng từ, Tiền chưa thuế, Tiền thuế, Tổng thanh toán, Tình trạng kê khai, Kỳ kê khai, Ngày kê khai, Ghi chú.
