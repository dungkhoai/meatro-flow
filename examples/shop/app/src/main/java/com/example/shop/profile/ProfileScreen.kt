// Mã minh họa cho ví dụ meatro-flow (không build được độc lập).
package com.example.shop.profile

import androidx.compose.foundation.layout.Column
import androidx.compose.ui.Modifier
import dev.meatroflow.mflowAction
import dev.meatroflow.mflowScreen

@Composable
fun ProfileScreen(
    onOpenOrders: () -> Unit,
    onOpenSettings: () -> Unit,
) {
    Column(modifier = Modifier.mflowScreen("profile")) {
        MenuRow(onClick = onOpenOrders, modifier = Modifier.mflowAction("menu_orders")) { /* ... */ }
        MenuRow(onClick = onOpenSettings, modifier = Modifier.mflowAction("menu_settings")) { /* ... */ }
    }
}
