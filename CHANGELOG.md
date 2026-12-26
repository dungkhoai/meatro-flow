# Thay đổi

## 0.7.0

- **English by default**: the app, `mflow`, MCP, the agent guide, the plugin and the files created by `mflow init`. The app and `mflow` also
  come in Vietnamese: click the language in the status bar, or run `mflow lang vi`. The app switches at once, no restart needed.
- The README is in English (`README.md`), with a Vietnamese version in `README.vi.md`. The sample apps and screenshots are in English too.
- The web viewer's interface is still Vietnamese only; error messages from the server follow the language you chose.
- The macOS and Windows builds are not signed, so the system warns you the first time you open them.

Tiếng Việt:

- **Mặc định tiếng Anh**: app, `mflow`, MCP, hướng dẫn cho agent, plugin và file mẫu của `mflow init` đều bằng tiếng Anh. App và `mflow`
  đổi sang tiếng Việt được: bấm tên ngôn ngữ ở thanh trạng thái, hoặc `mflow lang vi`. App đổi ngay, không cần mở lại.
- README tiếng Anh (`README.md`), bản tiếng Việt ở `README.vi.md`. App mẫu và ảnh minh họa cũng chuyển sang tiếng Anh.
- Ai đang dùng tiếng Việt: sau khi cập nhật cần đổi lại ngôn ngữ một lần. Giao diện bản web vẫn là tiếng Việt, nhưng thông báo lỗi do
  server trả về theo ngôn ngữ đã chọn.

## 0.6.0

- **Meatro Flow R**: viết lại bằng Rust toàn bộ app desktop, CLI `mflow`, MCP, server mock và hàng đợi chụp. Giao diện gpui-kit, không còn Electron.
- **Dữ liệu nằm ngoài source code** (`~/.meatro-flow/projects/`), mọi worktree và bản clone của một repo dùng chung. Tạo project chỉ cần
  chọn hoặc kéo thư mục source. Project cũ chuyển bằng nút trên trang đầu hoặc `mflow projects move`.
- MCP thêm `read_file`, `write_file` để agent sửa bản đồ; `mflow where` in thư mục dữ liệu.
- Form thêm task riêng (`Ctrl+N`), bảng task có dạng danh sách; trang Ảnh QC đổi tên thành EVD.
- Ảnh chụp lưu dạng WebP không mất dữ liệu, mỗi bản một file, không còn bản trùng; `mflow clean` đổi ảnh PNG cũ và nén log lỗi.
- Không mất dữ liệu khi app, CLI và agent cùng ghi: khóa file chung, đang chụp thì không dọn hay chuyển dữ liệu, file YAML hỏng thì báo lỗi
  chứ không ghi đè. Ảnh JPEG, GIF của EVD hiện đúng chiều, khoanh được và có ảnh cắt cho agent.
- Server chỉ nhận yêu cầu gọi bằng localhost, địa chỉ IP hoặc tên máy này, chặn trang web lạ trỏ tên miền về máy.
- Trang Lượt chụp: thẻ màn lỗi không còn tràn ra ngoài khi đường đi dài.
- Bản web vẫn còn: mở http://127.0.0.1:4610 khi app đang chạy, hoặc `mflow serve`. Mã nguồn app Electron và CLI viết bằng JS đã bỏ khỏi repo.
- **Plugin Claude Code** dùng `mflow` đi kèm app thay cho CLI viết bằng JS; hướng dẫn lấy từ `mflow guide` nên luôn khớp bản đã cài. Cần cài app trước.
- Đóng gói `.deb`, `.tar.gz`, `.dmg` và bộ cài Windows trong `packaging/`.
- **Làm việc giữa hai máy**: máy có project bật chế độ host và gửi link; máy khác nối vào (chế độ client) là xem và sửa được task, EVD,
  nhắn agent trên project đó. Nối qua mạng nội bộ, Cloudflare hoặc ngrok; mỗi người một token, thu hồi riêng được. Client nối được nhiều
  máy host. Ở chế độ client các nút chụp lại và mở màn trên thiết bị bị tắt.

