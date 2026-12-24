# Cú pháp bản đồ màn hình

Hai loại file: `.mflow/screens.yaml` (cấu hình app và subflow dùng chung) và `.mflow/screens/<id>.yaml` (mỗi màn một file).
Xem nhanh một màn mà không đọc cả bản đồ: `mflow show <id>`.

## `.mflow/screens.yaml`

```yaml
app:
  id: com.example.shop      # applicationId (Android) hoặc bundle id (iOS). Bắt buộc.
  name: Shop                # tên hiển thị trên viewer
  platform: android         # android | ios
  root: home                # màn hiện ra đầu tiên khi mở app (sau splash). Bắt buộc.
  clearState: true          # xóa dữ liệu app trước mỗi lần chạy (mặc định true)
  build: ./gradlew installDebug   # lệnh build + cài app, chạy khi capture --build hoặc job từ viewer/--watch
  # platform: web + url: https://staging.example.com   → app web, chụp song song nhiều trình duyệt headless
  shotIgnore:               # vùng bỏ qua khi so ảnh, tỉ lệ 0..1 (mặc định: thanh trạng thái)
    - { x: 0, y: 0, w: 1, h: 0.045 }
  shotThreshold: 0.001      # tỉ lệ pixel khác tối thiểu để thành phiên bản mới
  keepVersions: 30          # số phiên bản ảnh giữ lại mỗi màn (dọn tay: mflow clean)
  keepRuns: 50              # số lượt chụp (runs/R-*.json) giữ lại; output Maestro của màn lỗi: keepRunArtifacts (10)
  timeout: 15000            # ms chờ mỗi màn hiện ra (màn gọi API chậm); bỏ trống = mặc định của Maestro
  retries: 1                # flow lỗi được chạy lại mấy lần (API chập chờn); 0 = không chạy lại
  launchArgs:               # truyền vào mọi launchApp (web: qua query URL), bản debug đọc bằng MeatroFlow.arg
    env: staging
  mock:                     # mock API lúc chụp (references/mocks.md); `mock: true` = mặc định
    target: https://staging.example.com/api   # API thật, chỉ để `mflow mock record`
    # arg: api   port: 4010   base: base   passthrough: false   host: <địa chỉ app gọi tới máy chạy mflow>

subflows:                   # bước chuẩn bị dùng chung (đăng nhập, dữ liệu mẫu), màn nào cần thì ghi vào requires
  login:
    file: subflows/login.yaml   # flow Maestro, đường dẫn tính từ .mflow/
    keep: true                  # trạng thái còn sau khi mở lại app → mỗi máy chỉ chạy lần đầu của lượt chụp
    description: Đăng nhập tài khoản test, kết thúc ở màn home
  cart_has_item:
    seed: true                  # không bấm UI: app tự nạp dữ liệu khi mở với mflow_seed=cart_has_item (SDK)
  orders:
    shell: ./scripts/seed-orders.sh   # chạy một lần mỗi lượt chụp trên máy chạy mflow (seed backend qua API)
  orders_empty:
    mock: true                  # bộ mock .mflow/mocks/orders_empty/ chồng lên bộ nền khi màn cần subflow này
```

## `.mflow/screens/<id>.yaml`: mỗi màn một file

Id màn = tên file (snake_case); code gắn `screen_<id>` vào view gốc. Thư mục con được (`screens/account/login.yaml`):
tên thư mục là `group` mặc định. Các trạng thái của màn nằm trong chính file đó. Không bọc thêm tầng `<id>:`.
Repo cũ khai báo trong khối `screens:` của screens.yaml vẫn đọc được; `mflow split [--by-group]` tách ra file.
Một id chỉ được khai báo ở một nơi.

