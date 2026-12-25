---
name: meatro-flow
description: Giữ bản đồ màn hình (.mflow/screens.yaml + .mflow/screens/<màn>.yaml) khớp với code app Android/iOS native hoặc app web. Dùng khi tạo, sửa, đổi tên hoặc xóa một màn hình, trang/route, dialog, bottom sheet, modal; khi thêm hoặc đổi nút, tab, ô danh sách gây chuyển màn; khi đổi navigation, deep link, điều kiện vào màn (đăng nhập, dữ liệu); khi người dùng báo lỗi hoặc muốn ghi chú trên một màn hình; khi cần chụp lại ảnh màn hình, mở app tới một màn, hoặc hỏi "màn X vào từ đâu". Chỉ áp dụng cho repo có thư mục .mflow/.
---

# Meatro Flow

Repo này dùng Meatro Flow: mỗi màn hình có id cố định, mỗi nút chuyển màn được khai báo trong bản đồ màn hình
(`.mflow/`), và `mflow` tự ghép đường đi Maestro để tới bất kỳ màn nào và chụp ảnh.
Sơ đồ chỉ đúng khi code và bản đồ thay đổi cùng nhau. Việc của bạn là giữ chúng khớp
trong cùng một thay đổi, không để lại cho người khác.

Bản đồ chia file để chỉ đọc phần cần sửa:
- `.mflow/screens.yaml`: chỉ `app` và `subflows` (ngắn).
- `.mflow/screens/<id>.yaml`: một màn và mọi trạng thái của nó (id = tên file, thư mục con = nhóm).
- `.mflow/mocks/<bộ>/*.json`: mock API (`references/mocks.md`).

**Không đọc cả thư mục `screens/` hay `mocks/`** (app lớn có hàng trăm màn). Cần biết về màn X thì chạy `mflow show X`:
file khai báo, đường đi, màn nào trỏ tới (vào từ đâu), nút, trạng thái, API và file mock màn đã dùng ở lần chụp gần
nhất, ảnh, task; rồi chỉ mở các file đó. Tìm màn theo file code:
`grep -rl "CheckoutScreen" .mflow/screens`. Ai trỏ tới X: `grep -rln "to: X\b" .mflow/screens`. Danh sách id: `ls -R .mflow/screens`.
Repo cũ còn khối `screens:` trong screens.yaml vẫn chạy; đề xuất `mflow split` một lần để tách.
Cú pháp đầy đủ: `references/screens-yaml.md`.
Mẫu code: chỉ đọc file của nền tảng đang dùng (`app.platform`): `references/android.md`, `ios.md` hoặc `web.md`.
Đọc reference khi cần đến, không đọc hết trước.

<!-- mflow-cli -->
Lệnh `mflow` là CLI của Meatro Flow. Không có trên PATH thì hỏi người dùng đường dẫn: app
Meatro Flow R kèm sẵn lệnh này, trang Hướng dẫn trong app ghi đúng dòng cần chạy. Không tự cài gói lạ.
<!-- /mflow-cli -->

## Khi tạo màn hình mới

1. Chọn id snake_case, tiếng Anh, theo nghĩa màn hình: `checkout`, `order_detail`, `edit_profile`.
   Không dùng số thứ tự hay tên class (`screen2`, `CheckoutActivity`).
2. Gắn id vào view gốc của màn:
   - Compose: `Modifier.mflowScreen("checkout")` trên composable ngoài cùng của màn.
   - View XML: `android:id="@+id/screen_checkout"` trên layout gốc.
   - SwiftUI: `.mflowScreen("checkout")` trên view ngoài cùng.
   - UIKit: `mflowScreen("checkout")` trong `viewDidLoad`.
   - Web: `<main {...mflowScreen('checkout')}>` (React; Vue `v-bind`) với `sdk/web/meatroflow.js`. SDK gắn thuộc
     tính HTML `id`, vì Maestro web đọc `id` trước `aria-label` và `data-testid`. Mỗi route là một màn.
   Dialog, bottom sheet, modal, màn full-screen trong tab đều tính là màn hình riêng.
   Màn tải dữ liệu từ API (có trạng thái loading/skeleton): truyền trạng thái đó vào
   `mflowScreen("orders", loading = state.isLoading)` / `.mflowScreen("orders", loading: vm.isLoading)` /
   UIKit gọi lại `mflowScreen("orders", loading: false)` khi dữ liệu về. View XML không có SDK thì khai báo
   `ready: <id phần tử chỉ có khi đã có dữ liệu>` trong file của màn.
