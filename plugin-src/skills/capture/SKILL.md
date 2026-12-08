---
description: Chụp lại màn hình app bằng Maestro - mặc định chỉ các màn cần chụp lại; nhận tên màn, --stale, --all, --build.
argument-hint: "[màn...] [--stale] [--all] [--build] [--label \"...\"]"
disable-model-invocation: true
---

# Chụp lại màn hình

Tham số: `$ARGUMENTS`. Trống thì dùng `--stale` (chỉ màn cần chụp lại).

1. Xem trước: `mflow capture` sẽ chạy những màn nào. Với `--stale` thì lấy danh sách và lý do bằng
   `mflow graph` (trường `stale` của từng màn) hoặc cứ chạy, CLI in lý do trước khi chụp.
   Không có màn nào thì báo và dừng.
2. **Thiết bị:** Android `adb devices`, iOS `xcrun simctl list devices booted`. Không có thiết bị thì báo lệnh
   cần chạy, không bỏ qua im lặng. App web (`platform: web`) không cần thiết bị nhưng cần dev server/staging ở
   `app.url` đang chạy (thử `curl -sI <app.url>`); chưa chạy thì hỏi lệnh dev server. Web dùng `--workers N`.
3. **Xin phép một lần trong phiên:** capture xóa dữ liệu app trên thiết bị (`clearState`). Hỏi trước lần chạy
   đầu tiên, nói rõ thiết bị nào.
4. Code vừa sửa mà app trên máy chưa build lại thì thêm `--build` (cần `app.build` trong `.mflow/screens.yaml`;
   chưa có thì hỏi lệnh build và ghi vào).
5. Người dùng nói chụp "cả các trạng thái" của một màn: liệt kê id màn và mọi `<màn>@<tên>` trong `states:`
   (`mflow capture cart cart@has_item ...`); `mflow capture cart` chỉ chụp ảnh mặc định.
   Chạy `mflow capture <tham số> --label "<việc vừa làm>"`. Chạy nền nếu nhiều màn. Nhiều thiết bị: `--devices auto`.
6. Báo kết quả theo lượt chạy (`mflow runs <R-id>`): màn đổi (vN → vM, % khác), màn mới, màn lỗi.
   - Màn đổi: `mflow diff <màn>` rồi mở ảnh diff để xác nhận vùng đổi đúng ý.
   - Màn lỗi: đọc `failure.step` / `failure.stuckAt` trong `mflow runs <R-id> --json`, mở `failure.shot`
     (trong `.mflow/runs/`), giải thích chuyển màn nào hỏng và đề xuất sửa.
     `stuckAt.kind: ready` = màn mở rồi nhưng dữ liệu API chưa về: kiểm tra API/tài khoản test, tăng `timeout`.
     Lỗi có `API chưa có mock: GET /x (thêm .mflow/mocks/<bộ>/GET x.json)` (`mockMisses`): đọc code gọi API đó và
     model trả về, viết đúng file được gợi ý (`references/mocks.md`), rồi chụp lại màn đó. Không gọi API thật.
     `stuckAt.kind: state` = tới màn rồi nhưng `steps` của trạng thái (`<màn>@<tên>`) lỗi: kiểm tra id trong steps.
   - Màn *chập chờn* (`retried: true`, không lỗi): lần đầu lỗi, chạy lại thì qua, thường do API. Báo riêng,
     đề xuất `ready`/`timeout` hoặc dữ liệu cố định (mock API `app.mock`, subflow `shell`).
   - Login chạy lại ở mọi flow làm lượt chụp chậm: đề xuất `keep: true` hoặc `seed: true` cho subflow đó.
