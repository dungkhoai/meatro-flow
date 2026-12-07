# Meatro Flow

Bản đồ toàn bộ màn hình của app native Android/iOS: mỗi màn có ảnh chụp thật, mỗi mũi tên
cho biết nút nào mở màn nào. Mỗi màn hình có sẵn đường đi Maestro, nên **một lệnh là chụp lại
đúng màn đó**, và mỗi task sửa lỗi gắn vào màn hình kèm cách đi tới nó.

```
mflow capture checkout     # chạy app tới màn Thanh toán, chụp ảnh, so với ảnh cũ
mflow open checkout        # chạy tới màn đó rồi dừng để bạn thao tác
mflow note checkout "Nút Đặt hàng bị bàn phím che" --element btn_pay
mflow serve                # web viewer: sơ đồ, chi tiết màn, ghi chú
```

## Bộ base gồm gì

| Thư mục | Nội dung |
| --- | --- |
| `cli/` | Lệnh `mflow`: validate, path, open, capture, note, graph, serve |
| `viewer-src/` | Mã nguồn web viewer: React + React Flow, bố cục tự động bằng elkjs |
| `viewer/` | Bản build của viewer (commit sẵn, `mflow serve` dùng trực tiếp) |
| `sdk/android/` | `Modifier.mflowScreen` / `mflowAction` cho Compose |
| `sdk/ios/` | Swift package `MeatroFlow`: `.mflowScreen` / `.mflowAction` cho SwiftUI và UIKit |
| `skill/meatro-flow/` | Claude Code skill: khi Claude code màn hình sẽ tự gắn id, cập nhật `screens.yaml`, chạy validate |
| `templates/` | File mẫu cho `mflow init` |
| `examples/shop/` | App mẫu 13 màn hình để xem thử viewer |
| `CONVENTIONS.md` | Quy ước đặt id và khai báo cho team |

## Xem thử ngay

```
npm install
npm run demo               # mở http://127.0.0.1:4600 với app mẫu examples/shop
```

## Tích hợp vào một app