3. Tạo file `.mflow/screens/<id>.yaml`: `name` (tên hiển thị tiếng Việt, như người dùng gọi), `group`, `files` (mọi
   file code dựng nên màn, tính từ thư mục gốc app), `requires`, `deepLink` nếu có, và `actions`. Không bọc thêm
   tầng `<id>:`. Chỗ đặt file: repo đã chia thư mục con (`ls .mflow/screens`) thì đặt vào thư mục của nhóm/module
   (`mflow show <màn cùng nhóm>` cho biết thư mục); thư mục con đã là nhóm thì bỏ `group`. Repo còn phẳng mà đã quá
   khoảng 30 màn thì đề xuất người dùng chia thư mục theo nhóm (`git mv`, id không đổi vì id là tên file).
4. Thêm action vào file của **màn nguồn** trỏ tới màn mới. Nếu chưa có màn nào trỏ tới và không có deep link,
   màn mới sẽ "không có đường vào" và không chụp được.

## Khi thêm hoặc đổi phần tử gây chuyển màn

- Gắn id có tiền tố theo loại: `btn_` nút, `tab_` tab, `cell_` ô danh sách, `menu_` dòng menu,
  `link_` link chữ, `card_` thẻ, `fab_` nút nổi, `input_` ô nhập (dùng trong subflow).
  Compose `Modifier.mflowAction("btn_pay")`, XML `android:id="@+id/btn_pay"`,
  SwiftUI `.mflowAction("btn_pay")`, UIKit `payButton.mflowAction("btn_pay")`,
  web `<button {...mflowAction('btn_pay')}>` (component tự viết phải chuyển `id` xuống phần tử DOM).
- Khai báo trong `actions` của màn chứa nó: `{ id: btn_pay, label: Đặt hàng, to: order_success }`.
  `label` là chữ người dùng thấy trên nút.
- Ô lặp trong danh sách dùng chung một id (`cell_product`) và khai báo `steps` để chọn ô đầu:
  `steps: [ { tapOn: { id: cell_product, index: 0 } } ]`.
- Thao tác không phải một cú bấm (vuốt, nhập rồi bấm, chờ) thì ghi `steps` bằng lệnh Maestro.
- Nút quay lại của hệ thống và nút back trên toolbar không cần khai báo.
- Đổi đích của nút thì sửa `to`. Bỏ nút thì xóa action.

## Khi màn hình cần điều kiện (đăng nhập, dữ liệu)

Màn cần đăng nhập, cần dữ liệu (giỏ có hàng), quyền hệ thống hay feature flag thì thêm tên subflow
vào `requires`. Subflow nằm trong `.mflow/subflows/*.yaml` và khai báo trong `subflows:`.
Chưa có subflow phù hợp thì tạo mới bằng lệnh Maestro. Không ghi mật khẩu hay dữ liệu thật vào
subflow: dùng biến `${MAESTRO_TEST_...}` và hỏi người dùng giá trị test nếu cần.

Màn lấy dữ liệu từ API: truyền trạng thái tải vào SDK (`mflowScreen("orders", loading = ...)`) hoặc khai báo
`ready: <id phần tử chỉ có khi đã có dữ liệu>` để không chụp lúc còn loading; API chậm thì thêm `timeout`.
Màn bị báo *chập chờn* hoặc "dữ liệu chưa tải xong" ở `mflow runs` là dấu hiệu API chậm/lỗi, không phải nút hỏng.

Để không chạy lại mỗi flow: đăng nhập còn sau khi mở lại app thì thêm `keep: true`; app có chỗ nạp dữ liệu test
trong bản debug thì dùng `seed: true` (gắn `MeatroFlow.seed` vào code khởi động, xem references/screens-yaml.md);
dữ liệu ở backend thì `shell: <lệnh>`. Chỉ đề xuất `seed` khi được phép sửa code khởi động app.

## Khi màn gọi API: viết mock ngay lúc đọc code

Repo bật `app.mock` thì lúc chụp app gọi server mock của mflow, dữ liệu từ `.mflow/mocks/<bộ>/*.json` (commit cùng
repo). Khai báo hay sửa một màn gọi API thì **viết file mock trong cùng thay đổi, từ chính code vừa đọc**: lời gọi API
(Retrofit, URLSession, fetch, axios…) cho method + path, model/DTO cho `body` (đúng tên trường khi serialize, đủ trường
bắt buộc, dữ liệu như thật và cố định). Không chạy app hay gọi API thật để lấy dữ liệu, không dựng lại mỗi lần chụp.

- Dữ liệu chung vào `mocks/base/`. Trạng thái cần dữ liệu khác (trống, lỗi 500) có bộ riêng chỉ chứa API khác đi,
  subflow `<bộ>: { mock: true }` và `requires` của trạng thái đó.
