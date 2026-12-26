// Meatro Flow SDK for iOS.
//
// Convention: the root view of every screen has the accessibilityIdentifier `screen_<name>`, and every element
// that navigates has its own id (btn_, tab_, cell_, menu_, link_, card_, input_). Maestro finds elements by these ids.
//
// SwiftUI:
//   VStack { Button("Place order", action: pay).mflowAction("btn_pay") }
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

    /// Argument passed by mflow when it opens the app (app.launchArgs in screens.yaml), e.g. "api" → mock server URL.
    public static func arg(_ key: String, arguments: [String] = ProcessInfo.processInfo.arguments) -> String? {
        for (i, a) in arguments.enumerated() {
            if a.hasPrefix("\(key)=") || a.hasPrefix("-\(key)=") { return String(a.split(separator: "=", maxSplits: 1)[1]) }
            if (a == key || a == "-\(key)"), i + 1 < arguments.count { return arguments[i + 1] }
        }
        return UserDefaults.standard.string(forKey: key)
    }

    /// Names of the seeds requested by Maestro (launchApp.arguments.mflow_seed = "login,cart_has_item").
    /// Read from launch arguments (`-mflow_seed a,b` or `mflow_seed=a,b`) or UserDefaults.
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

    /// Load test data instead of tapping through the UI (subflows with `seed: true` in screens.yaml).
    /// Call when the app starts, debug build only:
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

    /// API address: while mflow captures (app.mock in screens.yaml) the mock server http://localhost:<port>/_mflow/<sets>,
    /// normally `fallback`. Use it where the API client is created:
    ///
    ///     let base = URL(string: MeatroFlow.apiBase("https://api.example.com/"))!
    ///
    /// The simulator can reach localhost; the debug build needs NSAllowsLocalNetworking in ATS (Info.plist).
    public static func apiBase(_ fallback: String) -> String {
        guard let v = arg(apiArgument), !v.isEmpty else { return fallback }
        return fallback.hasSuffix("/") && !v.hasSuffix("/") ? v + "/" : v
    }
}

public extension View {
    /// Marks the root view of a screen. `.contain` keeps child elements tappable and findable on their own
    /// instead of letting the screen's id replace theirs.
    /// A screen that gets data from an API: `.mflowScreen("orders", loading: vm.isLoading)`; while loading the id is
    /// screen_<name>__loading, so Maestro waits for the data before it considers the screen reached.
    func mflowScreen(_ name: String, loading: Bool = false) -> some View {
        accessibilityElement(children: .contain)
            .accessibilityIdentifier(MeatroFlow.screenTag(name) + (loading ? MeatroFlow.loadingSuffix : ""))
    }

    /// Marks an element that navigates (button, tab, list item...).
    func mflowAction(_ id: String) -> some View {
        accessibilityIdentifier(id)
    }
}

#if canImport(UIKit)
public extension UIViewController {
    /// Call in viewDidLoad (loading: true), and again with loading: false when the data has arrived.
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
