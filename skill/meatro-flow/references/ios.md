# iOS: code samples

SDK: the Swift package `MeatroFlow` (`mflowScreen` / `mflowAction`).

## SwiftUI

```swift
import MeatroFlow

struct CheckoutView: View {
    var body: some View {
        VStack {
            Button("Place order") { placeOrder() }
                .mflowAction("btn_pay")
        }
        .mflowScreen("checkout")
    }
}
```

- `mflowScreen` uses `accessibilityElement(children: .contain)` so the screen id does not replace the ids of its children.
- `NavigationLink`, `.sheet`, `.fullScreenCover`: put `mflowAction` on the link/button that opens it and
  `mflowScreen` on the destination view (the view inside the sheet).
- `List`/`ForEach`: the same id `cell_<kind>` on every item, picked by `index` in `steps`.
- TabView: `.tabItem { ... }` is hard to give an id; use `steps: [ { tapOn: "Cart" } ]` with the tab's text.
- Screens that load data from an API: `.mflowScreen("orders", loading: vm.isLoading)`. While loading the id is
  `screen_orders__loading`, so Maestro waits for the data before it considers the screen reached (no skeleton screenshots).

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

Storyboard: you can set the Identifier in the Identity Inspector (Accessibility) instead of code.
Screens that load data: `mflowScreen("orders", loading: true)` in `viewDidLoad`, then call `mflowScreen("orders")` again
when the data arrives.

## Test data (seed) and launch arguments

`subflows.<name>.seed: true` makes Maestro open the app with the launch argument `mflow_seed`; `app.launchArgs` adds other
arguments (e.g. `api`). Handle them at startup, debug build only:

```swift
@main
struct ShopApp: App {
    init() {
        #if DEBUG
        APIConfig.baseURL = URL(string: MeatroFlow.apiBase("https://api.example.com/"))!   // mock server during capture (app.mock)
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

API mocks (`app.mock`, see `mocks.md`): the simulator can reach `http://localhost:<port>` on the computer running mflow. The debug build needs
`NSAppTransportSecurity > NSAllowsLocalNetworking = YES` in Info.plist. Use a `URLSession` with
`.ephemeral`, or turn off `URLCache` while mflow is running, so old data is not shown.

Seeding must finish before the first screen appears.

## Screen states (empty, error, no results)

All states share `.mflowScreen("cart")`. An element that exists in only one state gets its own id so you can declare
that state's `ready` (`states.<name>.ready` in the screen's file):

```swift
VStack {
    if let error = vm.error { ErrorView(error).mflowAction("txt_cart_error") }        // states.load_error
    else if vm.items.isEmpty { EmptyCartView().mflowAction("txt_cart_empty") }       // main image
    else { ForEach(vm.items) { CartRow(item: $0).mflowAction("cell_cart_item") } }   // states.has_item
}
.mflowScreen("cart", loading: vm.isLoading)
```

For a state that comes from data, add the matching `case` in `MeatroFlow.seed`. A state that comes from interaction (search, wrong input)
only needs ids on the inputs/buttons used in `steps`.

## Deep links

A URL scheme or universal link that opens a screen directly goes in `deepLink`. A deep link used only to
seed test data belongs inside `#if DEBUG`.
