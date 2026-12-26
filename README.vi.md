# Meatro Flow

[English](README.md) · **Tiếng Việt**

Bản đồ toàn bộ màn hình của app Android, iOS và web: mỗi màn có ảnh chụp thật, mỗi mũi tên
cho biết nút nào mở màn nào. Mỗi màn hình có sẵn đường đi [Maestro](https://maestro.dev), nên **một lệnh là chụp lại
đúng màn đó**, và mỗi task sửa lỗi gắn vào màn hình kèm cách đi tới nó.

![Sơ đồ màn hình, đường đi tới màn Thanh toán](docs/images/flow.png)

Có ba cách dùng, chung một bộ dữ liệu:

- **App Meatro Flow R** cho Linux, macOS, Windows: quản lý mọi project trên máy.
- **Lệnh `mflow`** cho terminal và CI, kèm **bản web** (`mflow serve`) xem bằng trình duyệt.
- **MCP** để agent (Claude Code, Codex, Cursor…) đọc bản đồ, sửa task và xin chụp lại.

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

## Ảnh chụp

Chụp từ app với project mẫu `examples/shop`. Giao diện trong ảnh là tiếng Anh; ảnh màn hình bên trong là ảnh minh họa.

**Trang đầu**: mọi project trên máy, việc đang chờ bạn, cách nối agent.

![Trang đầu với danh sách project](docs/images/home.png)

**Trạng thái của màn**: giỏ trống, có hàng, mã giảm giá sai nằm chung một cụm. Khung bên phải có hàng ảnh các trạng thái,
bấm để xem và ghi task cho từng trạng thái.

![Cụm trạng thái của màn Giỏ hàng](docs/images/states.png)

**Khoanh vùng cần sửa**: kéo lên ảnh, ô nhập hiện ngay cạnh vùng. Bấm vào vùng đã có để sửa.

<img src="docs/images/region.png" alt="Khoanh vùng và tạo task trên ảnh màn hình" width="430">

**Lưới màn hình**: lọc nhanh màn cần chụp lại, đổi ở lượt gần nhất, lỗi đường đi, có task mở.

![Lưới màn hình theo nhóm](docs/images/screens.png)

**Bảng task**: kéo thả đổi trạng thái, ảnh cắt đúng vùng lỗi. Cột *Chờ kiểm tra* mở ảnh trước và sau để chấm Đạt hoặc Chưa đạt.

![Bảng task](docs/images/tasks.png)

**EVD**: ảnh và video chụp từ bản build đang test, gom theo bản build. Khoanh lỗi ngay trên ảnh, lỗi vào thẳng bảng task.

![Lưới ảnh EVD theo bản build](docs/images/evd.png)

**So sánh phiên bản**: song song, trượt, hoặc ảnh khác biệt. Khung cam là vùng thay đổi.

![So sánh trước và sau khi sửa](docs/images/compare.png)

![Ảnh khác biệt theo pixel](docs/images/compare-diff.png)

**Lượt chụp**: màn nào đổi, màn nào lỗi. Màn lỗi cho biết bước Maestro lỗi và kẹt ở nút nào, có nút Tạo task.

![Lượt chụp với màn lỗi đường đi](docs/images/runs.png)

**Làm việc giữa hai máy**: chia sẻ project cho máy khác qua mạng nội bộ, Cloudflare hoặc ngrok.

<img src="docs/images/host.png" alt="Hộp Cho máy khác kết nối" width="620">

## App desktop

App **Meatro Flow R** quản lý mọi project trên máy ở một nơi. Dữ liệu nằm ngoài source code (xem *Dữ liệu ở đâu* bên dưới);
project chỉ làm việc với app qua **MCP** (agent) hoặc **CLI** `mflow` (terminal, CI), không phải chép skill vào repo.

- **Trang đầu**: mọi project và việc đang chờ bạn (câu hỏi của agent, xin chụp, task chờ kiểm tra, lượt chụp lỗi).
- **Trang Agent** của mỗi project: nhắn việc, giao task, trả lời câu hỏi, duyệt lượt chụp và chọn máy.
- **Trong project**: thanh bên là cây màn hình (chấm vàng = cần chụp lại, đỏ = lượt gần nhất lỗi), panel dưới có Vấn đề và Log chụp.
  `Ctrl+P` tìm màn/task/project, `Ctrl+Shift+P` chạy lệnh, `Ctrl+B` ẩn thanh bên, `Ctrl+J` ẩn panel (macOS: `Cmd`). Đổi theme
  ở góc phải thanh trạng thái.
- Đóng cửa sổ là thoát app, agent mất kết nối tới khi mở lại. Đang chụp thì app hỏi trước khi thoát.
- App dùng cổng 4610 (đổi bằng biến `MFLOW_APP_PORT`), chỉ nhận kết nối từ chính máy này. Mở http://127.0.0.1:4610 bằng
  trình duyệt là có bản web. Cổng bận thì app dùng cổng trống kế tiếp và ghi rõ ở trang Hướng dẫn.
- Ảnh chụp lưu dạng WebP không mất dữ liệu; lần chụp đầu đổi luôn ảnh PNG cũ của project. Bản Electron 0.5.0 không so sánh
  được ảnh WebP, nên đã chụp bằng bản Rust thì đừng quay lại bản cũ cho project đó.

### Dữ liệu ở đâu

Dữ liệu của mỗi project nằm ở `~/.meatro-flow/projects/<id>/`, không ghi gì vào source code. Đổi chỗ bằng biến `MFLOW_DATA_DIR`.

- **Tạo project**: kéo thư mục source code vào trang đầu, hoặc bấm *Chọn thư mục source code…*. App tự đọc loại app
  (Android, iOS, web), id và tên từ file build; đọc không ra mới hỏi. Terminal: `mflow init`, hoặc `meatro-flow-r <thư mục>`.
- **Worktree và bản clone** của cùng một repo (cùng `origin` hoặc cùng `.git`) dùng chung một bộ dữ liệu. Agent làm ở worktree
  nào thì code được đọc và build từ worktree đó. Monorepo: mỗi thư mục app là một project.
- **Project cũ** còn `.mflow/` trong source vẫn dùng được tại chỗ. Trang đầu có nút *Chuyển ra ngoài source…*
  (`mflow projects move <id>`): chép, so lại từng file rồi mới dùng bản mới. Bản trong source giữ nguyên tới khi bạn bấm
  *Xóa bản cũ trong source…*.
- Agent sửa bản đồ bằng tool MCP `read_file`, `write_file`; terminal dùng `mflow where` để biết thư mục.
- Dữ liệu không còn đi theo git: máy khác hoặc đồng nghiệp không tự thấy, sao lưu thì chép thư mục trên. Bản Electron 0.5.0
  và CLI cũ không đọc được project đã chuyển.

Tài liệu bên dưới viết `.mflow/…` là nói thư mục dữ liệu này.

### Nối agent qua MCP

App phải đang mở. Chạy một lần cho mọi project (đúng địa chỉ ở trang đầu của app):

```bash
claude mcp add --transport http --scope user meatro-flow http://127.0.0.1:4610/mcp   # Claude Code
codex mcp add meatro-flow --url http://127.0.0.1:4610/mcp                             # Codex
```

Cursor và agent khác: xem mục "Kết nối agent" ở trang đầu của app. Rồi mở agent trong thư mục app và nhắn
"Nhận việc từ app Meatro Flow". Agent không tự chạy khi bạn nhắn: nó phải đang mở và đang chờ việc.

| Nhóm | Tool |
|---|---|
| Project | `list_projects`, `init_project`, `project_status`, `guide` |
| Màn hình | `find_screens`, `show_screen`, `validate`, `diff_screen` |
| Chụp | `capture` (Android/iOS: app hỏi bạn trước), `wait`, `get_run` |
| Task | `list_tasks`, `get_task`, `create_task`, `resolve_task` |
| Người dùng | `wait_for_user`, `ask_user`, `notify_user` |

Agent chỉ có CLI: `mflow guide` in cùng nội dung hướng dẫn.

### Plugin Claude Code

Dành cho người làm việc trong Claude Code bằng lệnh `mflow`, không cần mở app. Plugin dùng `mflow` đi kèm app, nên
[cài app](#cài-đặt) trước; để `mflow` ở chỗ khác thì đặt biến `MFLOW_BIN`.

```
/plugin marketplace add dungkhoai/meatro-flow
/plugin install meatro-flow@meatro-tools
# một bước (Claude Code 2.1.275+):
/plugin install meatro-flow --marketplace dungkhoai/meatro-flow
```

| Lệnh | Việc |
| --- | --- |
| `/meatro-flow:setup` | Tích hợp vào app đang mở: tạo project, thêm SDK, tìm màn và nút trong code, khai báo, validate |
| `/meatro-flow:capture [màn…\|--stale\|--all]` | Chụp lại (mặc định màn cần chụp lại), hỏi trước khi xóa dữ liệu app |
| `/meatro-flow:fix [N-id\|next]` | Sửa task: ảnh vùng lỗi, `file:dòng`, sửa, chụp lại, diff, resolve |
| `/meatro-flow:viewer [--jobs]` | Mở bản web |
| `/meatro-flow:status` | Tóm tắt task chờ QC, màn cần chụp, lỗi đường đi, cảnh báo |

Skill `meatro-flow:meatro-flow` tự dùng khi Claude sửa màn hình, giữ bản đồ khớp code. Đang dùng plugin 0.5.0 trở xuống thì cập nhật:
`claude plugin marketplace update meatro-tools`, rồi `claude plugin update meatro-flow@meatro-tools`. Bản cũ mang CLI viết bằng JS, không đọc
được project có dữ liệu ngoài source.

### Làm việc giữa hai máy

Máy có project và thiết bị là **máy host**, máy kia là **client**. Cả hai chạy Meatro Flow R.

1. Máy host: trang Project → **Cho máy khác kết nối…** → chọn đường kết nối → **Bật host** → đánh dấu project → điền tên người rồi **Tạo link**.
2. Client: trang Project → **Nối tới máy host…** → dán link. Nối được nhiều máy host cùng lúc.

Làm được cả trong app lẫn trên bản web. Máy client không mở được app thì chạy `mflow serve` rồi nối từ trình duyệt.

| Đường kết nối | Cần gì | Lưu ý |
|---|---|---|
| Mạng nội bộ | cùng Wi-Fi hoặc VPN | `http`, không mã hóa; cổng 4620 (đổi bằng `MFLOW_SHARE_PORT`), tường lửa phải cho qua |
| Cloudflare | cài `cloudflared`, không cần tài khoản | địa chỉ đổi mỗi lần bật; file tối đa 100 MB; Cloudflare chỉ dành loại tunnel này cho thử nghiệm |
| ngrok | cài `ngrok` và `ngrok config add-authtoken` | địa chỉ cố định; bản miễn phí giới hạn dung lượng và số yêu cầu mỗi tháng |

- Client làm được mọi việc trên project được chia sẻ, trừ chụp lại, mở màn trên thiết bị và hủy lượt chụp. Máy host chặn các việc này, không chỉ ẩn nút.
- **Người có link nhắn được cho agent, mà agent thì sửa code trên máy host.** Chỉ gửi link cho người bạn tin. Mỗi người một link, thu hồi riêng được.
- Dữ liệu nằm ở máy host. Client chỉ giữ tạm ảnh đã xem (tối đa khoảng 500 MB).
- Mạng nội bộ đang bật lúc tắt app thì lần sau tự bật lại. Cloudflare và ngrok thì phải bấm bật.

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

## Tích hợp vào một app

Cách nhanh nhất: nối agent qua MCP, mở agent trong thư mục app và nhắn "tạo bản đồ màn hình cho app này bằng Meatro Flow".
Làm tay thì theo các bước sau.

1. **Cài app** từ [Releases](https://github.com/dungkhoai/meatro-flow/releases/latest), có kèm lệnh `mflow`.
2. **Tạo project**: kéo thư mục source code vào trang đầu của app, hoặc chạy trong thư mục đó:
   ```
   mflow init                                                    # tự đọc loại app và id từ file build
   mflow init --platform android --app-id com.yourcompany.app    # khi không tự đọc được
   mflow init --platform web --url http://localhost:5173
   ```
   Không ghi gì vào source code. `mflow where` in ra thư mục dữ liệu vừa tạo.
3. **Thêm SDK**
   - Android: copy `sdk/android/meatroflow/src/main/java/dev/meatroflow/MeatroFlow.kt` vào module app
     (hoặc thêm `sdk/android/meatroflow` làm module). App dùng View XML thì không cần SDK, chỉ đặt id.
   - iOS: Xcode → Add Package Dependencies → Add Local… → chọn `sdk/ios`, rồi `import MeatroFlow`.
   - Web: copy `sdk/web/meatroflow.js` (và `.d.ts`) vào `src/`, rồi `<main {...mflowScreen('cart')}>`.
     SDK gắn thuộc tính HTML `id` vì Maestro web đọc `id` trước `aria-label`/`data-testid`. Seed và
     `app.launchArgs` đi qua query URL. Chi tiết: `skill/meatro-flow/references/web.md`.
4. **Gắn id và khai báo màn hình**: theo `CONVENTIONS.md`, hoặc nhờ agent: "gắn mflow cho toàn bộ màn hình hiện có".
   Agent đọc cách làm bằng tool `guide` (CLI: `mflow guide`).
5. **Kiểm tra và chụp**:
   ```
   mflow validate --code
   mflow capture --all
   mflow serve
   ```

## Lệnh

| Lệnh | Việc nó làm |
| --- | --- |
| `mflow init [--platform android\|ios --app-id <id>]` | Tạo project cho source code đang đứng, dữ liệu nằm ngoài source |
| `mflow init --platform web --url <url>` | Như trên, cho app web |
| `mflow where` | In thư mục dữ liệu của project |
| `mflow guide [<mục>]` | Hướng dẫn cho agent chỉ dùng CLI |
| `mflow validate [<màn...>] [--code]` | Kiểm tra bản đồ màn hình; `--code` đối chiếu id trong source. Có `<màn>`: mọi lỗi + cảnh báo của riêng màn đó. Lỗi kèm file khai báo |
| `mflow status` | Tóm tắt gọn: lượt chụp gần nhất (lỗi), task chờ QC/đang mở, màn cần chụp lại, lỗi bản đồ |
| `mflow show <màn>` | Một màn: file khai báo, đường đi, vào từ đâu, nút, trạng thái, API/mock đã dùng, ảnh, task |
| `mflow split [--by-group]` | Tách khối `screens:` của screens.yaml cũ thành mỗi màn một file |
| `mflow mock [serve\|record <bộ>]` | Bộ mock API; chạy server mock để thử; ghi API thật thành mock |
| `mflow path <màn> [--yaml]` | In đường đi tới màn (dạng chữ hoặc flow Maestro) |
| `mflow open <màn> [--device <id>]` | Chạy app tới màn rồi dừng |
| `mflow capture <màn...> [--label "Build 1.4"]` | Một **lượt chạy**: tới từng màn, chụp, so với phiên bản trước; khác thì lưu thành phiên bản mới và đẩy task sang "chờ kiểm tra" |
| `mflow capture --stale [--build]` | Chỉ chụp màn cần chụp lại; `--build` chạy `app.build` trước |
| `mflow capture --changed [--base main]` | Chỉ chụp màn có file đã sửa (theo `git diff`) |
| `mflow capture --all [--devices auto] [--workers N]` | Chụp toàn bộ; nhiều máy hoặc web thì chạy song song |
| `mflow capture <tham số> --dry-run` | Chỉ in màn nào sẽ chụp, gộp thành flow nào (không chạy Maestro) |
| `mflow runs [<R-id>]` | Danh sách lượt chạy, hoặc chi tiết một lượt: màn đổi (vN → vM, % pixel khác), màn lỗi (step Maestro lỗi, kẹt ở nút nào) |
| `mflow versions <màn>` | Các phiên bản ảnh của màn và lượt chạy tạo ra |
| `mflow diff <màn> [vA] [vB]` | So 2 phiên bản theo pixel, xuất ảnh diff và khung vùng thay đổi |
| `mflow note <màn> "<nội dung>" [--element] [--region x,y,w,h] [--type] [--author]` | Tạo ghi chú/task; `--region` khoanh vùng trên ảnh (tỉ lệ 0..1). Trên viewer: kéo chuột trên ảnh |
| `mflow notes [--screen] [--status]` | Liệt kê task kèm đường đi tới màn |
| `mflow note-status <N-id> <open\|in_progress\|review\|done>` | Đổi trạng thái task |
| `mflow task <N-id> [--json]` | Ngữ cảnh cho agent: nội dung, `file:dòng`, đường đi, ảnh khung đỏ + **ảnh cắt vùng cần sửa** |
| `mflow next [--screen] [--type] [--json]` | Task tiếp theo cần làm, kèm ngữ cảnh như `task` |
| `mflow resolve <N-id> "<đã sửa gì>"` | Ghi cách sửa, chuyển task sang review |
| `mflow clean [--keep 3] [--runs 3] [--only <mục>] [--yes]` | Dọn dung lượng: ảnh trùng, ảnh cũ, log màn lỗi, tệp tạm. Không có `--yes` thì chỉ in ra sẽ xóa gì |
| `mflow graph [--out file.json]` | Xuất toàn bộ dữ liệu dạng JSON (cho viewer/công cụ; agent dùng `status`/`show` cho gọn) |
| `mflow serve [--port 4600] [--jobs] [--watch]` | Mở web viewer cho mọi project trên máy; `--jobs` cho phép chụp từ viewer, `--watch` tự chụp khi sửa code |
| `mflow projects [add <thư mục> \| move <id> \| remove <id>]` | Danh sách project; `move` chuyển `.mflow/` cũ trong source ra ngoài |
| `mflow lang [en\|vi]` | Ngôn ngữ của app và `mflow` (mặc định tiếng Anh) |

## Mỗi màn một file

App web hay app lớn có hàng trăm màn, mỗi màn vài trạng thái: một file `screens.yaml` dài hàng nghìn dòng vừa khó
sửa vừa tốn token khi agent đọc. Bản đồ vì vậy chia file:

```
.mflow/
  screens.yaml              # app + subflows (ngắn, ít đổi)
  screens/
    home.yaml               # id màn = tên file
    account/                # thư mục con = group mặc định
      login.yaml            # màn login và các trạng thái login@fail, login@locked...
      profile.yaml
```

Sửa màn nào chỉ mở file của màn đó. Agent dùng `mflow show <màn>` để biết file khai báo, màn nào trỏ tới, nút,
trạng thái, ảnh và task mà không phải đọc cả bản đồ; `validate` ghi kèm file của màn có lỗi. Sửa file của một màn
(steps, ready, trạng thái) sau lần chụp thì `capture --stale` chụp lại đúng màn đó. Repo đang dùng khối `screens:`
trong screens.yaml vẫn chạy; `mflow split` (hoặc `--by-group` để chia thư mục theo group) tách một lần, giữ comment.

## Trạng thái của màn

Một màn thường có nhiều dạng: giỏ trống / có hàng, danh sách chưa có đơn, tìm không thấy, form báo lỗi.
Khai báo chúng trong `states:` của màn: mỗi trạng thái có id `<màn>@<tên>`, ảnh, phiên bản và task riêng,
còn trên sơ đồ chúng nằm chung **một cụm, xếp hàng ngang** cạnh ảnh chính của màn. Panel của màn có hàng ảnh
các trạng thái, bấm để chuyển và ghi task cho đúng trạng thái.

```yaml
# .mflow/screens/cart.yaml: màn và mọi trạng thái của nó trong một file
name: Giỏ hàng
defaultState: Giỏ trống          # tên của ảnh chính
ready: txt_cart_empty
states:
  has_item:                      # cart@has_item: khác dữ liệu
    name: Có hàng
    requires: [cart_has_item]    # subflow seed: app tự nạp giỏ có hàng
    ready: cell_cart_item        # phần tử chỉ có ở trạng thái này
    actions:                     # nút chỉ có khi giỏ có hàng
      - { id: btn_checkout, label: Thanh toán, to: checkout }
  coupon_invalid:                # cart@coupon_invalid: khác thao tác, đi tiếp từ has_item
    name: Mã giảm giá sai
    from: has_item
    steps:
      - tapOn: { id: input_coupon }
      - inputText: SAIMA
      - tapOn: { id: btn_apply_coupon }
    ready: txt_coupon_error
```

Vào trạng thái bằng `requires` (dữ liệu khác), `steps` (thao tác trên màn) hoặc `from` (đi tiếp từ trạng thái
khác). Nút chỉ có ở một trạng thái thì đặt trong `actions` của trạng thái đó: đường tới Thanh toán tự đi qua
`cart@has_item` và kéo theo seed giỏ có hàng. Trạng thái chỉ khác thao tác được chụp chung flow với màn cha.

## Chụp nhanh và đúng màn

**Chọn đúng màn.** `--stale` (nút *Màn cần chụp lại* trên viewer) chỉ chụp màn: chưa có ảnh, lượt trước lỗi,
file code của màn sửa sau lần chụp gần nhất, hoặc có task dev báo đã sửa sau lần chụp. `--all` (*Chụp lại tất cả*)
chụp lại toàn bộ.

**Nhanh trên một máy.** App native chạy trên một thiết bị nên các màn phải chạy lần lượt; mflow giảm số lần
mở app thay vì chạy song song:

- Màn nằm trên đường tới một màn sâu hơn được chụp **dọc đường** trong cùng flow (chỉ khi đường đi và subflow
  giống hệt lúc chụp riêng, để ảnh không lệch). App mẫu: 16 ảnh (12 màn + 4 trạng thái) chỉ còn 9 lần mở app.
- Mọi flow của một lượt chạy trong **một lần gọi Maestro** (khởi động Maestro và driver một lần).
- Ảnh nào chụp xong được ghi ngay; flow dừng giữa đường thì các màn đã chụp trước đó vẫn được giữ.
- **Không lặp lại đăng nhập, seed dữ liệu** (khai báo trong `subflows:`):
  - `keep: true` (đăng nhập): mỗi máy chỉ chạy lần đầu, các flow sau cần đúng subflow đó thì mở lại app
    không xóa dữ liệu. App mẫu: login từ 8 lần còn 4.
  - `seed: true`: app bản debug tự nạp dữ liệu khi Maestro mở app với `mflow_seed=…` (`MeatroFlow.seed` trong SDK),
    không bấm UI, ảnh vẫn sạch.
  - `shell: ./seed.sh`: seed backend, chạy một lần cho cả lượt chụp.

  ```yaml
  subflows:
    login:         { file: subflows/login.yaml, keep: true }
    cart_has_item: { seed: true }
    orders:        { shell: ./scripts/seed-orders.sh }
  ```

**Màn lấy dữ liệu từ API.** Không chụp lúc còn loading: `mflowScreen("orders", loading = isLoading)` trong SDK
(đang tải thì id là `screen_orders__loading`, Maestro tự chờ), hoặc `ready: cell_order` trong file của màn.
API chậm: `timeout` cho màn hoặc `app.timeout`. API chập chờn: flow lỗi được chạy lại (`app.retries`, mặc định 1),
màn qua ở lần chạy lại được đánh dấu *chập chờn*. Dữ liệu đổi liên tục: mock API (mục dưới), `shell` reset dữ
liệu backend, `shotIgnore` cho vùng luôn đổi.

**Song song khi có thể.** Nhiều thiết bị: `--devices auto` (hoặc `--devices id1,id2`) chia flow cho từng máy,
flow lâu nhất trước. App web (`platform: web`, `url: …`): `--workers 10` chạy 10 trình duyệt headless cùng lúc.

**Job từ viewer.** `mflow serve --jobs` bật nút *Chụp lại* (thanh trên), *Chụp lại màn này* (panel màn) và
*Chụp lại n màn đang hiện* (trang Màn hình). Các job vào một hàng đợi, mỗi lúc chạy một job vì dùng chung thiết bị:

- Yêu cầu mới được gộp vào job đang chờ.
- Màn còn chờ chụp trong job đang chạy thì không chụp thêm lần nữa.
- Job nhỏ (người bấm 1–3 màn) chạy trước job lớn.

Tiến độ, màn đang chạy và log Maestro hiện ở thanh bên và trang Lượt chạy, có nút Hủy. `--watch` theo dõi file
code của các màn: lưu file xong 4 giây thì tự tạo job *Màn cần chụp lại*, build trước bằng `app.build` nếu có
khai báo (vd `./gradlew installDebug`). Job điều khiển thiết bị và xóa dữ liệu app, nên chỉ bật khi chạy `--jobs`.

## Mock API

Ảnh chụp với API thật đổi theo tồn kho, giờ, trạng thái đơn; mỗi lượt lại thành phiên bản mới. Bật `app.mock`
thì lúc chụp mflow tự chạy một server mock, app gọi nó thay cho API thật, dữ liệu lấy từ file JSON của project:

```
.mflow/mocks/
  base/                       # bộ nền, luôn dùng
    GET products.json
    GET orders.json
  orders_empty/               # chỉ chứa API khác bộ nền
    GET orders.json           # { "method": "GET", "path": "/orders", "body": [] }
```

```yaml
# .mflow/screens.yaml
app:
  mock: { target: https://staging.example.com/api }   # target chỉ để `mflow mock record`
subflows:
  orders_empty: { mock: true }
```

```yaml
# .mflow/screens/orders.yaml
states:
  empty: { name: Chưa có đơn, requires: [orders_empty], ready: txt_orders_empty }
```

- **Agent viết mock ngay lúc đọc code** để khai báo màn: từ lời gọi API (Retrofit, URLSession, fetch…) và model/DTO
  trả về. Không cần chạy app hay gọi API thật để lấy dữ liệu, và không dựng lại ở mỗi lần chụp.
- **Chọn bộ theo trạng thái/flow** qua `requires`, giống seed. Mỗi flow nhận địa chỉ riêng
  (`http://localhost:4010/_mflow/base+orders_empty`) qua launch argument `api` (web: query URL), nên chạy song song
  không lẫn dữ liệu. App đọc bằng `MeatroFlow.apiBase(...)` / `apiBase('/api')` của SDK.
- Android: mflow tự `adb reverse` cổng, bản debug cần cho phép cleartext tới localhost. Web: server mock bật CORS.
- API chưa có mock được báo trong lỗi của màn: `API chưa có mock: GET /me (thêm .mflow/mocks/base/GET me.json)`.
- Khi code không đủ để biết response: `mflow open <màn> --record <bộ>` hoặc `mflow mock record <bộ>` ghi API thật
  thành file mock.

Chi tiết cách viết: `skill/meatro-flow/references/mocks.md`.

## Phiên bản ảnh và lượt chạy

Mỗi lần `mflow capture` là một lượt chạy (`R-20261207-103000`), ghi lại branch@commit, thiết bị và kết quả
từng màn. Ảnh chỉ thành **phiên bản mới** (v1, v2, …) khi khác bản trước quá ngưỡng, có bỏ qua thanh trạng
thái nên giờ/pin đổi không tạo bản mới. Màn chạy lỗi giữ lại output Maestro (step lỗi, ảnh lúc dừng) và
cho biết kẹt ở nút nào trên màn nào.

Ảnh lưu trong `.mflow/shots/`, dạng WebP không mất dữ liệu, mỗi phiên bản đúng một file:

```
shots/
  index.json                         # mỗi màn: danh sách phiên bản (v, hash, file, giờ chụp, lượt, commit, % khác)
  cart.webp                          # ảnh mới nhất, đường dẫn cố định
  versions/cart/                     # các bản trước đó
    cart_20261207-120301_v001.webp   # <màn>_<giờ chụp UTC, giống id lượt chạy>_vNNN.webp
```

Xếp theo tên file là theo thời gian. Task lưu hash ảnh lúc báo, nên *Trước / sau* và `mflow diff` tìm đúng phiên
bản qua `index.json`, không phụ thuộc tên file. Ảnh PNG của bản cũ vẫn đọc được, và được đổi sang WebP ở lần chụp kế tiếp.

Cấu hình (đều tùy chọn):

```yaml
# .mflow/screens.yaml
app:
  shotIgnore: [{ x: 0, y: 0, w: 1, h: 0.045 }]   # vùng bỏ qua khi so ảnh (mặc định: thanh trạng thái)
  shotThreshold: 0.001                           # > 0.1% pixel khác thì là phiên bản mới
  keepVersions: 5                                # số phiên bản giữ lại mỗi màn (bản mà task đang mở cần thì luôn giữ)
  keepRunArtifacts: 10                           # giữ log màn lỗi của bao nhiêu lượt chụp
```

```yaml
# .mflow/screens/home.yaml
shotIgnore: [{ x: 0, y: 0.1, w: 1, h: 0.25 }]    # banner tự chạy, giờ đếm ngược…
```

### Dọn dung lượng

`mflow clean` in ra từng mục chiếm bao nhiêu và sẽ xóa gì; thêm `--yes` để xóa. Trên app: nút **Dọn dung lượng…** ở trang
Lượt chụp hoặc cạnh project ở trang đầu. Ảnh mà task chưa xong còn cần để so trước/sau luôn được giữ. Ảnh EVD đã xong và ảnh
của màn đã xóa khỏi bản đồ chỉ bị dọn khi chọn riêng.

## Các trang

App và bản web có cùng các trang và chức năng. Khác nhau ở hai chỗ: trên web chọn thư mục source trong một hộp duyệt thư mục (trình duyệt
không cho kéo thả thư mục), và chế độ host chỉ bật được khi app đang mở, vì `mflow serve` không giữ đường kết nối.
**Bản web** dùng khi máy không mở được app, hoặc để xem nhanh bằng trình duyệt: đang mở app thì
vào http://127.0.0.1:4610, không thì chạy `mflow serve` rồi vào http://127.0.0.1:4600. Danh sách project dùng chung, lưu ở
`~/.config/meatro-flow/projects.json`; `mflow init` và `mflow serve` trong thư mục app tự thêm app đó. Đã có server chạy ở cổng 4600 thì `mflow serve`
ở app khác chỉ thêm app vào server đó. Với `--jobs`, job của các project chụp lần lượt vì dùng chung thiết bị.

Thanh hoạt động bên trái mở các trang (trang **Agent** xem ở mục *App desktop*):

- **Màn hình, Sơ đồ**: các màn và nút chuyển màn. Bấm một màn thì đường đi tới nó sáng lên (tick
  *Làm mờ màn không liên quan* để làm mờ phần còn lại), và dải **Chuỗi màn** hiện ở dưới: các màn dẫn tới nó, các màn đi tiếp được kèm nút phải bấm, các màn khác cũng dẫn vào. Bấm
  một màn trong chuỗi (hoặc ←/→) thì khung chi tiết đổi và sơ đồ chạy tới màn đó, luồng đang theo giữ nguyên;
  bấm đúp để chuyển sang luồng của màn đó.
  Màn có trạng thái là một cụm viền tím, các trạng thái xếp hàng ngang.
- **Màn hình, Lưới**: danh sách theo nhóm, lọc nhanh: đổi ở lượt gần nhất, lỗi đường đi, chưa có ảnh, có task mở.
- **Task**: nút **Thêm task** (`Ctrl+N`, trên web là `N`) mở form chọn màn, ghi nội dung và khoanh vùng nếu cần. Bảng Mở / Đang làm / Chờ kiểm tra / Xong, kéo thả để đổi trạng thái, bấm thẻ để mở chi tiết, ảnh cắt đúng vùng lỗi. Có thêm dạng **Danh sách**: mỗi task một dòng,
  bấm tiêu đề cột để sắp xếp, bấm ô trạng thái để đổi.
  Cột Chờ kiểm tra cho QC: **Kiểm tra** mở ảnh lúc báo cạnh ảnh mới, chấm **Đạt** hoặc **Chưa đạt** kèm lý do;
  **Kiểm tra lần lượt** đi hết cả cột bằng phím ←/→.
  Hệ thống tự cho biết vùng task có thay đổi hay không. Copy danh sách dạng Markdown để dán Jira/Slack.
- **EVD** (ảnh QC): lưới ảnh/video QC thêm từ bản build đang test (chọn file, kéo thả, `Ctrl+V`), gom theo bản build, màn hình,
  tình trạng, ngày hoặc người thêm. Bấm ảnh rồi kéo để khoanh lỗi, ←/→ để sang ảnh khác. Video: dừng đúng lúc lỗi, bấm
  *Khoanh lỗi ở khung hình này*. Lỗi vào thẳng bảng Task.
- **Lượt chụp**: từng lượt với màn đổi (ảnh trước → sau), màn lỗi (step lỗi, ảnh lúc dừng, nút **Tạo task**).
- **Hướng dẫn** (ⓘ): mọi lệnh `mflow` kèm ví dụ copy được, câu nhắn cho agent, phím tắt, cách làm từng việc. Có ô tìm.
- **Vấn đề** (panel dưới, `Ctrl+J`): kết quả `validate --code` và lỗi đường đi gần nhất.

Panel bên phải của mỗi màn có dải **phiên bản ảnh**; bấm một bản để mở màn so sánh: song song, trượt,
hoặc ảnh khác biệt.

## Agent sửa task

Khoanh vùng lỗi rồi bấm **Giao cho agent**: agent đang nối qua MCP nhận việc ngay. Hoặc bấm nút copy và dán vào agent.
Agent chỉ có CLI thì làm theo thứ tự:

```
mflow task N-1          # nội dung + file:dòng + đường đi + ảnh
                        # .mflow/generated/tasks/N-1.crop.png  (chỉ vùng cần sửa)
                        # .mflow/generated/tasks/N-1.png       (cả màn, khung đỏ)
# ... sửa code ...
mflow validate --code
mflow capture checkout --label "Sửa N-1"   # chụp lại: tạo phiên bản mới
mflow diff checkout     # xem đúng vùng đã đổi
mflow resolve N-1 "Thêm imePadding cho Column, nút Đặt hàng không còn bị che"
```

Mọi lệnh đọc dữ liệu có `--json` (`validate`, `path`, `notes`, `task`, `next`, `capture`, `note`, `resolve`, `runs`, `versions`, `diff`).
`mflow task` còn trả ảnh lúc báo (nếu màn đã được chụp lại) và lệnh `mflow diff` để so.
Với `capture --json`, log Maestro ra stderr, stdout chỉ có JSON.

## Cấu trúc thư mục dữ liệu

"commit" bên dưới chỉ áp dụng cho project cũ còn để `.mflow/` trong source.

```
.mflow/
  screens.yaml        # cấu hình app, subflow dùng chung (commit)
  screens/<id>.yaml   # mỗi màn một file: nút, chuyển màn, trạng thái; thư mục con = nhóm (commit)
  mocks/<bộ>/*.json   # mock API theo bộ, viết theo code gọi API (commit)
  notes.yaml          # ghi chú và task (commit)
  subflows/           # flow Maestro dùng chung: login, seed dữ liệu (commit)
  shots/              # ảnh mới nhất + index.json (commit)
    versions/<màn>/   # các bản trước: <màn>_<YYYYMMDD-HHMMSS>_vNNN.webp, giờ UTC (mặc định không commit, xem .gitignore)
  qc/                 # ảnh/video QC thêm: images.yaml + files/ (commit nếu cả team cần xem, video có thể nặng)
  runs/               # R-*.json: kết quả từng lượt chạy (commit)
    R-*/<màn>/        # output Maestro của màn lỗi (không commit)
  generated/          # flow Maestro, ảnh task, ảnh diff sinh tự động (không commit)
```

## Mã nguồn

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

## Chưa có trong bản này

Theo lộ trình trong tài liệu thiết kế: `mflow scan` (đọc code tự sinh screens.yaml), `verify` và
`explore` (kiểm chứng/khám phá chuyển màn khi chạy), vùng bấm trên ảnh,
đồng bộ Jira/GitHub Issues.
