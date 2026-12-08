package dev.meatroflow

import android.content.Intent
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId

/**
 * Meatro Flow SDK cho Android.
 *
 * Quy ước: view gốc của mỗi màn hình có id `screen_<tên>`, phần tử gây chuyển màn có id riêng
 * (btn_, tab_, cell_, menu_, link_, card_, fab_, input_). Maestro tìm phần tử theo các id này.
 *
 * Compose:
 *   Column(Modifier.mflowScreen("checkout")) {
 *       Button(onClick = onPay, modifier = Modifier.mflowAction("btn_pay")) { ... }
 *   }
 *
 * View XML: không cần SDK, đặt android:id="@+id/screen_checkout" cho layout gốc
 * và android:id="@+id/btn_pay" cho nút.
 */
object MeatroFlow {
    const val SCREEN_PREFIX = "screen_"
    const val SEED_ARG = "mflow_seed"
    const val LOADING_SUFFIX = "__loading"

    fun screenTag(name: String): String = SCREEN_PREFIX + name

    /** Đối số mflow truyền khi mở app (app.launchArgs trong screens.yaml), vd. "api" → URL server mock. */
    @Suppress("DEPRECATION")
    fun arg(intent: Intent?, key: String): String? = intent?.extras?.get(key)?.toString()

    /** Tên các seed Maestro yêu cầu (launchApp.arguments.mflow_seed = "login,cart_has_item"). */
    fun seeds(intent: Intent?): List<String> =
        intent?.getStringExtra(SEED_ARG)?.split(',')?.map { it.trim() }?.filter { it.isNotEmpty() } ?: emptyList()

    /**
     * Nạp dữ liệu test thay cho bấm qua UI (subflow khai báo `seed: true` trong screens.yaml).
     * Gọi trong Activity.onCreate của bản debug, trước setContent, khi savedInstanceState == null:
     *
     *   if (BuildConfig.DEBUG && savedInstanceState == null) MeatroFlow.seed(intent) { name ->
     *       when (name) {
     *           "login" -> session.signInTestUser()
     *           "cart_has_item" -> cart.add("DEMO-001")
     *       }
     *   }
     *
     * Seed nên chạy đồng bộ (hoặc chặn tới khi xong) để màn đầu tiên đã thấy dữ liệu. Trả về các seed đã chạy.
     */
    fun seed(intent: Intent?, run: (String) -> Unit): List<String> = seeds(intent).onEach(run)

    const val API_ARG = "api"
    @Volatile private var api: String? = null

    /**
     * Địa chỉ API: lúc mflow chụp (app.mock trong screens.yaml) là server mock, bình thường là [fallback].
     * Gọi đầu Activity.onCreate của bản debug, trước khi tạo Retrofit/OkHttp; nơi tạo client sau đó gọi apiBase(fallback):
     *
     *   MeatroFlow.apiBase(intent, BuildConfig.API_URL)          // MainActivity.onCreate
     *   Retrofit.Builder().baseUrl(MeatroFlow.apiBase(BuildConfig.API_URL))
     *
     * Server mock dùng http://localhost (mflow tự adb reverse): bản debug cần cho phép cleartext tới localhost/10.0.2.2.
     */
    fun apiBase(intent: Intent?, fallback: String): String {
        arg(intent, API_ARG)?.let { api = it }
        return apiBase(fallback)
    }

    fun apiBase(fallback: String): String {
        val v = api ?: return fallback
        return if (fallback.endsWith("/") && !v.endsWith("/")) "$v/" else v
    }
}

/**
 * Đánh dấu view gốc của một màn hình. Bật luôn testTagsAsResourceId cho cả cây con,
 * để Maestro thấy testTag như resource-id (cần cho mflowAction bên trong).
 * Dialog và bottom sheet là cửa sổ riêng: gắn mflowScreen cho view gốc của chúng nữa.
 *
 * Màn lấy dữ liệu từ API: truyền `loading`. Khi đang tải, id là screen_<tên>__loading nên Maestro
 * chờ tới khi dữ liệu về mới coi là đã tới màn (và mới chụp):
 *   Column(Modifier.mflowScreen("orders", loading = state.isLoading)) { ... }
 */
@OptIn(ExperimentalComposeUiApi::class)
fun Modifier.mflowScreen(name: String, loading: Boolean = false): Modifier =
    this
        .semantics { testTagsAsResourceId = true }
        .testTag(MeatroFlow.screenTag(name) + if (loading) MeatroFlow.LOADING_SUFFIX else "")

/** Đánh dấu phần tử gây chuyển màn (nút, tab, ô trong danh sách...). */
fun Modifier.mflowAction(id: String): Modifier = this.testTag(id)
