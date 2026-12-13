package org.abyan.correspondence

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import org.json.JSONObject
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

private val adenDate = DateTimeFormatter.ofPattern("d MMM yyyy، HH:mm", Locale.forLanguageTag("ar-YE"))
    .withZone(ZoneId.of("Asia/Aden"))

internal fun letterDate(value: String): String =
    runCatching { adenDate.format(Instant.parse(value)) }.getOrElse { value.take(10) }

internal fun JSONObject.letterField(name: String): String = if (isNull(name)) "" else optString(name).trim()

internal fun JSONObject.officeIds(name: String): List<String> {
    val array = optJSONArray(name) ?: return emptyList()
    return (0 until array.length()).mapNotNull { i -> array.optString(i).takeIf { it.isNotBlank() } }
}

@Composable internal fun LetterClassification(row: JSONObject) {
    val priority = when (row.letterField("priority")) {
        "normal" -> "عادية"
        "urgent" -> "عاجلة"
        "top_urgent" -> "عاجلة جدًا"
        else -> ""
    }
    val privacy = when (row.letterField("confidentiality")) {
        "normal" -> "عادي"
        "confidential" -> "سري"
        "top_secret" -> "سري للغاية"
        else -> ""
    }
    val labels = listOf(priority, privacy, if (row.optBoolean("isCircular")) "تعميم عام" else "")
        .filter { it.isNotBlank() }
    if (labels.isNotEmpty()) Text(labels.joinToString(" · "), style = MaterialTheme.typography.labelLarge,
        color = if (row.letterField("priority") in listOf("urgent","top_urgent")) Accent else Milk)
}

@Composable internal fun LetterHistory(item: JSONObject, offices: Map<String, String>) {
    var expanded by remember(item) { mutableStateOf(false) }
    val author = item.letterField("authorName")
    if (author.isNotEmpty()) Text("محرر المسودة · $author")
    val created = item.letterField("createdAt")
    if (created.isNotEmpty()) Text("تاريخ التحرير · " + letterDate(created))
    val destination = item.letterField("originalDestinationOfficeId")
    val additional = item.officeIds("receivedOffices").filter { it != destination }
    val signature = item.optJSONObject("digitalSignature")
    if (signature == null && additional.isEmpty()) return
    TextButton(onClick = { expanded = !expanded }) {
        Text(if (expanded) "إخفاء التفاصيل" else "تفاصيل الاستلام والاعتماد")
    }
    if (!expanded) return
    if (additional.isNotEmpty()) {
        Text("المكاتب المستلمة والمحالة إليها")
        Text(additional.joinToString("، ") { offices[it] ?: it })
    }
    signature?.let { record ->
        Text("بيانات الاعتماد المسجّلة", style = MaterialTheme.typography.titleMedium)
        listOf("signedByName" to "الاسم", "signerTitle" to "الصفة", "signedByEmail" to "البريد الإلكتروني",
            "signedAt" to "وقت الاعتماد", "certificateSerial" to "معرّف المعتمِد", "algorithm" to "الخوارزمية",
            "signatureHash" to "البصمة").forEach { (key, label) ->
            val value = if (key == "algorithm" && record.letterField(key) != "SHA-256 / approval-v1") "سجل اعتماد سابق" else record.letterField(key)
            if (value.isNotEmpty()) Text("$label · " + if (key == "signedAt") letterDate(value) else value)
        }
    }
}

@Composable internal fun LetterCard(title: String, reference: String, office: String, date: String,
                                    status: String, row: JSONObject? = null, outgoing: Boolean = false,
                                    open: () -> Unit) {
    GlassPanel(click = open) {
        Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(5.dp)) {
            Text(title, style = MaterialTheme.typography.titleMedium)
            if (row != null) {
                LetterClassification(row)
                val note = row.letterField("returnNote")
                if (outgoing) {
                    val author = row.letterField("authorName")
                    if (author.isNotEmpty()) Text("محرر المسودة · $author", style = MaterialTheme.typography.bodySmall)
                    if (row.letterField("status") == "draft" && note.isNotEmpty()) Text("ملاحظة الإعادة · $note")
                } else {
                    val preview = row.letterField("body").take(240)
                    if (preview.isNotEmpty()) Text(preview, maxLines = 2, overflow = TextOverflow.Ellipsis,
                        style = MaterialTheme.typography.bodyMedium)
                }
            }
            Text(listOf(office, "\u2066$date\u2069").joinToString(" · "), style = MaterialTheme.typography.bodySmall)
            Text("\u2066$reference\u2069 · $status", color = MaterialTheme.colorScheme.primary)
        }
    }
}
