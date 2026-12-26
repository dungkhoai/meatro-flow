// Sample code for the meatro-flow example (does not build on its own).
package com.example.shop.settings

import androidx.compose.foundation.layout.Column
import androidx.compose.ui.Modifier
import dev.meatroflow.mflowAction
import dev.meatroflow.mflowScreen

@Composable
fun SettingsScreen(
    onLoggedOut: () -> Unit,
) {
    Column(modifier = Modifier.mflowScreen("settings")) {
        Button(onClick = onLoggedOut, modifier = Modifier.mflowAction("btn_logout")) { /* ... */ }
    }
}
