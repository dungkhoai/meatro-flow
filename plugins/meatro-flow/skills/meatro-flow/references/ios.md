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

## Deep link

URL scheme hoặc universal link mở thẳng màn thì ghi vào `deepLink`. Deep link chỉ dùng để
seed dữ liệu test thì bọc trong `#if DEBUG`.
