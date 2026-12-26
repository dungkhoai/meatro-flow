# Phát triển

[Về README](../README.vi.md) · [English](development.md)

App, CLI, MCP và server mock viết bằng Rust, dùng chung một lõi; giao diện app dùng gpui-kit. Bản web là React.

| Thư mục | Nội dung |
| --- | --- |
| `crates/core/` | Lõi: bản đồ màn, chụp, so ảnh, task, server HTTP + MCP, mock, host/client |
| `crates/cli/` | Lệnh `mflow` |
| `crates/app/` | App desktop `meatro-flow-r` |
| `viewer-src/`, `viewer/` | Bản web: mã nguồn React và bản build. Bản build được nhúng vào app và `mflow` |
| `sdk/android/` | `Modifier.mflowScreen` / `mflowAction` cho Compose |
| `sdk/ios/` | Swift package `MeatroFlow`: `.mflowScreen` / `.mflowAction` cho SwiftUI và UIKit |
| `sdk/web/` | `mflowScreen` / `mflowAction` / `seed` cho web (React, Vue, Svelte, Angular, JS thuần), không phụ thuộc gì |
| `skill/meatro-flow/` | Hướng dẫn cho agent, nhúng vào tool `guide` của MCP và `mflow guide` |
| `templates/` | File mẫu cho `mflow init` |
| `examples/` | App mẫu: `shop` (Android, 13 màn + 4 trạng thái), `web-shop` (web chạy thật) |
| `packaging/` | Đóng gói cho ba hệ điều hành |
| `plugins/`, `.claude-plugin/` | Plugin Claude Code (chỉ có skill và script gọi `mflow` đã cài) và marketplace |
| `CONVENTIONS.md` | Quy ước đặt id và khai báo cho team |

Cần [Rust](https://rustup.rs); `rust-toolchain.toml` tự chọn đúng bản.

```bash
# Ubuntu/Debian: sudo apt install libxkbcommon-x11-dev libxkbcommon-dev libwayland-dev libxcb1-dev libfontconfig-dev
cargo run --release -p meatro-flow-r     # mở app
cargo build --release --workspace        # target/release/{meatro-flow-r,mflow}
cargo test --workspace                   # test lõi, CLI, app
```

Đóng gói ra `target/dist/` sau khi build release: `packaging/linux.sh`, `packaging/mac.sh`, hoặc
`iscc /DVersion=<version> packaging\windows.iss`. `.github/workflows/rust.yml` chạy test, mở thử app và đóng gói trên cả ba hệ điều
hành mỗi khi đẩy nhánh `main`; đẩy tag `v*` thì tạo thêm GitHub Release.

Sửa bản web (cần Node 20+):

```
npm install
mflow serve --dir examples/shop    # server API ở cổng 4600
npm run dev:viewer                 # Vite ở 5173, proxy /api và /p/<id>/api… sang 4600 (mở /p/<id>/)
npm run build:viewer               # build ra viewer/ (nhớ commit), rồi build lại app và mflow
```
