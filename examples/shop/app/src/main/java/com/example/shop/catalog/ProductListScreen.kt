// Sample code for the meatro-flow example (does not build on its own).
package com.example.shop.catalog

import androidx.compose.foundation.layout.Column
import androidx.compose.ui.Modifier
import dev.meatroflow.mflowAction
import dev.meatroflow.mflowScreen

@Composable
fun ProductListScreen(
    products: List<Product>,
    query: String,
    onQueryChange: (String) -> Unit,
    onOpenProduct: () -> Unit,
) {
    Column(modifier = Modifier.mflowScreen("product_list")) {
        TextField(query, onValueChange = onQueryChange, modifier = Modifier.mflowAction("input_search"))
        if (products.isEmpty()) Text("No products found", modifier = Modifier.mflowAction("txt_no_result"))
        products.forEach { ProductCell(onClick = onOpenProduct, modifier = Modifier.mflowAction("cell_product")) { /* ... */ } }
    }
}