Lưu ý khi cài:

- Bản macOS và Windows chưa ký số nên hệ điều hành sẽ cảnh báo ở lần mở đầu.
- Lần chụp đầu và `mflow clean` đổi ảnh PNG sang WebP; bản Electron 0.5.0 không so sánh được ảnh WebP.

Bản web có đủ chức năng như app:

- Trang đầu: tạo project bằng cách chọn thư mục source code, chuyển dữ liệu cũ ra ngoài source rồi xóa bản cũ, nối tới máy host và cho
  máy khác kết nối. Mở được project của máy host ngay trên trình duyệt; token giữ ở server, không ra tới trang web.
- Task: dạng danh sách sắp xếp được, khung chi tiết riêng cho task, form thêm task (phím `N`).
- Sơ đồ: chuỗi màn xem lướt mà giữ nguyên luồng đang theo, bấm đúp để đổi luồng; làm mờ màn không liên quan là tùy chọn.
- Mở màn trên thiết bị; trang Ảnh QC đổi tên thành EVD.
- Sơ đồ màn hình hết lag với app lớn: thẻ dùng ảnh thu nhỏ (tạo ở luồng riêng, lưu lại cho lần mở sau), phóng to mới dùng ảnh gốc. Đo trên app 164 màn: kéo khi xem toàn cây từ 4 lên 60 hình/giây, RAM giao diện từ khoảng 930 xuống 330 MB.
- Bố cục sơ đồ tính ở luồng riêng; chọn màn hoặc đổi task chỉ vẽ lại thẻ thay đổi.

## 0.5.0

- **App desktop** (Electron) gom mọi project về một nơi: trang đầu có việc đang chờ ở mọi project, chạy ở khay hệ thống,
  thông báo khi agent hỏi.
- **MCP** ở `/mcp`: agent xem màn, sửa task, xin chụp, hỏi người dùng. Chụp trên Android/iOS phải được duyệt trên app.
- **Giao diện mới theo bố cục trình soạn code**: thanh hoạt động, thanh bên có cây màn hình, panel dưới (Vấn đề, Output),
  thanh trạng thái, theme tối/sáng/theo hệ thống. `Ctrl+P` tìm màn, task, project; `Ctrl+Shift+P` chạy lệnh;
  `Ctrl+B`, `Ctrl+J` ẩn/hiện thanh bên và panel. Tìm kiếm không cần gõ dấu. Trang Cảnh báo chuyển vào panel Vấn đề.
- **Ảnh QC**: QC thêm nhiều ảnh/video cùng lúc (chọn file, kéo thả, `Ctrl+V`), xem thành lưới ảnh liền nhau, gom theo bản
  build, màn hình, tình trạng, ngày hoặc người thêm. Bấm ảnh để mở chi tiết, kéo trên ảnh để khoanh lỗi; video thì dừng
  đúng lúc lỗi rồi khoanh trên khung hình đó. Lỗi là task (N-n) trên bảng Task chung, lọc được theo bản build. Ảnh chưa
  gắn màn vẫn giao được cho agent: `mflow task` và MCP `get_task` trả ảnh QC trước tiên.
- **Dọn dung lượng**: `mflow clean` (mặc định chỉ xem trước, `--yes` mới xóa) và nút *Dọn dung lượng…* ở trang Lượt chụp,
  trang đầu, `Ctrl+Shift+P`. Dọn ảnh lưu trùng, ảnh cũ, log của màn lỗi, tệp tạm; giữ ảnh mà task chưa xong còn cần.
- Ảnh mới nhất của màn chỉ lưu một lần (`shots/<màn>.png`), lúc có bản mới hơn mới chuyển vào `versions/`.
- **Chuỗi màn** dưới sơ đồ: chọn một màn là thấy chuỗi dẫn tới nó và các màn đi tiếp; bấm hoặc ←/→ để đi dọc luồng, không
  phải kéo sơ đồ hay tìm trên cây. Kéo mép để đổi độ cao, thu gọn được.
