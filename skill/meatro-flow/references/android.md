# Android: code samples

SDK: `dev.meatroflow.mflowScreen` / `mflowAction` (file `MeatroFlow.kt`).
`mflowScreen` turns on `testTagsAsResourceId` for the whole subtree, so Maestro sees testTag as an id.

## Jetpack Compose

```kotlin
@Composable
fun CheckoutScreen(onOrderPlaced: () -> Unit) {
    Scaffold(modifier = Modifier.mflowScreen("checkout")) { padding ->
        Column(Modifier.padding(padding)) {
            Button(onClick = onOrderPlaced, modifier = Modifier.mflowAction("btn_pay")) {
                Text("Place order")
            }
        }
    }
}
```

- Put `mflowScreen` on the outermost composable of the screen (root Scaffold/Box/Column), not in the NavHost.
- Items in a `LazyColumn`: `Modifier.mflowAction("cell_product")` on every item, picked by `index` in `steps`.
- `Dialog` and `ModalBottomSheet` are separate windows: put `mflowScreen` on the content inside them.
- Bottom tabs: `NavigationBarItem(modifier = Modifier.mflowAction("tab_cart"), ...)`.
- Screens that load data from an API: `Modifier.mflowScreen("orders", loading = state.isLoading)`. While loading the id is
  `screen_orders__loading`, so Maestro waits for the data before it considers the screen reached (no skeleton screenshots).
  If the screen has several phases (loading → error → empty), `loading` is true only while the API call is running.

## Test data (seed) and launch arguments

`subflows.<name>.seed: true` makes Maestro open the app with the extra `mflow_seed=<name,...>`; `app.launchArgs` adds other extras
(e.g. `api`). Handle them in the root Activity, debug build only, before `setContent`:

```kotlin
override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    if (BuildConfig.DEBUG && savedInstanceState == null) {
        MeatroFlow.apiBase(intent, BuildConfig.API_URL)   // picks up the mock server (app.mock), before Retrofit is created
        MeatroFlow.seed(intent) { name ->
            when (name) {
                "login" -> runBlocking { session.signInTestUser() }       // block until done
                "cart_has_item" -> cart.add("DEMO-001")
            }
        }
    }
    setContent { App() }
}
```

API mocks (`app.mock`, see `mocks.md`): where Retrofit/Ktor is created use `MeatroFlow.apiBase(BuildConfig.API_URL)` instead of the
base URL constant; normally it returns `BuildConfig.API_URL` itself. Clients created in a Hilt/Koin `@Singleton` are fine because
they are created after the root Activity's `onCreate`. The mock server is `http://localhost:<port>` (mflow runs `adb reverse` itself, for real
devices and emulators), so the debug build must allow cleartext to localhost:

```xml
<!-- src/debug/res/xml/network_security_config.xml, declared in the debug manifest -->
<network-security-config>
    <domain-config cleartextTrafficPermitted="true">
        <domain includeSubdomains="false">localhost</domain>
        <domain includeSubdomains="false">10.0.2.2</domain>
    </domain-config>
</network-security-config>
```

Turn off the HTTP cache (OkHttp `Cache`) and offline data (Room) while mflow is running (`MeatroFlow.apiBase(fallback) != fallback`),
otherwise a screen may show old data instead of the mock.

Seeding must finish before the first screen appears. Do not put real passwords in the code; take the test account from the debug BuildConfig.
An emulator reaches a server on the host computer through `10.0.2.2`; a real device: `adb reverse tcp:<port> tcp:<port>`.

## Screen states (empty, error, no results)

All states share `mflowScreen("cart")` on the root view. An element that exists in only one state gets its own id so you can
declare `ready` for that state in the screen's file (`states.<name>.ready`):

```kotlin
Column(Modifier.mflowScreen("cart", loading = state.loading)) {
    when {
        state.error != null -> ErrorView(state.error, Modifier.mflowAction("txt_cart_error"))   // states.load_error
        state.items.isEmpty() -> EmptyCart(Modifier.mflowAction("txt_cart_empty"))             // main image
        else -> state.items.forEach { CartRow(it, Modifier.mflowAction("cell_cart_item")) }    // states.has_item
    }
}
```

For a state that comes from data, add the matching branch to `MeatroFlow.seed` (`"cart_has_item" -> ...`,
`"cart_load_error" -> fakeApi.failNext("cart")`). A state that comes from interaction (search, wrong input) needs no code changes,
only ids on the inputs/buttons used in `steps`.

## View XML / Fragment

```xml
<androidx.constraintlayout.widget.ConstraintLayout
    android:id="@+id/screen_checkout" ...>
    <Button android:id="@+id/btn_pay" android:text="@string/place_order" ... />
</androidx.constraintlayout.widget.ConstraintLayout>
```

No SDK needed: Maestro uses the resource id name. If the root layout already has another id, wrap it in a
`FrameLayout` with the id `screen_<name>`, or change the root id if the code does not depend on it.

## Navigation and deep links

- Navigation Compose / Navigation XML: make the route or destination equal to the screen id when possible
  (`composable("checkout")`), so the code is easy to match.
- Deep links declared in the manifest or with `navDeepLink { uriPattern = "shop://checkout" }` go
  in `deepLink` in the screen's file.
- Deep links meant only for debug/test (seeding data) belong in `src/debug/`, not in the release build.
