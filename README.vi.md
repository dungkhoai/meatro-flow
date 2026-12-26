<div align="center">

<img src="docs/images/logo.png" width="96" alt="">

# Meatro Flow

**Bản đồ toàn bộ màn hình của app Android, iOS và web**

[![Release](https://img.shields.io/github/v/release/dungkhoai/meatro-flow?color=2f6fed)](https://github.com/dungkhoai/meatro-flow/releases/latest)
[![Build](https://img.shields.io/github/actions/workflow/status/dungkhoai/meatro-flow/rust.yml?branch=main&label=build)](https://github.com/dungkhoai/meatro-flow/actions/workflows/rust.yml)
![Platforms](https://img.shields.io/badge/desktop-Linux%20%7C%20macOS%20%7C%20Windows-444)
![Rust](https://img.shields.io/badge/built%20with-Rust-b7410e)

[Cài đặt](#cài-đặt) · [Xem thử](#xem-thử-ngay) · [Nối agent](#nối-agent) · [Ảnh chụp](#ảnh-chụp) · [Hướng dẫn](docs/guide.vi.md)

[English](README.md) · **Tiếng Việt**

![Sơ đồ màn hình, đường đi tới màn Thanh toán](docs/images/flow.png)

</div>

Mỗi màn có ảnh chụp thật, mỗi mũi tên cho biết nút nào mở màn nào. Mỗi màn hình có sẵn đường đi
[Maestro](https://maestro.dev), nên **một lệnh là chụp lại đúng màn đó**, và mỗi lỗi gắn vào màn hình kèm cách đi tới nó.

## Làm được gì

| | |
|---|---|
| **Bản đồ màn hình** | Mọi màn và trạng thái của nó (giỏ trống, mã giảm giá sai…), kèm các nút bấm để đi tới |
| **Chỉ chụp màn cần chụp** | Chụp lại một màn, các màn có code vừa sửa, hoặc tất cả; nhiều thiết bị hoặc web thì chạy song song |
| **So sánh phiên bản** | Song song, trượt, hoặc khác biệt theo pixel, có khung quanh vùng thay đổi |
| **Khoanh lỗi trên ảnh** | Kéo lên vùng lỗi để tạo task, rồi xem ảnh trước và sau để chấm Đạt hoặc Chưa đạt |
| **Agent làm việc được** | Claude Code, Codex, Cursor… đọc bản đồ, sửa task và xin chụp lại qua MCP |
| **Không đụng source code** | Dữ liệu nằm ngoài repo; chia sẻ project cho máy khác bằng link |

Có ba cách dùng, chung một bộ dữ liệu: **app desktop** (Meatro Flow R), **lệnh `mflow`** cho terminal và CI,
và **bản web** (`mflow serve`).

## Cài đặt

Tải ở trang [Releases](https://github.com/dungkhoai/meatro-flow/releases/latest). App đã kèm lệnh `mflow`, không cần Node.

| Máy | File | Cài |
|---|---|---|
| Ubuntu, Debian | `…-linux-amd64.deb` | `sudo apt install ./Meatro-Flow-R-*-linux-amd64.deb` |
| Linux khác | `…-linux-amd64.tar.gz` | giải nén rồi chạy `./install.sh`, cài vào `~/.local` |
| macOS (Apple Silicon, Intel) | `…-mac-arm64.dmg`, `…-mac-x86_64.dmg` | kéo vào Applications. Lần đầu: System Settings → Privacy & Security → **Open Anyway** |
| Windows | `…-win-x64.exe` | chạy bộ cài. SmartScreen: **More info → Run anyway** |

Bản macOS và Windows chưa ký số nên có cảnh báo ở lần mở đầu. File `SHA256SUMS.txt` để đối chiếu file tải về.
Bản `.deb` có sẵn lệnh `mflow`; máy khác thì trang **Hướng dẫn** trong app ghi sẵn dòng lệnh để dùng `mflow`.

Chụp màn hình cần thêm [Maestro](https://maestro.dev) (Java 17+), và `adb` cho Android hoặc Xcode cho iOS. App web chỉ cần
Maestro. Lấy khung hình từ video cần `ffmpeg`. Xem màn, task, EVD thì không cần gì thêm.

App và `mflow` mặc định là tiếng Anh. Đổi sang tiếng Việt: bấm **English** ở thanh trạng thái hoặc chạy `mflow lang vi`. Tài liệu này ghi tên nút theo tiếng Việt.

## Xem thử ngay

Tải mã nguồn về rồi mở project mẫu bằng lệnh `mflow` đã cài:

```
git clone https://github.com/dungkhoai/meatro-flow && cd meatro-flow
mflow serve --dir examples/shop      # bản web ở http://127.0.0.1:4600; hoặc kéo thư mục examples/shop vào app
```

App web chụp thật bằng Maestro, không cần thiết bị (app mẫu cần Node để chạy):

```
node examples/web-shop/serve.mjs &                               # app ở http://localhost:5180
mflow capture --all --dir examples/web-shop --workers 2          # Chromium headless song song
mflow serve --dir examples/web-shop
```

## Nối agent

Mở app, rồi chạy một lần cho mọi project (đúng địa chỉ ở trang đầu của app):

```bash
claude mcp add --transport http --scope user meatro-flow http://127.0.0.1:4610/mcp   # Claude Code
codex mcp add meatro-flow --url http://127.0.0.1:4610/mcp                             # Codex
```

Sau đó mở agent trong thư mục app của bạn và nhắn:

- "Tạo bản đồ màn hình cho app này bằng Meatro Flow", để bắt đầu một project mới.
- "Nhận việc từ app Meatro Flow", để sửa các task bạn gửi.

[Hướng dẫn](docs/guide.vi.md#nối-agent-qua-mcp) có danh sách tool và cách dùng [plugin Claude Code](docs/guide.vi.md#plugin-claude-code).
Muốn làm tay thì xem [Tích hợp vào một app](docs/guide.vi.md#tích-hợp-vào-một-app).

## Ảnh chụp

Chụp từ app với project mẫu `examples/shop`. Giao diện trong ảnh là tiếng Anh; ảnh màn hình bên trong là ảnh minh họa.

| **So sánh phiên bản**: khung cam là vùng thay đổi | **Bảng task**: mỗi thẻ có ảnh cắt đúng vùng lỗi |
|---|---|
| <a href="docs/images/compare.png"><img src="docs/images/compare.png" alt="So sánh trước và sau khi sửa"></a> | <a href="docs/images/tasks.png"><img src="docs/images/tasks.png" alt="Bảng task"></a> |
| **Lượt chụp**: màn nào đổi, màn nào lỗi và kẹt ở nút nào | **Khoanh vùng cần sửa**: kéo lên ảnh rồi ghi lỗi |
| <a href="docs/images/runs.png"><img src="docs/images/runs.png" alt="Lượt chụp với màn lỗi đường đi"></a> | <a href="docs/images/region.png"><img src="docs/images/region.png" alt="Khoanh vùng và tạo task trên ảnh màn hình" height="300"></a> |

<details>
<summary>Xem thêm ảnh</summary>

**Trang đầu**: mọi project trên máy, việc đang chờ bạn, cách nối agent.

![Trang đầu với danh sách project](docs/images/home.png)

**Trạng thái của màn**: giỏ trống, có hàng, mã giảm giá sai nằm chung một cụm. Khung bên phải có hàng ảnh các trạng thái,
bấm để xem và ghi task cho từng trạng thái.

![Cụm trạng thái của màn Giỏ hàng](docs/images/states.png)

**Lưới màn hình**: lọc nhanh màn cần chụp lại, đổi ở lượt gần nhất, lỗi đường đi, có task mở.

![Lưới màn hình theo nhóm](docs/images/screens.png)

**EVD**: ảnh và video chụp từ bản build đang test, gom theo bản build. Khoanh lỗi ngay trên ảnh, lỗi vào thẳng bảng task.

![Lưới ảnh EVD theo bản build](docs/images/evd.png)

**So sánh phiên bản**: song song, trượt, hoặc ảnh khác biệt. Khung cam là vùng thay đổi.

![Ảnh khác biệt theo pixel](docs/images/compare-diff.png)

**Làm việc giữa hai máy**: chia sẻ project cho máy khác qua mạng nội bộ, Cloudflare hoặc ngrok.

<img src="docs/images/host.png" alt="Hộp Cho máy khác kết nối" width="620">

</details>

## Tài liệu

| | |
|---|---|
| [Hướng dẫn Meatro Flow](docs/guide.vi.md) | Cài đặt và tra cứu: [App desktop](docs/guide.vi.md#app-desktop) · [Tích hợp vào một app](docs/guide.vi.md#tích-hợp-vào-một-app) · [Lệnh](docs/guide.vi.md#lệnh) · [Mỗi màn một file](docs/guide.vi.md#mỗi-màn-một-file) · [Trạng thái của màn](docs/guide.vi.md#trạng-thái-của-màn) · [Chụp nhanh và đúng màn](docs/guide.vi.md#chụp-nhanh-và-đúng-màn) · [Mock API](docs/guide.vi.md#mock-api) · [Phiên bản ảnh và lượt chạy](docs/guide.vi.md#phiên-bản-ảnh-và-lượt-chạy) · [Các trang](docs/guide.vi.md#các-trang) · [Agent sửa task](docs/guide.vi.md#agent-sửa-task) · [Cấu trúc thư mục dữ liệu](docs/guide.vi.md#cấu-trúc-thư-mục-dữ-liệu) |
| [Phát triển](docs/development.vi.md) | Build từ mã nguồn, đóng gói, sửa bản web |
| [CONVENTIONS.md](CONVENTIONS.md) | Quy ước đặt id và khai báo |
| [CHANGELOG.md](CHANGELOG.md) | Thay đổi của từng phiên bản |

## Sắp tới

Theo lộ trình trong tài liệu thiết kế: `mflow scan` (đọc code tự sinh screens.yaml), `verify` và
`explore` (kiểm chứng/khám phá chuyển màn khi chạy), vùng bấm trên ảnh,
đồng bộ Jira/GitHub Issues.
