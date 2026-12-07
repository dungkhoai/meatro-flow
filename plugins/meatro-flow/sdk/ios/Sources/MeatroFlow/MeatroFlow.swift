// Meatro Flow SDK cho iOS.
//
// Quy ước: view gốc của mỗi màn hình có accessibilityIdentifier `screen_<tên>`, phần tử gây
// chuyển màn có id riêng (btn_, tab_, cell_, menu_, link_, card_, input_). Maestro tìm theo id này.
//
// SwiftUI:
//   VStack { Button("Đặt hàng", action: pay).mflowAction("btn_pay") }
//       .mflowScreen("checkout")
//
// UIKit:
//   override func viewDidLoad() { super.viewDidLoad(); mflowScreen("checkout"); payButton.mflowAction("btn_pay") }

import SwiftUI
#if canImport(UIKit)
import UIKit
#endif

public enum MeatroFlow {
    public static let screenPrefix = "screen_"

    public static func screenTag(_ name: String) -> String { screenPrefix + name }
}

public extension View {
    /// Đánh dấu view gốc của một màn hình. `.contain` giữ các phần tử con vẫn bấm/tìm được riêng,
    /// thay vì để id của màn hình đè lên toàn bộ con.
    func mflowScreen(_ name: String) -> some View {
        accessibilityElement(children: .contain)
            .accessibilityIdentifier(MeatroFlow.screenTag(name))
    }

    /// Đánh dấu phần tử gây chuyển màn (nút, tab, ô trong danh sách...).
    func mflowAction(_ id: String) -> some View {
        accessibilityIdentifier(id)
    }
}

#if canImport(UIKit)
public extension UIViewController {
    /// Gọi trong viewDidLoad.
    func mflowScreen(_ name: String) {
        view.accessibilityIdentifier = MeatroFlow.screenTag(name)
    }
}

public extension UIView {
    func mflowAction(_ id: String) {
        accessibilityIdentifier = id
    }
}
#endif
