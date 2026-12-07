// Mã minh họa cho ví dụ meatro-flow (không build được độc lập).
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
