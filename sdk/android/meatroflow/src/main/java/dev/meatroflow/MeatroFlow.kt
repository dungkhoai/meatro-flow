package dev.meatroflow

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

    fun screenTag(name: String): String = SCREEN_PREFIX + name
}

/**
 * Đánh dấu view gốc của một màn hình. Bật luôn testTagsAsResourceId cho cả cây con,
 * để Maestro thấy testTag như resource-id (cần cho mflowAction bên trong).
 * Dialog và bottom sheet là cửa sổ riêng: gắn mflowScreen cho view gốc của chúng nữa.
 */
@OptIn(ExperimentalComposeUiApi::class)
fun Modifier.mflowScreen(name: String): Modifier =
    this
        .semantics { testTagsAsResourceId = true }
        .testTag(MeatroFlow.screenTag(name))

/** Đánh dấu phần tử gây chuyển màn (nút, tab, ô trong danh sách...). */
fun Modifier.mflowAction(id: String): Modifier = this.testTag(id)
