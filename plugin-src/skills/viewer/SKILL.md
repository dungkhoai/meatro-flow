---
description: Mở web viewer Meatro Flow - sơ đồ màn hình, danh sách màn, bảng task, lượt chạy; --jobs để bấm chụp từ viewer.
argument-hint: "[--jobs] [--watch] [--port 4600]"
disable-model-invocation: true
---

# Mở viewer

Tham số: `$ARGUMENTS`.

1. Cổng mặc định 4600; đang có server ở cổng đó (`curl -s localhost:4600/api/graph`) thì chỉ đưa link.
2. Chạy nền: `mflow serve $ARGUMENTS`. Server chạy đến khi người dùng dừng.
3. Có `--jobs`/`--watch`: nói rõ nút "Chụp lại" sẽ điều khiển thiết bị và xóa dữ liệu app; `--watch` tự chụp
   mỗi khi lưu file code của một màn (build trước nếu có `app.build`). Không tự thêm hai cờ này.
4. Đưa link http://localhost:<cổng> và nhắc các trang: Sơ đồ, Màn hình, Task (QC duyệt Đạt/Chưa đạt),
   Lượt chạy, Cảnh báo.
