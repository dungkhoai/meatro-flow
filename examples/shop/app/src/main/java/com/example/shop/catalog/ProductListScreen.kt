// Mã minh họa cho ví dụ meatro-flow (không build được độc lập).
package com.example.shop.catalog

import androidx.compose.foundation.layout.Column
import androidx.compose.ui.Modifier
import dev.meatroflow.mflowAction
import dev.meatroflow.mflowScreen

@Composable
fun ProductListScreen(
    onOpenProduct: () -> Unit,
) {
    Column(modifier = Modifier.mflowScreen("product_list")) {
        ProductCell(onClick = onOpenProduct, modifier = Modifier.mflowAction("cell_product")) { /* ... */ }
    }
}
