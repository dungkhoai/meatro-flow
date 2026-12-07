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

    public static let seedArgument = "mflow_seed"

    /// Tên các seed Maestro yêu cầu (launchApp.arguments.mflow_seed = "login,cart_has_item").
    /// Đọc từ launch arguments (`-mflow_seed a,b` hoặc `mflow_seed=a,b`) hoặc UserDefaults.
    public static func seeds(arguments: [String] = ProcessInfo.processInfo.arguments) -> [String] {
        var raw = UserDefaults.standard.string(forKey: seedArgument)
        for (i, arg) in arguments.enumerated() {
            if arg.hasPrefix("\(seedArgument)=") || arg.hasPrefix("-\(seedArgument)=") {
                raw = String(arg.split(separator: "=", maxSplits: 1)[1])
            } else if (arg == seedArgument || arg == "-\(seedArgument)"), i + 1 < arguments.count {
                raw = arguments[i + 1]
            }
        }
        return (raw ?? "").split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
    }

    /// Nạp dữ liệu test thay cho bấm qua UI (subflow khai báo `seed: true` trong screens.yaml).
    /// Gọi lúc app khởi động, chỉ trong bản debug:
    ///
    ///     #if DEBUG
    ///     MeatroFlow.seed { name in
    ///         switch name {
    ///         case "login": Session.shared.signInTestUser()
    ///         case "cart_has_item": Cart.shared.add("DEMO-001")
    ///         default: break
    ///         }
    ///     }
    ///     #endif
    @discardableResult
    public static func seed(_ run: (String) -> Void) -> [String] {
        let names = seeds()
        names.forEach(run)
        return names
    }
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
