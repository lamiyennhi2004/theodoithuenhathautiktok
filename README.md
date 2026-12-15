<img src="brand/veritax-seal.svg" width="96" alt="Veritax">

# Veritax – Quản lý thuế nhà thầu TikTok và Meta

Trang web chạy trên Chrome/Edge, theo dõi thư mục hóa đơn PDF và tự cập nhật các file Excel theo dõi thuế nhà thầu.

- Kết nối **thư mục gốc** (chứa các thư mục hóa đơn và các file Excel theo dõi). Trang tự nhận các file Excel có bảng theo dõi.
- Đọc hóa đơn TikTok Pte. Ltd. / Tokgistic Pte. Ltd. (kể cả chứng từ điều chỉnh) và biên lai Meta.
- **Tự học** thư mục con nào ghi vào file Excel, chi nhánh, gian hàng nào từ các hóa đơn đã có; sửa được ở tab *Thiết lập thư mục*.
- **Tự động quét** định kỳ (1/5/15/30 phút): hóa đơn mới được ghi thẳng vào Excel, giữ nguyên định dạng, công thức, sheet THUẾ.
- **Cảnh báo** ngay trên trang (kèm tiếng chuông, thông báo hệ thống, số trên tiêu đề tab) khi: đã thêm hóa đơn mới, file Excel đang mở nên chưa ghi được, hóa đơn chưa biết ghi vào đâu, hóa đơn lệch số tiền.
- Bảng kê điều chỉnh cho hóa đơn lệch số tiền.

Mọi xử lý diễn ra trên máy người dùng; file Excel/PDF không được gửi đi đâu.

## Lưu ý

- Trang phải đang mở thì mới tự quét được. Mỗi lần mở lại trang, bấm *Cho phép* một lần (hoặc chọn “Cho phép mỗi lần truy cập” trong Chrome).
- Hóa đơn Meta đã thu VAT 10% và các bảng tổng hợp tháng của Meta được bỏ qua (sheet Meta chỉ theo dõi phí chưa tính VAT).
- Khi file Excel đang mở, trang chờ đến lần quét sau mới ghi.

Toàn bộ nằm trong một file `index.html`. Thư viện dùng qua CDN: pdf.js, JSZip.

## File mẫu

Tải file Excel theo dõi trống (cũng có nút tải ngay trên trang):

- [Mẫu TikTok](mau/MAU_TIKTOK.xlsx)
- [Mẫu Meta](mau/MAU_META.xlsx)

- **Đổi tên PDF**: đổi tên hàng loạt file hóa đơn theo một mẫu (mặc định `{so} - T{thang} - {GH}`), có xem trước và hoàn tác.
- File mẫu trống trong thư mục `mau/` dùng được cho mọi công ty.

---

© 2026 Lyn. Bảo lưu mọi quyền. Xem [LICENSE](LICENSE).