Yêu cầu: Node 18+, [Maestro](https://maestro.dev), emulator/thiết bị Android hoặc iOS Simulator (cần macOS).

1. **Cài CLI** (chọn một):
   - `npm install -D <đường dẫn hoặc git url tới meatro-flow>` rồi dùng `npx mflow ...`
   - hoặc `npm link` trong thư mục meatro-flow để có lệnh `mflow` global.
2. **Khởi tạo** trong thư mục gốc của app:
   ```
   mflow init --platform android --app-id com.yourcompany.app --name "Tên app"
   ```
   Lệnh tạo `.mflow/` (screens.yaml, notes.yaml, subflows/login.yaml, .gitignore) và cài skill vào
   `.claude/skills/meatro-flow/`.
3. **Thêm SDK**
   - Android: copy `sdk/android/meatroflow/src/main/java/dev/meatroflow/MeatroFlow.kt` vào module app
     (hoặc thêm `sdk/android/meatroflow` làm module). App dùng View XML thì không cần SDK, chỉ đặt id.
   - iOS: Xcode → Add Package Dependencies → Add Local… → chọn `sdk/ios`, rồi `import MeatroFlow`.
4. **Gắn id và khai báo màn hình**: theo `CONVENTIONS.md`. Dùng Claude Code thì skill tự làm phần này
   mỗi khi tạo hoặc sửa màn hình. Màn cũ có thể nhờ Claude: "gắn mflow cho toàn bộ màn hình hiện có".
5. **Kiểm tra và chụp**:
   ```
   mflow validate --code
   mflow capture --all
   mflow serve
   ```

## Lệnh

| Lệnh | Việc nó làm |
| --- | --- |
| `mflow init --platform android\|ios --app-id <id>` | Tạo `.mflow/` và cài skill |
| `mflow validate [--code]` | Kiểm tra screens.yaml; `--code` đối chiếu id trong source |
| `mflow path <màn> [--yaml]` | In đường đi tới màn (dạng chữ hoặc flow Maestro) |
| `mflow open <màn> [--device <id>]` | Chạy app tới màn rồi dừng |
| `mflow capture <màn...>` | Chạy tới từng màn, chụp, so với ảnh cũ, đẩy task sang "chờ kiểm tra" |
| `mflow capture --changed [--base main]` | Chỉ chụp màn có file đã sửa (theo `git diff`) |
| `mflow capture --all` | Chụp toàn bộ |
| `mflow note <màn> "<nội dung>" [--element] [--region x,y,w,h] [--type] [--author]` | Tạo ghi chú/task; `--region` khoanh vùng trên ảnh (tỉ lệ 0..1). Trên viewer: kéo chuột trên ảnh |
| `mflow notes [--screen] [--status]` | Liệt kê task kèm đường đi tới màn |
| `mflow note-status <N-id> <open\|in_progress\|review\|done>` | Đổi trạng thái task |
| `mflow task <N-id> [--json]` | Ngữ cảnh cho agent: nội dung, `file:dòng`, đường đi, ảnh khung đỏ + **ảnh cắt vùng cần sửa** |
| `mflow next [--screen] [--type] [--json]` | Task tiếp theo cần làm, kèm ngữ cảnh như `task` |
| `mflow resolve <N-id> "<đã sửa gì>"` | Ghi cách sửa, chuyển task sang review |
| `mflow graph [--out file.json]` | Xuất toàn bộ dữ liệu dạng JSON |
| `mflow serve [--port 4600]` | Mở web viewer |

## Agent sửa task

QA khoanh vùng lỗi trên viewer → bấm **Copy cho agent** → dán vào Claude Code. Skill hướng dẫn agent:

```
mflow task N-1          # nội dung + file:dòng + đường đi + ảnh
                        # .mflow/generated/tasks/N-1.crop.png  (chỉ vùng cần sửa)
                        # .mflow/generated/tasks/N-1.png       (cả màn, khung đỏ)
# ... sửa code ...
mflow validate --code
mflow capture checkout  # chụp lại để kiểm tra
mflow resolve N-1 "Thêm imePadding cho Column, nút Đặt hàng không còn bị che"
```

Mọi lệnh đọc dữ liệu có `--json` (`validate`, `path`, `notes`, `task`, `next`, `capture`, `note`, `resolve`).
Với `capture --json`, log Maestro ra stderr, stdout chỉ có JSON.

## Cấu trúc .mflow trong app

```
.mflow/
  screens.yaml        # màn hình, nút, chuyển màn (commit)
  notes.yaml          # ghi chú và task (commit)
  subflows/           # flow Maestro dùng chung: login, seed dữ liệu (commit)
  shots/              # ảnh mới nhất + index.json (commit hoặc lưu server)
    history/          # ảnh cũ (không commit)
  generated/          # flow Maestro sinh tự động (không commit)
```

## Phát triển viewer

```
npm run demo            # server API ở cổng 4600
npm run dev:viewer      # Vite dev server ở 5173, proxy /api và /shots sang 4600
npm run build:viewer    # build ra viewer/ (nhớ commit)
```

Trên viewer: bấm vào màn để xem chi tiết; **bấm hoặc kéo lên ảnh** để khoanh vùng, ô nhập hiện ngay
cạnh vùng; **bấm vào vùng đã có** để sửa nội dung, trạng thái, vẽ lại vùng hoặc xóa task.
Ctrl+Enter lưu, Esc hủy.

## Chưa có trong bản này

Theo lộ trình trong tài liệu thiết kế: `mflow scan` (đọc code tự sinh screens.yaml), `verify` và
`explore` (kiểm chứng/khám phá chuyển màn khi chạy), so ảnh theo pixel, vùng bấm trên ảnh,
server dùng chung cho team, đồng bộ Jira/GitHub Issues.