- Dropdown nhiều lựa chọn (màn hình, nhóm, nút, phiên bản ảnh, lượt chụp) có ô tìm, không cần gõ dấu; chọn màn có ảnh nhỏ
  kèm theo.
- Trang Lượt chụp: bấm ảnh lúc lỗi hoặc ảnh màn mới là xem ảnh lớn ngay trong app, ←/→ để qua ảnh khác.
- **Hướng dẫn** (biểu tượng ⓘ, ở mọi project và trang đầu): mọi lệnh `mflow` kèm ví dụ copy được, câu nhắn và tool cho agent, phím
  tắt, cách làm từng việc trong app. Có ô tìm. Test bảo đảm lệnh hoặc tham số mới đều có trong trang này.
- Link trong app không còn mở ra trình duyệt, trừ link tới trang web khác.
- **Kiểm tra lần lượt**: xem từng task chờ kiểm tra cạnh ảnh mới, phím ←/→, Đạt hoặc Chưa đạt kèm lý do.
- Sơ đồ và danh sách màn gộp thành trang **Màn hình** (Sơ đồ/Lưới). Hộp chụp ảnh cho chọn máy theo tên và nhắc dữ liệu app
  trên máy sẽ bị xóa; nối nhiều máy mà chưa chọn thì không chụp.
- **Trang Agent**: nhắn việc, giao task, trả lời câu hỏi.
- Bản cài cho **Linux, macOS (Apple Silicon và Intel), Windows**, build tự động khi đẩy tag `v*`.
- Windows: chạy được `maestro.bat`, hủy lượt chụp dừng hẳn Maestro, không nháy cửa sổ console.
- `mflow init` không còn chép skill vào `.claude/skills/`; hướng dẫn lấy qua MCP (tool `guide`) hoặc `mflow guide`.
- Server chặn yêu cầu ghi từ trang web khác (kiểm tra Origin).

## 0.4.1

Tối ưu luồng làm việc của agent (bớt token với app lớn):

- `mflow status`: tóm tắt gọn lượt chụp gần nhất, task chờ QC/đang mở, màn cần chụp lại, lỗi bản đồ. Lệnh
  `/meatro-flow:status` dùng lệnh này thay cho đọc `graph`/`notes --json`/`runs --json` của cả project.
- `mflow validate <màn...>`: vẫn báo mọi lỗi, nhưng cảnh báo chỉ của các màn vừa sửa.
- `mflow capture ... --dry-run`: xem trước màn nào sẽ chụp, gộp thành flow nào.
- Mỗi màn ghi lại API đã gọi và file mock đã dùng ở lần chụp gần nhất; `mflow show`, `mflow task` in ra, nên sửa màn
  biết ngay file mock cần sửa mà không phải dò cả thư mục `mocks/`.
- `--stale` phát hiện "sửa khai báo" theo nội dung khai báo của màn (hash), không theo giờ sửa file: git clone hay
  `mflow split` không làm mọi màn thành cần chụp lại.
- `runs/R-*.json` chỉ giữ 50 lượt gần nhất (`app.keepRuns`).
- Web: không mở được `app.url` thì báo "dev server/staging đã chạy chưa?" thay vì lỗi `launchApp` khó hiểu.
- Skill: `SKILL.md` gọn hơn (17 → 12 KB) vì phần chụp ảnh/đọc lỗi và sửa task tách sang `references/capture.md`,
  `references/tasks.md`; `/setup` chỉ đọc reference của đúng nền tảng; `/capture`, `/fix` trỏ tới reference thay vì
  chép lại nội dung; hướng dẫn chia thư mục `screens/` theo nhóm khi app quá ~30 màn.

## 0.4.0

