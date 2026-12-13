package org.abyan.correspondence

import android.net.Uri
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import org.json.JSONArray
import java.io.IOException

internal class StaffError(val status: Int, message: String): IOException(message)
internal fun JSONArray?.records(): List<JSONObject> = if (this == null) emptyList() else (0 until length()).mapNotNull { optJSONObject(it) }
internal fun part(value: String): String = Uri.encode(value)

internal suspend fun setBulletinPublishing(token: String, uid: String, enabled: Boolean) {
    require(uid.isNotBlank())
    val result = staffRequest(
        "/api/admin/accounts/${part(uid)}/publishing",
        token, "PUT", JSONObject().put("enabled", enabled)
    )
    if (result.opt("enabled") != enabled) {
        throw StaffError(502, "تعذّر تأكيد حالة صلاحية النشر. حدّث قائمة الحسابات.")
    }
}

private fun staffFailure(path: String, status: Int): String = when {
    path == "/api/auth/login" && status == 404 -> "خدمة دخول الموظفين غير مفعّلة على هذا الخادم."
    status == 401 -> "يلزم تسجيل الدخول مجددًا."
    status == 403 -> "لا يملك الحساب صلاحية تنفيذ الإجراء."
    status == 429 -> "تجاوزت عدد المحاولات المتاحة. انتظر قليلًا ثم أعد المحاولة."
    status == 503 -> "الخدمة غير متاحة مؤقتًا. أعد المحاولة لاحقًا."
    else -> "تعذر تنفيذ الطلب ($status)"
}

internal suspend fun staffRequest(path: String, token: String = "", method: String = "GET", body: JSONObject? = null): JSONObject = withContext(Dispatchers.IO) {
    require(path.startsWith("/api/"))
    val http = connection(path)
    try {
        http.useCaches = false
        http.requestMethod = method
        http.setRequestProperty("Cache-Control","no-store")
        if (token.isNotEmpty()) http.setRequestProperty("Authorization","Bearer $token")
        if (body != null) {
            http.doOutput = true
            http.setRequestProperty("Content-Type","application/json")
            http.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
        }
        val status = http.responseCode
        if (status !in 200..299) {
            val raw = http.errorStream?.bufferedReader()?.use { it.readText() }.orEmpty()
            val message = runCatching { JSONObject(raw).optString("error") }.getOrDefault("")
            throw StaffError(status, message.ifBlank { staffFailure(path, status) })
        }
        if (status == 204) return@withContext JSONObject()
        val raw = http.inputStream.bufferedReader().use { it.readText() }
        if (raw.isBlank()) JSONObject() else JSONObject(raw)
    } finally { http.disconnect() }
}