```yaml
# .mflow/screens/<id>.yaml  (ví dụ gộp: các trường đều tùy chọn trừ name)
name: Thanh toán        # tên người dùng gọi
group: Mua hàng         # nhóm/tab/module, để lọc và tô trên viewer
description: ...        # tùy chọn
files:                  # file code dựng nên màn (dùng cho --changed và validate --code)
  - app/src/main/java/.../CheckoutScreen.kt
requires: [login]       # subflow chạy ngay sau launchApp khi đường đi qua màn này
deepLink: shop://checkout   # có deep link thì mflow mở thẳng, không bấm qua nhiều màn
ready: cell_order       # dữ liệu từ API: chờ phần tử này hiện (danh sách đã tải) rồi mới bấm tiếp / chụp
timeout: 20000          # ms, riêng màn này (ghi đè app.timeout)
shotIgnore:             # vùng nội dung tự đổi của riêng màn này (giờ, banner chạy, số ngẫu nhiên)
  - { x: 0, y: 0.1, w: 1, h: 0.25 }
actions:                # phần tử gây chuyển màn
  - id: btn_pay         # id gắn trong code (mflowAction / android:id / accessibilityIdentifier)
    label: Đặt hàng     # chữ trên nút, hiện trên mũi tên của sơ đồ
    to: order_success   # id màn đích
  - id: cell_product
    label: Sản phẩm
    to: product_detail
    steps:              # tùy chọn: thay cho tapOn mặc định, viết bằng lệnh Maestro
      - tapOn: { id: cell_product, index: 0 }
defaultState: Giỏ trống # tùy chọn: tên trạng thái của ảnh chính (mặc định "Mặc định")
states:                 # trạng thái khác của CÙNG màn (cùng screen_<id>), mỗi trạng thái một ảnh riêng
  has_item:             # id đầy đủ: cart@has_item
    name: Có hàng
    requires: [cart_has_item]   # khác dữ liệu: subflow riêng của trạng thái
    ready: cell_cart_item       # phần tử chỉ có ở trạng thái này (nên luôn có)
    actions:                    # nút chỉ có ở trạng thái này
      - { id: btn_checkout, label: Thanh toán, to: checkout }
  coupon_invalid:
    name: Mã giảm giá sai
    from: has_item              # đi tiếp từ trạng thái khác (mặc định: từ ảnh chính của màn)
    steps:                      # khác thao tác: lệnh Maestro chạy sau khi tới màn
      - tapOn: { id: input_coupon }
      - inputText: SAIMA
      - tapOn: { id: btn_apply_coupon }
    ready: txt_coupon_error
```

## mflow ghép đường đi như thế nào

1. Tìm đường ngắn nhất, xuất phát từ `app.root` (mở app) hoặc từ một màn có `deepLink`.
2. Gộp `requires` của mọi màn trên đường đi, chạy theo thứ tự ngay sau `launchApp`
   (`seed` đi theo `launchApp.arguments.mflow_seed`, `shell` chạy trước cả lượt).
3. Mỗi bước: chạy `steps` (hoặc `tapOn: {id}`) rồi `assertVisible: {id: screen_<đích>}`.
   Trạng thái (`cart@has_item`) là một bước ẩn từ màn cha: chạy `steps` của trạng thái rồi chờ `ready` của nó.
4. `capture` thêm `takeScreenshot` ở cuối. Flow sinh ra nằm ở `.mflow/generated/paths/`.

## Màn lấy dữ liệu từ API

Mặc định mflow coi là đã tới màn khi thấy `screen_<id>`, nên màn đang loading có thể bị chụp lúc còn skeleton.

1. **Chờ dữ liệu về.** Cách gọn nhất là SDK: `Modifier.mflowScreen("orders", loading = state.isLoading)` (Compose),
   `.mflowScreen("orders", loading: vm.isLoading)` (SwiftUI). Lúc đang tải, id là `screen_orders__loading`, Maestro
   tự chờ. Không sửa được code thì khai báo `ready: <id phần tử chỉ có khi đã có dữ liệu>` (ô đầu danh sách...).
   API chậm thì tăng `timeout` của màn hoặc `app.timeout`.
