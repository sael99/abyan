package org.abyan.correspondence

import androidx.compose.foundation.layout.Column
import androidx.compose.material3.*
import androidx.compose.runtime.*
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

@Composable internal fun VerificationDialog(close: () -> Unit) {
    var reference by remember { mutableStateOf("") }
    var message by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    AlertDialog(onDismissRequest = close, title = { Text("التحقق الإلكتروني من صحة المراسلات") },
        text = {
            Column {
                OutlinedTextField(reference, { reference = it; message = "" }, enabled = !loading,
                    label = { Text("الرقم المرجعي") }, singleLine = true)
                if (loading) CircularProgressIndicator()
                if (message.isNotBlank()) Text(message)
            }
        },
        confirmButton = {
            TextButton(enabled = reference.isNotBlank() && !loading, onClick = {
                loading = true
                message = ""
                scope.launch {
                    try {
                        val response = staffRequest("/api/verify/" + part(reference.trim()))
                        message = if (response.optBoolean("isValid")) listOf(
                            "يطابق هذا المرجع مراسلة مرسلة في السجل. البحث بالرقم لا يفحص نسخة الوثيقة.",
                            response.optJSONObject("letter")?.let { if(it.isNull("title")) "" else it.optString("title") }.orEmpty()
                        ).filter { it.isNotBlank() }.joinToString("\n")
                        else "لم نعثر على مراسلة مرسلة بهذا الرقم المرجعي."
                    } catch (e: CancellationException) { throw e }
                    catch (e: Exception) { message = staffMessage(e) }
                    finally { loading = false }
                }
            }) { Text("تحقق") }
        }, dismissButton = { TextButton(onClick = close) { Text("إغلاق") } })
}
