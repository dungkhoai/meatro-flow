# Chụp ảnh, mở màn, đọc kết quả

## Chạy

- Sau khi sửa code: `mflow capture --stale --build --label "<việc vừa làm>"`. `--stale` chỉ chụp màn cần chụp lại
  (file code hoặc file khai báo của màn sửa sau lần chụp, chưa có ảnh, lượt trước lỗi, task dev báo đã sửa);
  `--build` chạy `app.build` (build + cài app) trước. Muốn chụp màn cụ thể: `mflow capture <id...>`; `--all` chụp lại hết.
- Xem trước sẽ chụp gì: `mflow capture <tham số> --dry-run` (màn nào, gộp thành flow nào; không chạy Maestro).
  Đừng dùng `mflow graph` để xem: lệnh đó in JSON của cả project.
- Màn dọc đường được chụp chung một flow, cả lượt chỉ gọi Maestro một lần mỗi máy: gom các màn vào một lệnh, đừng
  chạy capture từng màn một. Màn có trạng thái: `mflow capture cart` chỉ chụp ảnh chính; liệt kê thêm `cart@has_item ...`.
- `mflow open <id>` chạy tới màn rồi dừng để người dùng thao tác (có `app.mock` thì server mock chạy tới khi Ctrl+C).
- Người dùng đang chạy `mflow serve --jobs` thì capture có thể được bấm từ viewer; đừng chạy song song cùng thiết bị.

## Thiết bị và xin phép

- Android `adb devices`, iOS `xcrun simctl list devices booted`. Không có thiết bị thì nói lệnh cần chạy, không bỏ qua
  im lặng. Nhiều máy: `--devices auto`.
- Lệnh chụp/mở **xóa dữ liệu app** (`clearState`): hỏi người dùng một lần trong phiên trước lần chạy đầu, nói rõ máy nào.
- Web (`platform: web`): trình duyệt headless, không cần thiết bị, nhưng dev server/staging ở `app.url` phải đang chạy
  (`curl -sI <app.url>`); `--workers N` chụp song song. Seed, `launchArgs`, địa chỉ mock đi qua query URL (`?mflow=1&...`).

## Đọc kết quả

Cuối lệnh có một dòng tổng kết và mỗi màn một dòng (`✓ x: v2 → v3 (1.2% pixel khác)`, `✗ y: <lý do>`).
Chi tiết: `mflow runs <R-id>` (thêm `--json` để có `failure`).

| Lý do / trường | Nghĩa | Sửa |
|---|---|---|
| `tapOn` lỗi, "Kẹt khi bấm X trên màn Y" | Thiếu hoặc đổi id nút | Gắn lại id trong code, hoặc sửa `actions` trong file của màn |
| "Không thấy màn X sau khi bấm Y" (`assertVisible screen_x`) | Bấm xong không tới màn x | Sai `to`, thiếu subflow trong `requires`, thiếu `mflowScreen` |
| `stuckAt.kind: state` | Tới màn rồi nhưng `steps` của trạng thái lỗi | Id ô nhập/nút trong `steps` sai hoặc đã đổi |
| `stuckAt.kind: ready`, "dữ liệu chưa tải xong" | Màn mở nhưng API chưa về hoặc lỗi | Mở ảnh lúc dừng (loading hay báo lỗi); chậm thì tăng `timeout`, không sửa nút |
| "API chưa có mock: GET /x (thêm .mflow/mocks/…)" (`mockMisses`) | App gọi API chưa có file mock | Đọc code gọi API và model, viết đúng file được gợi ý (`mocks.md`), chụp lại |
| "Không mở được <app.url>" (web) | Dev server chưa chạy | Hỏi lệnh dev server, chạy rồi chụp lại |

`failure.shot` là ảnh lúc dừng (trong `.mflow/runs/`): luôn mở ảnh đó trước khi kết luận.

- *Chập chờn* (`retried: true`, không lỗi): lần đầu lỗi, chạy lại thì qua, thường do API chậm/lỗi ngẫu nhiên. Báo
  người dùng màn đó, đề xuất `timeout`/`ready` hoặc dữ liệu cố định (mock API). Không coi là lỗi code UI.
- Login chạy lại ở mọi flow làm lượt chụp chậm: đề xuất `keep: true` hoặc `seed: true` cho subflow đó.

## Ảnh đổi

`mflow diff <màn>` so bản trước với bản hiện tại: tỉ lệ pixel khác, khung vùng đổi, ảnh diff (đỏ = khác). Mở ảnh diff để
chắc thay đổi nằm đúng chỗ, không làm vỡ phần khác. Ảnh luôn "đổi" vì giờ, banner chạy, số ngẫu nhiên: thêm
`shotIgnore` cho vùng đó trong file của màn. Cả màn đổi vì dữ liệu API khác mỗi lần: dùng mock API (`mocks.md`), không
dùng `shotIgnore` che cả màn.
