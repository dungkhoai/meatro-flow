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
        if let api = MeatroFlow.arg("api") { APIConfig.baseURL = URL(string: api)! }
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

Seed phải xong trước khi màn đầu hiện.

## Deep link

URL scheme hoặc universal link mở thẳng màn thì ghi vào `deepLink`. Deep link chỉ dùng để
seed dữ liệu test thì bọc trong `#if DEBUG`.
