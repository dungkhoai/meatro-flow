// Sample code for the meatro-flow example (does not build on its own).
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
    // The same root view for every state; an element that exists in only one state has its own id (ready in the screen's file).
    Column(modifier = Modifier.mflowScreen("cart", loading = state.loading)) {
        if (state.items.isEmpty()) {
            Text("Your cart is empty", modifier = Modifier.mflowAction("txt_cart_empty"))
            return@Column
        }
        state.items.forEach { CartItemRow(it, modifier = Modifier.mflowAction("cell_cart_item")) }
        TextField(state.coupon, onValueChange = {}, modifier = Modifier.mflowAction("input_coupon"))
        Button(onClick = { onApplyCoupon(state.coupon) }, modifier = Modifier.mflowAction("btn_apply_coupon")) { /* ... */ }
        state.couponError?.let { Text(it, modifier = Modifier.mflowAction("txt_coupon_error")) }
        Button(onClick = onCheckout, modifier = Modifier.mflowAction("btn_checkout")) { /* ... */ }
    }
}
