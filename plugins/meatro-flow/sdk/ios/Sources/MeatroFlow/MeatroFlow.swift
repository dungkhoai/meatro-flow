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
    public static let loadingSuffix = "__loading"

    /// Đối số mflow truyền khi mở app (app.launchArgs trong screens.yaml), vd. "api" → URL server mock.
    public static func arg(_ key: String, arguments: [String] = ProcessInfo.processInfo.arguments) -> String? {
        for (i, a) in arguments.enumerated() {
            if a.hasPrefix("\(key)=") || a.hasPrefix("-\(key)=") { return String(a.split(separator: "=", maxSplits: 1)[1]) }
            if (a == key || a == "-\(key)"), i + 1 < arguments.count { return arguments[i + 1] }
        }
        return UserDefaults.standard.string(forKey: key)
    }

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
    public static let apiArgument = "api"

    /// Địa chỉ API: lúc mflow chụp (app.mock trong screens.yaml) là server mock http://localhost:<port>/_mflow/<bộ>,
    /// bình thường là `fallback`. Dùng ở nơi tạo client API:
    ///
    ///     let base = URL(string: MeatroFlow.apiBase("https://api.example.com/"))!
    ///
    /// Simulator gọi được localhost; bản debug cần NSAllowsLocalNetworking trong ATS (Info.plist).
    public static func apiBase(_ fallback: String) -> String {
        guard let v = arg(apiArgument), !v.isEmpty else { return fallback }
        return fallback.hasSuffix("/") && !v.hasSuffix("/") ? v + "/" : v
    }
}

public extension View {
    /// Đánh dấu view gốc của một màn hình. `.contain` giữ các phần tử con vẫn bấm/tìm được riêng,
    /// thay vì để id của màn hình đè lên toàn bộ con.
    /// Màn lấy dữ liệu từ API: `.mflowScreen("orders", loading: vm.isLoading)`; đang tải thì id là
    /// screen_<tên>__loading, Maestro chờ tới khi dữ liệu về mới coi là đã tới màn.
    func mflowScreen(_ name: String, loading: Bool = false) -> some View {
        accessibilityElement(children: .contain)
            .accessibilityIdentifier(MeatroFlow.screenTag(name) + (loading ? MeatroFlow.loadingSuffix : ""))
    }

    /// Đánh dấu phần tử gây chuyển màn (nút, tab, ô trong danh sách...).
    func mflowAction(_ id: String) -> some View {
        accessibilityIdentifier(id)
    }
}

#if canImport(UIKit)
public extension UIViewController {
    /// Gọi trong viewDidLoad (loading: true), gọi lại với loading: false khi dữ liệu đã về.
    func mflowScreen(_ name: String, loading: Bool = false) {
        view.accessibilityIdentifier = MeatroFlow.screenTag(name) + (loading ? MeatroFlow.loadingSuffix : "")
    }
}

public extension UIView {
    func mflowAction(_ id: String) {
        accessibilityIdentifier = id
    }
}
#endif
