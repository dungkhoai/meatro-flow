# iOS: mẫu code

SDK: Swift package `MeatroFlow` (`mflowScreen` / `mflowAction`).

## SwiftUI

```swift
import MeatroFlow

struct CheckoutView: View {
    var body: some View {
        VStack {
            Button("Đặt hàng") { placeOrder() }
                .mflowAction("btn_pay")
        }
        .mflowScreen("checkout")
    }
}
```

- `mflowScreen` dùng `accessibilityElement(children: .contain)` để id màn không đè lên id của con.
- `NavigationLink`, `.sheet`, `.fullScreenCover`: gắn `mflowAction` lên link/nút mở, gắn
  `mflowScreen` lên view đích (view bên trong sheet).
- `List`/`ForEach`: cùng một id `cell_<loại>` cho mọi ô, chọn bằng `index` trong `steps`.
- TabView: `.tabItem { ... }` khó gắn id; dùng `steps: [ { tapOn: "Giỏ hàng" } ]` theo chữ trên tab.
- Màn tải dữ liệu từ API: `.mflowScreen("orders", loading: vm.isLoading)`. Đang tải thì id là
  `screen_orders__loading`, Maestro chờ tới khi có dữ liệu mới coi là đã tới màn (không chụp skeleton).

## UIKit

```swift
import MeatroFlow

final class CheckoutViewController: UIViewController {
    @IBOutlet private var payButton: UIButton!

    override func viewDidLoad() {
        super.viewDidLoad()
        mflowScreen("checkout")
        payButton.mflowAction("btn_pay")
    }
}
```

Storyboard: có thể đặt Identifier trong Identity Inspector (Accessibility) thay cho code.
Màn tải dữ liệu: `mflowScreen("orders", loading: true)` trong `viewDidLoad`, gọi lại `mflowScreen("orders")`
khi dữ liệu về.

## Dữ liệu test (seed) và đối số khi mở app

`subflows.<tên>.seed: true` làm Maestro mở app với launch argument `mflow_seed`; `app.launchArgs` thêm đối số
khác (vd `api`). Xử lý lúc khởi động, chỉ bản debug:

```swift
@main
struct ShopApp: App {
    init() {
        #if DEBUG
        APIConfig.baseURL = URL(string: MeatroFlow.apiBase("https://api.example.com/"))!   // server mock khi chụp (app.mock)
        MeatroFlow.seed { name in
            switch name {
            case "login": Session.shared.signInTestUserSync()
            case "cart_has_item": Cart.shared.add("DEMO-001")
            default: break
            }
        }
        #endif
    }
    var body: some Scene { WindowGroup { RootView() } }
}
```

Mock API (`app.mock`, xem `mocks.md`): simulator gọi được `http://localhost:<port>` của máy chạy mflow. Bản debug cần
`NSAppTransportSecurity > NSAllowsLocalNetworking = YES` trong Info.plist. Dùng `URLSession` với
`.ephemeral` hoặc tắt `URLCache` khi chạy mflow để không hiện dữ liệu cũ.

Seed phải xong trước khi màn đầu hiện.

## Trạng thái của màn (empty, lỗi, kết quả tìm rỗng)

Mọi trạng thái dùng chung `.mflowScreen("cart")`. Phần tử chỉ có ở một trạng thái gắn id riêng để khai báo
`ready` của trạng thái đó (`states.<tên>.ready` trong file của màn):

```swift
VStack {
    if let error = vm.error { ErrorView(error).mflowAction("txt_cart_error") }        // states.load_error
    else if vm.items.isEmpty { EmptyCartView().mflowAction("txt_cart_empty") }       // ảnh mặc định
    else { ForEach(vm.items) { CartRow(item: $0).mflowAction("cell_cart_item") } }   // states.has_item
}
.mflowScreen("cart", loading: vm.isLoading)
```

Trạng thái do dữ liệu thì thêm `case` tương ứng trong `MeatroFlow.seed`. Trạng thái do thao tác (tìm, nhập sai)
chỉ cần id cho ô nhập/nút dùng trong `steps`.

## Deep link

URL scheme hoặc universal link mở thẳng màn thì ghi vào `deepLink`. Deep link chỉ dùng để
seed dữ liệu test thì bọc trong `#if DEBUG`.
