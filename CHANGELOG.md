# Thay đổi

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
