---
description: Chụp lại màn hình app bằng Maestro - mặc định chỉ các màn cần chụp lại; nhận tên màn, --stale, --all, --build.
argument-hint: "[màn...] [--stale] [--all] [--build] [--label \"...\"]"
disable-model-invocation: true
---

# Chụp lại màn hình

Tham số: `$ARGUMENTS`. Trống thì dùng `--stale` (chỉ màn cần chụp lại).

Cách chạy, xin phép thiết bị và đọc kết quả: `${CLAUDE_PLUGIN_ROOT}/skills/meatro-flow/references/capture.md` (đọc trước khi làm).

1. Xem trước: `mflow capture <tham số> --dry-run` (màn nào, gộp thành flow nào). `--stale` in thêm lý do từng màn.
   Không có màn nào thì báo và dừng. Không dùng `mflow graph` để xem (in JSON của cả project).
2. Kiểm tra thiết bị (Android/iOS) hoặc dev server ở `app.url` (web). Thiếu thì báo lệnh cần chạy.
3. Xin phép một lần trong phiên (capture xóa dữ liệu app), nói rõ thiết bị nào.
4. Code vừa sửa mà app trên máy chưa build lại thì thêm `--build` (cần `app.build` trong `.mflow/screens.yaml`;
   chưa có thì hỏi lệnh build và ghi vào).
5. Chạy `mflow capture <tham số> --label "<việc vừa làm>"`. Chạy nền nếu nhiều màn. Nhiều thiết bị: `--devices auto`.
   "Cả các trạng thái" của màn: liệt kê thêm các id `<màn>@<tên>` (`mflow show <màn>` cho danh sách).
6. Báo kết quả: màn đổi (vN → vM, % khác), màn mới, màn lỗi kèm lý do và cách sửa theo bảng trong `capture.md`,
   màn chập chờn. Màn đổi ngoài ý muốn: `mflow diff <màn>` rồi mở ảnh diff.
