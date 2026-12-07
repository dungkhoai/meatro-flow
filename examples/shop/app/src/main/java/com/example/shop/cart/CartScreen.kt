// Mã minh họa cho ví dụ meatro-flow (không build được độc lập).
package com.example.shop.cart

import androidx.compose.foundation.layout.Column
import androidx.compose.ui.Modifier
import dev.meatroflow.mflowAction
import dev.meatroflow.mflowScreen

@Composable
fun CartScreen(
    onCheckout: () -> Unit,
) {
    Column(modifier = Modifier.mflowScreen("cart")) {
        Button(onClick = onCheckout, modifier = Modifier.mflowAction("btn_checkout")) { /* ... */ }
    }
}
