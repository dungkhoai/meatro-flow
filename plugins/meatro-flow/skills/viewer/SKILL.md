---
description: Mở bản web của Meatro Flow - sơ đồ màn hình, bảng task, ảnh QC, lượt chụp; --jobs để bấm chụp từ web.
argument-hint: "[--jobs] [--watch] [--port 4600]"
disable-model-invocation: true
---

# Mở bản web

Tham số: `$ARGUMENTS`.

1. App Meatro Flow R đang mở thì nó phục vụ sẵn bản web: `curl -s localhost:4610/api/projects` có trả lời thì chạy
   `mflow projects add .` (chưa có trong danh sách) rồi đưa link http://localhost:4610/p/<id>/, không cần chạy thêm server.
2. Không thì chạy nền trong thư mục app: `mflow serve $ARGUMENTS` (cổng mặc định 4600). Đã có server ở cổng đó thì lệnh tự
   thêm app vào server cũ. Server chạy đến khi người dùng dừng.
3. Có `--jobs`/`--watch`: nói rõ nút "Chụp lại" sẽ điều khiển thiết bị và xóa dữ liệu app; `--watch` tự chụp
   mỗi khi lưu file code của một màn (build trước nếu có `app.build`). Không tự thêm hai cờ này.
4. Đưa link http://localhost:<cổng>/p/<id>/ (server in ra lúc khởi động); trang http://localhost:<cổng>/ để chọn project khác.
