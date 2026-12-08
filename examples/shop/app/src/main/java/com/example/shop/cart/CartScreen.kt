// Mã minh họa cho ví dụ meatro-flow (không build được độc lập).
package com.example.shop.cart

import androidx.compose.foundation.layout.Column
import androidx.compose.ui.Modifier
import dev.meatroflow.mflowAction
import dev.meatroflow.mflowScreen

@Composable
fun CartScreen(
    state: CartState,
    onApplyCoupon: (String) -> Unit,
    onCheckout: () -> Unit,
) {
    // Cùng một view gốc cho mọi trạng thái; phần tử riêng của từng trạng thái có id riêng (ready trong screens.yaml).
    Column(modifier = Modifier.mflowScreen("cart", loading = state.loading)) {
        if (state.items.isEmpty()) {
            Text("Giỏ hàng trống", modifier = Modifier.mflowAction("txt_cart_empty"))
            return@Column
        }
        state.items.forEach { CartItemRow(it, modifier = Modifier.mflowAction("cell_cart_item")) }
        TextField(state.coupon, onValueChange = {}, modifier = Modifier.mflowAction("input_coupon"))
        Button(onClick = { onApplyCoupon(state.coupon) }, modifier = Modifier.mflowAction("btn_apply_coupon")) { /* ... */ }
        state.couponError?.let { Text(it, modifier = Modifier.mflowAction("txt_coupon_error")) }
        Button(onClick = onCheckout, modifier = Modifier.mflowAction("btn_checkout")) { /* ... */ }
    }
}
