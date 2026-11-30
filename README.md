# Check Biển Số Xe

Ứng dụng web kiểm tra biển số xe bằng **Ảnh chụp (Camera / OCR)** hoặc **Giọng nói (Voice)** đối chiếu với dữ liệu từ **Google Sheet** (hỗ trợ nhiều bảng / nhiều sheet) hoặc file **Excel (.xlsx, .xls, .csv)**.

## Tính năng chính

- **Nhập nhiều nguồn Google Sheet & Excel**:
  - Dán link Google Sheet (chế độ chia sẻ *Anyone with the link - Viewer*), tự động tải toàn bộ các tab/sheet bên trong.
  - Hỗ trợ tải lên file Excel (`.xlsx`, `.xls`, `.csv`), tương thích cấu trúc như `data_check_bien_so.xlsx` (`CLIENT_NO`, `COLL_VEHICLE_PLATE_NUM`).
  - Cho phép tick chọn một hoặc nhiều sheet cần kiểm tra và chọn cột biển số (tự động nhận diện cột biển số).
- **Chụp ảnh / Chọn ảnh -> OCR**:
  - Mở camera trực tiếp trên trình duyệt hoặc chọn ảnh có sẵn.
  - Tiền xử lý ảnh (grayscale + tăng tương phản) và nhận diện ký tự bằng Tesseract.js ngay trên trình duyệt.
  - Hỗ trợ biển số 1 dòng (`36A-66660`) và 2 dòng (`29H\n335.44`).
- **Đọc Voice -> Text -> Biển số**:
  - Sử dụng Web Speech API (`vi-VN`).
  - Tự động chuyển các cách đọc tiếng Việt (ví dụ: *"ba mươi gờ không hai không năm sáu"* -> `30G-02056`, *"ba sáu a sáu sáu sáu sáu không"* -> `36A-66660`).
- **Đối chiếu & Phản hồi**:
  - Chuẩn hóa biển số (bỏ dấu gạch ngang, dấu chấm, khoảng trắng) khi so sánh.
  - Thông báo rõ ràng **CÓ TRONG SHEET** (hiển thị toàn bộ thông tin dòng khớp, tên sheet, số dòng) hoặc **KHÔNG CÓ TRONG SHEET** (kèm gợi ý biển số gần giống nếu sai lệch 1-2 ký tự).
  - Tùy chọn đọc kết quả bằng giọng nói tiếng Việt (TTS) và lưu lịch sử kiểm tra trong phiên.

## Cài đặt & Chạy

```bash
npm install
npm run dev
```

- Frontend (Vite): `http://localhost:5173`
- Backend API (Express): `http://localhost:3001`

### Build & Chạy Production

```bash
npm run build
npm start
```

### Chạy Test

```bash
npm test
```
