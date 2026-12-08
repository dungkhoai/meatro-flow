# Thay đổi

## 0.3.0

- **Trạng thái của màn** (`states:`): một màn có nhiều dạng (trống / có dữ liệu / lỗi / tìm không thấy / form lỗi)
  khai báo trong màn đó, id `<màn>@<tên>`. Mỗi trạng thái có ảnh, phiên bản, task, kết quả chụp riêng.
  - Vào trạng thái bằng `requires` (dữ liệu), `steps` (thao tác trên màn) hoặc `from` (đi tiếp từ trạng thái khác);
    `ready` là phần tử chỉ có ở trạng thái đó. `defaultState` đặt tên cho ảnh chính.
  - Nút chỉ có ở một trạng thái khai báo trong `actions` của trạng thái; đường đi tự qua trạng thái đó.
  - Trạng thái chỉ khác thao tác chụp chung flow với màn cha; khác dữ liệu chạy flow riêng.
  - Lỗi trong `steps` báo `stuckAt.kind: state`. `validate` bắt `from` sai và trạng thái giống hệt mặc định.
  - Viewer: cụm trạng thái xếp hàng ngang trên sơ đồ, hàng ảnh trạng thái trong panel, nhãn trên trang Màn hình.
  - `mflow task` ghi rõ trạng thái và phần tử riêng của nó cho agent.
- **Tên file phiên bản ảnh**: `versions/<màn>/<màn>_<YYYYMMDD-HHMMSS>_vNNN.png` (giờ UTC như id lượt chạy).
  Tên cũ `vNNN-<hash>.png` tự đổi ở lần `capture` kế tiếp.
- Tài liệu: mục trạng thái trong README, `references/screens-yaml.md`, `android.md`, `ios.md`, skill và plugin
  (setup, capture, fix), CONVENTIONS.

## 0.2.0

- Viewer nhiều project: trang chọn project, đổi project ở thanh bên, `mflow projects`.
- Bỏ qua bước lặp lại: subflow `keep` (giữ phiên đăng nhập), `seed` (app tự nạp dữ liệu qua SDK), `shell`.
- Màn gọi API: `ready`, `timeout`, `loading` trong SDK, chạy lại flow chập chờn (`app.retries`), `app.launchArgs`.

## 0.1.0

- Bộ kit đầu tiên: `screens.yaml`, CLI `mflow` (path, open, capture, note, task, diff, runs, serve),
  phiên bản ảnh theo lượt chạy, viewer (sơ đồ, màn hình, task, lượt chạy, cảnh báo), hàng đợi job chụp,
  SDK Kotlin/Swift, skill và plugin Claude Code.
