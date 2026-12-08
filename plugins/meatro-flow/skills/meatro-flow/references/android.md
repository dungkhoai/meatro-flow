# Android: mẫu code

SDK: `dev.meatroflow.mflowScreen` / `mflowAction` (file `MeatroFlow.kt`).
`mflowScreen` bật `testTagsAsResourceId` cho cả cây con, nên Maestro thấy testTag như id.

## Jetpack Compose

```kotlin
@Composable
fun CheckoutScreen(onOrderPlaced: () -> Unit) {
    Scaffold(modifier = Modifier.mflowScreen("checkout")) { padding ->
        Column(Modifier.padding(padding)) {
            Button(onClick = onOrderPlaced, modifier = Modifier.mflowAction("btn_pay")) {
                Text("Đặt hàng")
            }
        }
    }
}
```

- Gắn `mflowScreen` ở composable ngoài cùng của màn (Scaffold/Box/Column gốc), không gắn trong NavHost.
- Ô trong `LazyColumn`: `Modifier.mflowAction("cell_product")` cho mọi ô, chọn bằng `index` trong `steps`.
- `Dialog`, `ModalBottomSheet` là cửa sổ riêng: gắn `mflowScreen` cho nội dung bên trong chúng.
- Tab dưới: `NavigationBarItem(modifier = Modifier.mflowAction("tab_cart"), ...)`.
- Màn tải dữ liệu từ API: `Modifier.mflowScreen("orders", loading = state.isLoading)`. Đang tải thì id là
  `screen_orders__loading`, Maestro chờ tới khi có dữ liệu mới coi là đã tới màn (không chụp skeleton).
  Màn có nhiều trạng thái (loading → lỗi → rỗng) thì `loading` chỉ true khi đang gọi API.

## Dữ liệu test (seed) và đối số khi mở app

`subflows.<tên>.seed: true` làm Maestro mở app với extra `mflow_seed=<tên,...>`; `app.launchArgs` thêm extra khác
(vd `api`). Xử lý trong Activity gốc, chỉ bản debug, trước `setContent`:

```kotlin
override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    if (BuildConfig.DEBUG && savedInstanceState == null) {
        MeatroFlow.apiBase(intent, BuildConfig.API_URL)   // ghi nhận server mock (app.mock), trước khi tạo Retrofit
        MeatroFlow.seed(intent) { name ->
            when (name) {
                "login" -> runBlocking { session.signInTestUser() }       // chặn tới khi xong
                "cart_has_item" -> cart.add("DEMO-001")
            }
        }
    }
    setContent { App() }
}
```

Mock API (`app.mock`, xem `mocks.md`): nơi tạo Retrofit/Ktor dùng `MeatroFlow.apiBase(BuildConfig.API_URL)` thay cho
hằng base URL; bình thường trả về chính `BuildConfig.API_URL`. Client tạo trong Hilt/Koin `@Singleton` vẫn đúng vì
được tạo sau `onCreate` của Activity gốc. Server mock là `http://localhost:<port>` (mflow tự `adb reverse`, cả máy
thật lẫn máy ảo), nên bản debug cần cho phép cleartext tới localhost:

```xml
<!-- src/debug/res/xml/network_security_config.xml, khai báo trong manifest debug -->
<network-security-config>
    <domain-config cleartextTrafficPermitted="true">
        <domain includeSubdomains="false">localhost</domain>
        <domain includeSubdomains="false">10.0.2.2</domain>
    </domain-config>
</network-security-config>
```

Tắt cache HTTP (OkHttp `Cache`) hoặc dữ liệu offline (Room) khi đang chạy mflow (`MeatroFlow.apiBase(fallback) != fallback`),
không thì màn có thể hiện dữ liệu cũ thay vì mock.

Seed phải xong trước khi màn đầu hiện. Không ghi mật khẩu thật vào code; tài khoản test lấy từ BuildConfig debug.
Máy ảo gọi server trên máy host qua `10.0.2.2`; máy thật: `adb reverse tcp:<port> tcp:<port>`.

## Trạng thái của màn (empty, lỗi, kết quả tìm rỗng)

Mọi trạng thái dùng chung `mflowScreen("cart")` ở view gốc. Phần tử chỉ có ở một trạng thái gắn id riêng để
khai báo `ready` cho trạng thái đó trong file của màn (`states.<tên>.ready`):

```kotlin
Column(Modifier.mflowScreen("cart", loading = state.loading)) {
    when {
        state.error != null -> ErrorView(state.error, Modifier.mflowAction("txt_cart_error"))   // states.load_error
        state.items.isEmpty() -> EmptyCart(Modifier.mflowAction("txt_cart_empty"))             // ảnh mặc định
        else -> state.items.forEach { CartRow(it, Modifier.mflowAction("cell_cart_item")) }    // states.has_item
    }
}
```

Trạng thái do dữ liệu thì thêm nhánh tương ứng vào `MeatroFlow.seed` (`"cart_has_item" -> ...`,
`"cart_load_error" -> fakeApi.failNext("cart")`). Trạng thái do thao tác (tìm, nhập sai) không cần sửa code,
chỉ cần id cho ô nhập/nút dùng trong `steps`.

## View XML / Fragment

```xml
<androidx.constraintlayout.widget.ConstraintLayout
    android:id="@+id/screen_checkout" ...>
    <Button android:id="@+id/btn_pay" android:text="@string/place_order" ... />
</androidx.constraintlayout.widget.ConstraintLayout>
```

Không cần SDK: Maestro dùng tên resource id. Đã có id khác cho layout gốc thì bọc thêm một
`FrameLayout` có id `screen_<tên>`, hoặc đổi id gốc nếu không ảnh hưởng code.

## Navigation và deep link

- Navigation Compose / Navigation XML: route hoặc destination nên trùng id màn khi có thể
  (`composable("checkout")`), để đọc code dễ đối chiếu.
- Deep link khai báo trong manifest hoặc `navDeepLink { uriPattern = "shop://checkout" }` thì ghi
  vào `deepLink` trong file của màn.
- Deep link chỉ dành cho debug/test (seed dữ liệu) thì để trong `src/debug/`, không vào bản release.
