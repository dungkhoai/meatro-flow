// Mã minh họa cho ví dụ meatro-flow (không build được độc lập).
package com.example.shop.auth

import androidx.compose.foundation.layout.Column
import androidx.compose.ui.Modifier
import dev.meatroflow.mflowAction
import dev.meatroflow.mflowScreen

@Composable
fun LoginScreen(
    onLogin: () -> Unit,
    onForgotPassword: () -> Unit,
) {
    Column(modifier = Modifier.mflowScreen("login")) {
        TextField(value = "", onValueChange = {}, modifier = Modifier.mflowAction("input_email"))
        TextField(value = "", onValueChange = {}, modifier = Modifier.mflowAction("input_password"))
        Button(onClick = onLogin, modifier = Modifier.mflowAction("btn_login")) { /* ... */ }
        TextButton(onClick = onForgotPassword, modifier = Modifier.mflowAction("link_forgot_password")) { /* ... */ }
    }
}
