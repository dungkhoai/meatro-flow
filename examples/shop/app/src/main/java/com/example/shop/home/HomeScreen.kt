// Sample code for the meatro-flow example (does not build on its own).
package com.example.shop.home

import androidx.compose.foundation.layout.Column
import androidx.compose.ui.Modifier
import dev.meatroflow.mflowAction
import dev.meatroflow.mflowScreen

@Composable
fun HomeScreen(
    onOpenCategory: () -> Unit,
    onOpenProduct: () -> Unit,
    onOpenCart: () -> Unit,
    onOpenProfile: () -> Unit,
) {
    Column(modifier = Modifier.mflowScreen("home")) {
        Card(onClick = onOpenCategory, modifier = Modifier.mflowAction("card_category")) { /* ... */ }
        ProductCell(onClick = onOpenProduct, modifier = Modifier.mflowAction("cell_product")) { /* ... */ }
        Tab(onClick = onOpenCart, modifier = Modifier.mflowAction("tab_cart")) { /* ... */ }
        Tab(onClick = onOpenProfile, modifier = Modifier.mflowAction("tab_profile")) { /* ... */ }
    }
}
