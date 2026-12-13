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
                        message = if (response.optBoolean("isValid")) listOf("وثيقة رسمية معتمدة",
                            response.optJSONObject("letter")?.optString("title").orEmpty()).joinToString("\n")
                        else "لم يتم العثور على وثيقة رسمية معتمدة مطابقة لهذا الرقم المرجعي"
                    } catch (e: CancellationException) { throw e }
                    catch (e: Exception) { message = staffMessage(e) }
                    finally { loading = false }
                }
            }) { Text("تحقق") }
        }, dismissButton = { TextButton(onClick = close) { Text("إغلاق") } })
}
