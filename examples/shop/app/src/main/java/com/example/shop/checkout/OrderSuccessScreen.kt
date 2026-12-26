// Sample code for the meatro-flow example (does not build on its own).
package com.example.shop.checkout

import androidx.compose.foundation.layout.Column
import androidx.compose.ui.Modifier
import dev.meatroflow.mflowAction
import dev.meatroflow.mflowScreen

@Composable
fun OrderSuccessScreen(
    onBackHome: () -> Unit,
) {
    Column(modifier = Modifier.mflowScreen("order_success")) {
        Button(onClick = onBackHome, modifier = Modifier.mflowAction("btn_back_home")) { /* ... */ }
    }
}