- Đổi API thì sửa mock cùng lúc (`mflow show <màn>` cho biết màn dùng file mock nào). Lúc chụp, API thiếu mock được
  báo kèm file cần viết.
- Ghi từ API thật (`mflow mock record`) chỉ khi code không đủ để biết response và người dùng đồng ý.
- Cách viết, mẫu, `apiBase` trong SDK: `references/mocks.md`.

## Khi một màn có nhiều trạng thái giao diện

Màn hiển thị khác nhau theo dữ liệu hoặc thao tác (danh sách trống / có dữ liệu, lỗi tải, tìm không thấy,
form báo lỗi, tab con, chế độ sửa) thì khai báo `states:` trong màn đó, **không** tạo màn mới và không thêm
`mflowScreen` thứ hai. Mỗi trạng thái có id `<màn>@<tên>` (vd `cart@empty`), ảnh và task riêng, trên viewer nằm
chung một cụm hàng ngang. Chi tiết: mục "Trạng thái của màn" trong `references/screens-yaml.md`.

- Mỗi trạng thái cần cách vào: `requires` (dữ liệu, thường là subflow `seed`), `steps` (lệnh Maestro thao tác
  trên màn), hoặc `from` (đi tiếp từ trạng thái khác).
- Gắn id cho phần tử chỉ có ở trạng thái đó (`txt_cart_empty`, `txt_coupon_error`) bằng `mflowAction(...)` /
  `android:id` / `accessibilityIdentifier`, rồi khai báo `ready: <id>`.
- Nút chỉ hiện ở một trạng thái thì để trong `actions` của trạng thái đó, không để ở màn cha.
- Khi thêm nhánh UI mới cho một màn (empty view, error view, banner điều kiện), thêm trạng thái tương ứng
  trong cùng thay đổi. Khi xóa nhánh đó thì xóa trạng thái.
- Task gắn vào trạng thái (`screen: cart@has_item`) thì chỉ sửa phần UI của trạng thái đó và chụp lại đúng id đó.

## Khi đổi tên hoặc xóa màn hình

- Tránh đổi id màn đã có, vì ảnh, ghi chú và lịch sử bám theo id. Bắt buộc đổi thì sửa cùng lúc:
  code (`mflowScreen`), tên file `.mflow/screens/<id>.yaml`, mọi `to:` trỏ tới nó (danh sách ở "Vào từ" của
  `mflow show <id>`), `screen:` trong `.mflow/notes.yaml` (kể cả task của các trạng thái `<màn>@...`).
- Xóa màn: xóa file của nó, xóa mọi action trỏ tới nó. Ghi chú còn mở của màn đó thì báo
  người dùng trước khi xóa.

## Kiểm tra trước khi xong

`mflow validate <các màn vừa sửa> --code`: in mọi lỗi của cả bản đồ (xóa/đổi tên màn làm hỏng màn khác) nhưng chỉ
cảnh báo của các màn này, nên không phải đọc lại cảnh báo cũ của cả app. Mỗi dòng kèm file khai báo của màn: sửa
đúng file. Sửa hết **lỗi** và cảnh báo do thay đổi của bạn gây ra. `mflow validate` không tham số chỉ dùng khi người
dùng muốn xem toàn bộ.

## Chụp ảnh và mở màn hình

- Sau khi sửa code: `mflow capture --stale --build --label "<việc vừa làm>"` (chỉ màn cần chụp lại, build trước).
  Xem trước: thêm `--dry-run`. Gom nhiều màn vào một lệnh, không chạy từng màn. `mflow open <id>` mở app tới màn.
- Lệnh chụp/mở **xóa dữ liệu app** trên thiết bị: hỏi người dùng một lần trong phiên trước lần đầu, chỉ chạy khi có
  thiết bị (web: dev server ở `app.url` đang chạy). Không có thì nói lệnh cần chạy.
- Đọc kết quả, màn lỗi, chập chờn, ảnh đổi: `references/capture.md`.

## Ghi chú và task

- Người dùng báo lỗi trên một màn: `mflow note <id> "<nội dung>" --element <id nút> --type bug|design|copy|question`.
- Được giao sửa task (`N-1`, "Copy cho agent", "làm các task còn mở"): làm theo `references/tasks.md`.
  Sửa xong thì `mflow resolve`, không tự đặt `done`.

## Trả lời câu hỏi về điều hướng

"Màn X vào từ đâu", "nút Y mở màn nào" thì trả lời từ `mflow show <id>` và `mflow path <id>`,
không đoán từ code. Thấy code và bản đồ lệch nhau thì báo và đề xuất sửa.
Muốn xem toàn bộ sơ đồ thì chạy `mflow serve` (web viewer tại http://127.0.0.1:4600, trang đầu chọn project).
