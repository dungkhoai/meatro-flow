// Sample code for the meatro-flow example (does not build on its own).
package com.example.shop.orders

import androidx.compose.foundation.layout.Column
import androidx.compose.ui.Modifier
import dev.meatroflow.mflowAction
import dev.meatroflow.mflowScreen

@Composable
fun OrderHistoryScreen(
    orders: List<Order>,
    onOpenOrder: () -> Unit,
) {
    Column(modifier = Modifier.mflowScreen("order_history")) {
        if (orders.isEmpty()) Text("You have no orders yet", modifier = Modifier.mflowAction("txt_orders_empty"))
        orders.forEach { OrderCell(onClick = onOpenOrder, modifier = Modifier.mflowAction("cell_order")) { /* ... */ } }
    }
}
