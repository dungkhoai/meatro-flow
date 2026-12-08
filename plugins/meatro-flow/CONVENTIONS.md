# Quy ước Meatro Flow

Quy ước này áp dụng cho mọi app dùng Meatro Flow. Nhờ nó, công cụ biết đang ở màn nào,
nút nào mở màn nào, và tự đi tới bất kỳ màn nào bằng Maestro.

## 1. Id màn hình

- Mỗi màn hình có một id snake_case tiếng Anh, theo nghĩa: `checkout`, `order_detail`.
  App web: mỗi route/trang là một màn; id gắn bằng thuộc tính HTML `id` (SDK `sdk/web`), không chỉ `data-testid`.
- View gốc của màn mang id `screen_<id>`:

| Nền tảng | Cách gắn |
| --- | --- |
| Android Compose | `Modifier.mflowScreen("checkout")` |
| Android View XML | `android:id="@+id/screen_checkout"` trên layout gốc |
| iOS SwiftUI | `.mflowScreen("checkout")` |
| iOS UIKit | `mflowScreen("checkout")` trong `viewDidLoad` |

- Dialog, bottom sheet, sheet, màn full-screen trong tab đều là màn hình riêng.
- Id đã dùng thì không đổi. Ảnh, ghi chú và lịch sử đều bám theo id.

## 2. Id phần tử gây chuyển màn

| Tiền tố | Dùng cho |
| --- | --- |
| `btn_` | nút |
| `tab_` | tab dưới / tab trên |
| `cell_` | ô trong danh sách (mọi ô cùng một id, chọn bằng `index`) |
| `menu_` | dòng menu, dòng cài đặt |
| `link_` | link chữ |
| `card_` | thẻ bấm được |
| `fab_` | nút nổi |
| `input_` | ô nhập (dùng trong subflow) |

Gắn bằng `mflowAction("btn_pay")` (Compose, SwiftUI, UIKit) hoặc `android:id` (XML).

## 3. Khai báo trong .mflow/

Mỗi màn hình và mỗi chuyển màn đều được khai báo. `.mflow/screens.yaml` chứa cấu hình app và subflow; mỗi màn
(cùng các trạng thái của nó) là một file `.mflow/screens/<id>.yaml`, có thể chia thư mục con theo nhóm. Code và
file của màn thay đổi trong cùng một commit/PR. Cú pháp: `skill/meatro-flow/references/screens-yaml.md`.

## 4. Trạng thái và dữ liệu test

- Màn cần đăng nhập hoặc cần dữ liệu thì khai báo `requires` và viết subflow trong `.mflow/subflows/`.
- Tài khoản test cố định cho môi trường dev/staging; mật khẩu truyền qua biến `MAESTRO_TEST_*`, không commit.
- Nên có deep link debug để seed dữ liệu (thêm hàng vào giỏ, tạo đơn mẫu) và mở thẳng màn sâu.
- Một màn có nhiều dạng (trống / có dữ liệu / lỗi / tìm không thấy) thì khai báo `states:` của màn, không tạo màn
  mới. Tên trạng thái snake_case (`empty`, `has_item`, `load_error`), id đầy đủ `<màn>@<tên>`. Phần tử chỉ có ở
  một trạng thái (empty view, dòng báo lỗi) có id riêng để khai báo `ready`.

## 5. Ảnh ổn định

- Tắt animation trên thiết bị chụp (Android: `adb shell settings put global animator_duration_scale 0`, tương tự cho `window_animation_scale` và `transition_animation_scale`).
- Cố định ngôn ngữ, múi giờ, dữ liệu test. Che hoặc cố định nội dung thay đổi liên tục (giờ, quảng cáo).

## 6. Kiểm tra

`mflow validate --code` không có lỗi trước khi merge. Nên chạy trong CI.
