// Sample code for the meatro-flow example (does not build on its own).
package com.example.shop.auth

import androidx.compose.foundation.layout.Column
import androidx.compose.ui.Modifier
import dev.meatroflow.mflowAction
import dev.meatroflow.mflowScreen

@Composable
fun ForgotPasswordScreen(
    onSent: () -> Unit,
) {
    Column(modifier = Modifier.mflowScreen("forgot_password")) {
        Button(onClick = onSent, modifier = Modifier.mflowAction("btn_send_otp")) { /* ... */ }
    }
}