2. **API chập chờn.** Flow lỗi được chạy lại `app.retries` lần (mặc định 1) với app sạch, chỉ chụp các màn còn
   thiếu. Màn qua ở lần chạy lại được đánh dấu *chập chờn* trên trang Lượt chạy và cuối lệnh `capture`.
   Lỗi vì chờ `ready` quá lâu được báo riêng: "màn mở rồi nhưng dữ liệu chưa tải xong".
3. **Dữ liệu cố định để ảnh không lệch.** Dữ liệu thật đổi liên tục thì mỗi lượt đều thành phiên bản mới. Chọn:
   - **Mock API** (khuyên dùng): `app.mock` + file `.mflow/mocks/<bộ>/*.json` viết theo code gọi API, chọn bộ theo
     trạng thái qua subflow `mock`. mflow tự bật server mock lúc chụp và truyền địa chỉ cho app
     (`MeatroFlow.apiBase(...)`). Xem `references/mocks.md`.
   - Subflow `shell` reset dữ liệu backend trước mỗi lượt (khi phải chụp với backend thật/staging).
   - `shotIgnore` cho vùng luôn đổi (giờ, số dư, banner).

## Bỏ qua bước lặp lại (đăng nhập, dữ liệu mẫu)

Mặc định mỗi flow mở app với `clearState` rồi chạy lại mọi subflow trong `requires`, nên chụp 10 màn là
đăng nhập 10 lần. Ba cách bớt, chọn theo từng subflow:

| Khai báo | Khi nào dùng | Cách chạy |
|---|---|---|
| `keep: true` | Trạng thái còn sau khi tắt mở app (token đăng nhập) | Flow đầu trên mỗi máy chạy subflow; các flow sau chỉ cần đúng nhóm subflow `keep` đó thì mở lại app **không** clearState và bỏ qua nó. mflow tự xếp các flow này liền nhau. |
| `seed: true` (hoặc `seed: <tên>`) | App bản debug tự nạp được dữ liệu | `launchApp: {clearState: true, arguments: {mflow_seed: "login,cart_has_item"}}`. App gọi `MeatroFlow.seed(...)` (SDK) lúc khởi động. Không bấm UI, ảnh vẫn sạch vì vẫn clearState. Không dùng cho web. |
| `mock: true` (hoặc `mock: <bộ>`) | Dữ liệu đến từ API, bật `app.mock` | Không chạy gì thêm: địa chỉ API mock của flow gồm bộ nền + bộ này (`.../_mflow/base+orders_empty`). Rẻ nhất: chỉ là file JSON trong repo. |
| `shell: <lệnh>` | Dữ liệu nằm ở backend | Lệnh chạy một lần cho cả lượt chụp, trước khi mở app (`MFLOW_DEVICES`, `MFLOW_RUN` có trong env). Lệnh lỗi thì các màn cần nó báo lỗi, màn khác vẫn chụp. |

Ưu tiên `seed` khi sửa được code app (nhanh nhất, ảnh giống hệt chạy riêng). `keep` không cần sửa app nhưng
màn trong cùng phiên thấy dữ liệu do flow trước để lại (vd. đơn hàng vừa đặt), nên chỉ đánh dấu `keep` cho
subflow mà các màn sau không bị ảnh hưởng. Flow cần thêm subflow không `keep` (hoặc `seed`) luôn clearState.

Android (Activity.onCreate, bản debug):

```kotlin
if (BuildConfig.DEBUG && savedInstanceState == null) MeatroFlow.seed(intent) { name ->
    when (name) { "login" -> session.signInTestUser(); "cart_has_item" -> cart.add("DEMO-001") }
}
```

iOS (lúc khởi động, `#if DEBUG`): `MeatroFlow.seed { name in switch name { case "login": ...; default: break } }`.

## Trạng thái của màn (trống, có dữ liệu, lỗi, đang tìm...)

Một màn thường có nhiều dạng: danh sách trống / có dữ liệu, form báo lỗi, đang tìm không thấy, tab con,
chế độ sửa. Khai báo chúng trong `states:` của màn thay vì tạo màn mới: mỗi trạng thái có ảnh, phiên bản,
task và kết quả chụp riêng, còn trên viewer chúng nằm chung một cụm, xếp hàng ngang cạnh ảnh chính.

