---
description: Mở web viewer Meatro Flow - sơ đồ màn hình, danh sách màn, bảng task, lượt chạy; --jobs để bấm chụp từ viewer.
argument-hint: "[--jobs] [--watch] [--port 4600]"
disable-model-invocation: true
---

# Mở viewer

Tham số: `$ARGUMENTS`.

1. Cổng mặc định 4600. Một server phục vụ mọi project trên máy (danh sách: `mflow projects`).
   Đang có server ở cổng đó (`curl -s localhost:4600/api/projects`) thì chạy `mflow projects add .` để thêm app
   hiện tại rồi chỉ đưa link (chạy `mflow serve` lần nữa cũng tự thêm vào server cũ).
2. Chạy nền trong thư mục app: `mflow serve $ARGUMENTS`. Server chạy đến khi người dùng dừng.
3. Có `--jobs`/`--watch`: nói rõ nút "Chụp lại" sẽ điều khiển thiết bị và xóa dữ liệu app; `--watch` tự chụp
   mỗi khi lưu file code của một màn (build trước nếu có `app.build`). Không tự thêm hai cờ này.
4. Đưa link http://localhost:<cổng>/p/<id>/ (server in ra lúc khởi động), nói trang http://localhost:<cổng>/
   để chọn project khác, và nhắc các trang: Sơ đồ, Màn hình, Task (QC duyệt Đạt/Chưa đạt),
   Lượt chạy, Cảnh báo.
