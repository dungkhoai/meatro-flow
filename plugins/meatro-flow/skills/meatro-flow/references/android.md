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
        MeatroFlow.arg(intent, "api")?.let { ApiConfig.baseUrl = it }   // server mock/staging cố định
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

Seed phải xong trước khi màn đầu hiện. Không ghi mật khẩu thật vào code; tài khoản test lấy từ BuildConfig debug.
Máy ảo gọi server trên máy host qua `10.0.2.2`; máy thật: `adb reverse tcp:<port> tcp:<port>`.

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
  vào `deepLink` của màn trong `screens.yaml`.
- Deep link chỉ dành cho debug/test (seed dữ liệu) thì để trong `src/debug/`, không vào bản release.