**Trạng thái hay màn riêng?** Cùng view gốc (cùng `mflowScreen`) mà hiển thị khác thì là trạng thái.
Dialog, bottom sheet hay màn có `mflowScreen` riêng thì là màn riêng. Ảnh của chính màn (id = tên file)
là trạng thái mặc định; đặt tên cho nó bằng `defaultState`.

**Id:** `<màn>@<trạng thái>`, ví dụ `cart@has_item`. Dùng id này ở mọi chỗ cần id màn: `mflow capture cart@has_item`,
`mflow open`, `mflow note cart@has_item "..."`, và `to:` của action ở màn khác (nút "Xem giỏ" sau khi thêm hàng
có thể trỏ thẳng `to: cart@has_item`).

**Cách vào trạng thái** (cần ít nhất một, nếu không validate cảnh báo "giống hệt màn mặc định"):

| Khai báo | Dùng khi | mflow làm gì |
|---|---|---|
| `requires: [subflow]` | Trạng thái do dữ liệu (trống / có hàng / hết hạn) | Chạy thêm subflow đó (seed/shell/ui) ở đầu flow, rồi đi tới màn như thường |
| `steps: [lệnh Maestro]` | Trạng thái do thao tác trên màn (tìm, mở tab con, nhập sai) | Tới màn, chạy `steps`, chờ `ready` rồi chụp |
| `from: <trạng thái khác>` | Đi tiếp từ một trạng thái khác | Vào trạng thái kia trước, rồi chạy `steps` của trạng thái này |

**`ready`:** id của phần tử chỉ có ở trạng thái này ("Giỏ hàng trống", dòng báo lỗi). Nên luôn khai báo: mọi trạng
thái dùng chung `screen_<id>`, không có `ready` thì không chắc ảnh chụp đúng trạng thái. `ready` của màn cha không
áp cho trạng thái, và khi chỉ đi qua màn cha để vào trạng thái thì mflow không chờ `ready` của màn cha
(giỏ trống không có ô hàng).

**Kế thừa từ màn cha:** `group`, `files` (cộng thêm `files` riêng nếu có), `shotIgnore` (cộng thêm), `timeout`.
Không kế thừa: `deepLink`, `actions`, `ready`. Nút chỉ có ở một trạng thái (Thanh toán khi giỏ có hàng) khai báo
trong `actions` của trạng thái đó, để đường tới màn đích tự đi qua trạng thái và kéo theo dữ liệu cần thiết.

**Chụp:** `--all` và `--stale` gồm cả trạng thái; `mflow capture cart` chỉ chụp ảnh mặc định, muốn cả cụm thì
liệt kê `mflow capture cart cart@has_item cart@coupon_invalid`. Trạng thái chỉ khác thao tác được chụp chung một
flow với màn cha (mở app một lần); trạng thái khác dữ liệu chạy flow riêng. Lỗi khi đang chạy `steps` của
trạng thái được báo `stuckAt.kind: state` ("tới màn rồi nhưng không vào được trạng thái").

## .mflow/notes.yaml

```yaml
notes:
  - id: N-1               # mflow tự cấp
    screen: checkout
    element: btn_pay      # tùy chọn: id phần tử bị lỗi
    region: { x: 0.03, y: 0.4, w: 0.94, h: 0.075 }  # tùy chọn: vùng khoanh trên ảnh, tỉ lệ 0..1
    shot: 2e1e5397        # mflow tự ghi: phiên bản ảnh lúc khoanh vùng
    type: bug             # bug | design | copy | question
    status: open          # open | in_progress | review | done
    text: Nút Đặt hàng bị bàn phím che
    author: qa.lan
    created: 2026-12-07T09:12:00Z
```

`mflow capture` chuyển task `open`/`in_progress` của màn sang `review` khi ảnh thay đổi.
