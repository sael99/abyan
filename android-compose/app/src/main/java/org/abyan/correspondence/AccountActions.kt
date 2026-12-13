package org.abyan.correspondence

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.PasswordVisualTransformation
import org.json.JSONObject

@Composable
internal fun AccountActions(
    user: JSONObject,
    account: JSONObject,
    busy: Boolean,
    save: (String, String, JSONObject) -> Unit
) {
    val uid = account.getString("uid")
    if (uid == user.optString("uid")) return
    val path = "/api/admin/accounts/" + part(uid)
    if (account.optBoolean("isActive") && user.optBoolean("canDelegatePublishing")) {
        val grant = !account.optBoolean("canPublishBulletins")
        OutlinedButton(enabled = !busy, onClick = {
            save("$path/publishing", "PUT", JSONObject().put("uid", uid).put("enabled", grant))
        }) {
            Text(if (grant) "منح صلاحية نشر الأخبار والإعلانات" else "سحب صلاحية نشر الأخبار والإعلانات")
        }
    }

    var reason by remember(uid) { mutableStateOf("") }
    var password by remember(uid) { mutableStateOf("") }
    var confirmation by remember(uid) { mutableStateOf("") }
    HorizontalDivider()
    Text("إعادة تعيين كلمة المرور", style = MaterialTheme.typography.titleMedium)
    OutlinedTextField(reason, { reason = it.take(1000) }, Modifier.fillMaxWidth(),
        enabled = !busy, label = { Text("سبب إعادة التعيين") })
    OutlinedTextField(password, { password = it.take(128) }, Modifier.fillMaxWidth(),
        enabled = !busy, label = { Text("كلمة المرور الجديدة") }, singleLine = true,
        visualTransformation = PasswordVisualTransformation())
    OutlinedTextField(confirmation, { confirmation = it.take(128) }, Modifier.fillMaxWidth(),
        enabled = !busy, label = { Text("تأكيد كلمة المرور") }, singleLine = true,
        visualTransformation = PasswordVisualTransformation())
    if (password.length in 1..11) Text("أدخل 12 حرفًا على الأقل.")
    if (confirmation.isNotEmpty() && password != confirmation) Text("كلمتا المرور غير متطابقتين.")
    Button(
        enabled = !busy && reason.isNotBlank() && password.length in 12..128 && password == confirmation,
        onClick = { save("$path/password", "PUT", JSONObject().put("password",password).put("reason",reason)) }
    ) { Text("حفظ كلمة المرور وإنهاء جلسات الحساب") }
}
