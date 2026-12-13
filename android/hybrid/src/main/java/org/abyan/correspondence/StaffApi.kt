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
            throw StaffError(status, message.ifBlank { "تعذر تنفيذ الطلب ($status)" })
        }
        val raw = http.inputStream.bufferedReader().use { it.readText() }
        if (raw.isBlank()) JSONObject() else JSONObject(raw)
    } finally { http.disconnect() }
}