- **Mỗi màn một file**: `.mflow/screens/<id>.yaml` chứa màn và mọi trạng thái của nó (id = tên file, thư mục con =
  group mặc định); `screens.yaml` chỉ còn `app` và `subflows`. Sửa màn nào chỉ mở file đó, agent không phải đọc cả
  bản đồ (app hàng trăm màn).
  - `mflow show <màn>`: file khai báo, đường đi, vào từ đâu, nút, trạng thái, ảnh, task.
  - `mflow split [--by-group]` tách khối `screens:` cũ ra file, giữ comment. Bản cũ vẫn đọc được.
  - `validate` ghi kèm file của màn có lỗi, báo id khai báo hai nơi. `capture --stale`/`--changed` tính cả việc
    sửa file khai báo của màn. Viewer hiện file khai báo trong panel của màn.
  - `mflow init` tạo `screens/home.yaml`. App mẫu `examples/shop`, `examples/web-shop` đã tách.
- **Mock API** (`app.mock`): lúc chụp mflow tự chạy server mock, dữ liệu từ `.mflow/mocks/<bộ>/*.json` trong repo,
  ảnh không đổi theo dữ liệu thật.
  - Chọn bộ theo trạng thái/flow qua subflow `mock: true` trong `requires`; bộ nền `base` luôn dùng, bộ sau đè bộ
    trước. Mỗi flow nhận địa chỉ riêng qua launch argument `api` (web: query URL), chạy song song không lẫn.
  - SDK: `MeatroFlow.apiBase(...)` (Android, iOS), `apiBase('/api')` (web). Android tự `adb reverse`; web có CORS.
  - API chưa có mock được báo trong lỗi của màn kèm file cần thêm (`mockMisses`).
  - `mflow mock` (liệt kê), `mflow mock serve`, `mflow mock record <bộ>`, `mflow open <màn> --record <bộ>`.
  - Skill: agent viết mock ngay khi đọc code khai báo màn (từ lời gọi API và model), không gọi API thật để lấy dữ
    liệu, không dựng lại mỗi lần chụp. `references/mocks.md`.
  - `examples/web-shop` có API giả (tồn kho, trạng thái đơn ngẫu nhiên) và bộ mock; chụp lại hai lần ảnh giữ nguyên.
- **Log gọn khi chụp**: chỉ in kết quả từng màn và dòng báo lỗi; `--verbose` để xem log Maestro. Output Maestro của
  màn lỗi chỉ giữ 10 lượt gần nhất (`app.keepRunArtifacts`).
- **App web** (`platform: web`) dùng được trọn vẹn:
  - SDK `sdk/web/meatroflow.js` (React, Vue, Svelte, Angular, JS thuần): `mflowScreen`, `mflowAction`, `seed`, `arg`.
    Gắn thuộc tính HTML `id` vì Maestro web đọc `id` trước `aria-label`/`data-testid`.
  - Seed và `app.launchArgs` đi qua query URL (`?mflow=1&mflow_seed=...`), SDK giữ trong `sessionStorage`.
  - `deepLink: /đường-dẫn` tương đối với `app.url`; `app.screenSize` (cỡ trình duyệt); không bỏ vùng thanh trạng thái.
  - `mflow init --platform web --url ...`; `validate --code` nhận `mflowScreen('id')` nháy đơn.
  - Viewer: thẻ ngang cho ảnh web, hiện trọn trang.
  - App mẫu chạy thật `examples/web-shop`, đã chụp bằng Maestro web 2.12.1 (12 màn gồm 4 trạng thái).
- **Sửa: chụp ảnh với Maestro 2.x mới.** Maestro không cho `takeScreenshot` ghi ra ngoài thư mục output của lượt
  chạy, nên mọi màn đều lỗi. mflow giờ dùng tên ảnh tương đối và lấy ảnh trong thư mục output (chạy được cả
  Maestro cũ lẫn mới, mọi nền tảng).
- Tài liệu: `references/web.md`, README, SKILL, skill setup/capture của plugin, CONVENTIONS.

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
