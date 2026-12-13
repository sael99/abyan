package org.abyan.correspondence

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

private val auditLabels = mapOf(
    "letter_created" to "إنشاء مسودة",
    "letter_updated" to "تعديل مسودة",
    "letter_submitted" to "إحالة للاعتماد",
    "letter_returned" to "إرجاع لمسودة",
    "letter_approved" to "اعتماد رسمي",
    "letter_sent" to "إرسال وتصدير",
    "letter_received" to "استلام وقيد وارد",
    "letter_forwarded" to "إحالة لمكتب إضافي",
    "letter_archived" to "أرشفة للمكتب",
    "letter_unarchived" to "استعادة من الأرشيف",
    "attachment_uploaded" to "رفع مرفق",
    "archive_retention_updated" to "تحديث سياسة الاحتفاظ",
    "case_archive_viewed" to "استعراض الأرشيف",
    "case_acknowledged" to "تأكيد الاستلام",
    "case_clarification_requested" to "طلب استكمال",
    "case_clarification_responded" to "استكمال البيانات",
    "approval_delegated" to "تفويض اعتماد",
    "approval_delegation_revoked" to "إلغاء تفويض",
    "office_changed" to "تعديل سجل المكاتب",
    "platform_settings_changed" to "إعدادات البوابة",
    "portal_content_changed" to "إعدادات محتوى البوابة",
    "portal_bulletin_changed" to "إدارة محتوى البوابة",
    "account_changed" to "تعديل حساب",
    "archive_governance" to "حوكمة الأرشيف",
    "work_escalated" to "تصعيد عمل متأخر",
    "case_closed" to "إغلاق معاملة",
    "case_attachments_selected" to "اختيار مرفقات للرد",
    "attachment_deleted" to "حذف مرفق",
    "attachment_downloaded" to "تنزيل مرفق",
    "directive_added" to "إضافة تأشيرة توجيهية",
    "circular_issued" to "إصدار تعميم عام",
)

private val eventClock = DateTimeFormatter.ofPattern("d MMM yyyy، HH:mm:ss", Locale.forLanguageTag("ar-YE"))
    .withZone(ZoneId.of("Asia/Aden"))

internal fun adenEventTime(raw: String): String =
    runCatching { eventClock.format(Instant.parse(raw)) }.getOrElse { raw.ifBlank { "—" } }

@Composable internal fun StaffAuditEvent(row: JSONObject) {
    fun field(key: String) = if (row.isNull(key)) "—" else row.optString(key).ifBlank { "—" }
    val action = field("action")
    val role = when (val value = field("performedByRole")) {
        "manager" -> "مدير المكتب"
        "clerk" -> "موظف مراسلات"
        "reader" -> "مطّلع ومفتش"
        else -> value
    }
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(auditLabels[action] ?: action, style = MaterialTheme.typography.titleMedium, color = Accent)
        Text("المرجع · " + field("letterReference"))
        Text(field("performedByName") + " · " + role)
        Text(field("details"))
        Text(adenEventTime(field("timestamp")), style = MaterialTheme.typography.bodySmall)
    }
}

private val processingStages = mapOf(
    "draft" to "مسودة قيد الإعداد",
    "pending" to "قيد الاعتماد من المدير",
    "approved" to "معتمدة جاهزة للإرسال",
    "sent" to "مرسلة رسمياً ومستلمة"
)

@Composable internal fun StaffAnalytics(result: JSONObject, offices: List<JSONObject>, user: JSONObject) {
    val a = result.optJSONObject("analytics")
    if (a == null) {
        Text("تعذّر قراءة الإحصاءات. أعد تحديث البيانات.")
        return
    }
    val names = remember(offices) { offices.associate { it.optString("id") to it.optString("nameAr") } }
    val officeId = user.optString("officeId")
    Text("نطاق المكتب · " + names[officeId].orEmpty().ifBlank { officeId })
    GlassPanel {
        val fields = mapOf(
            "totalLetters" to "إجمالي المراسلات", "inboxCount" to "الوارد النشط",
            "outboxCount" to "الصادر النشط", "urgentCount" to "مراسلات عاجلة",
            "archivedCount" to "المؤرشف", "completedRate" to "نسبة الإرسال المكتمل"
        )
        fields.forEach { (key, label) ->
            val value = if (a.isNull(key)) "—" else a.optString(key) + if (key == "completedRate") "٪" else ""
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(label, Modifier.weight(1f))
                Text(value, style = MaterialTheme.typography.titleMedium, color = Accent)
            }
        }
    }
    GlassPanel {
        Text("توزيع المراسلات حسب مراحل المعالجة", style = MaterialTheme.typography.titleMedium)
        val total = a.optInt("totalLetters")
        val stages = a.optJSONArray("statusBreakdown").records()
        if (stages.isEmpty()) Text("لا توجد بيانات متاحة حالياً")
        stages.forEach { entry ->
            val count = entry.optInt("count")
            val ratio = if (total > 0) (count.toDouble() / total).coerceIn(0.0, 1.0) else 0.0
            val key = entry.optString("status")
            Text((processingStages[key] ?: key) + " · $count (${Math.round(ratio * 100)}٪)")
            LinearProgressIndicator(progress = { ratio.toFloat() }, modifier = Modifier.fillMaxWidth())
        }
    }
    GlassPanel {
        Text("حجم المراسلات الصادرة بحسب الجهة", style = MaterialTheme.typography.titleMedium)
        val sources = a.optJSONArray("officeBreakdown").records()
        if (sources.isEmpty()) Text("لا توجد بيانات متاحة حالياً")
        sources.forEach { entry ->
            val id = entry.optString("officeId")
            val name = names[id].orEmpty().ifBlank { entry.optString("name").ifBlank { id } }
            Text(name + " · " + entry.optInt("count") + " خطاب")
        }
        if (names.isNotEmpty()) Text("الجهات المتاحة في الدليل · " + names.size)
    }
}

// Keep policy drafts across automatic refreshes of the surrounding list.
@Composable internal fun InlineStaffPolicy(section: String, token: String, expired: () -> Unit, saved: () -> Unit) {
    val delegation = section == "delegation"
    val path = if (delegation) "/api/approval-delegation" else "/api/archive-retention"
    val title = if (delegation) "تفويض الاعتماد" else "مدد الاحتفاظ"
    var expanded by remember(token) { mutableStateOf(false) }
    var revision by remember(token) { mutableIntStateOf(0) }
    var data by remember(token) { mutableStateOf<JSONObject?>(null) }
    var saving by remember(token) { mutableStateOf(false) }
    var error by remember(token) { mutableStateOf("") }
    var notice by remember(token) { mutableStateOf("") }
    val scope = rememberCoroutineScope()
    fun failed(e: Exception) {
        if (e is CancellationException) throw e
        if (e is StaffError && e.status == 401) expired() else error = staffMessage(e)
    }
    TextButton(enabled = !saving, onClick = {
        expanded = !expanded
        data = null
        notice = ""
        error = ""
    }) { Text(if (expanded) "إخفاء $title" else title) }
    if (!expanded) return
    LaunchedEffect(token, revision) {
        error = ""
        try { data = staffRequest(path, token) } catch (e: Exception) { failed(e) }
    }
    GlassPanel {
        if (notice.isNotBlank()) Text(notice)
        if (error.isNotBlank()) {
            Text(error)
            if (data == null) TextButton(onClick = { revision++ }) { Text("إعادة المحاولة") }
        }
        if (data == null && error.isBlank()) LinearProgressIndicator(Modifier.fillMaxWidth())
        data?.let { settings ->
            key(revision) {
                PolicyForm(section, settings, saving) { body ->
                    if (!saving) {
                        saving = true
                        error = ""
                        notice = ""
                        scope.launch {
                            try {
                                staffRequest(path, token, "PUT", body)
                                data = null
                                notice = when {
                                    !delegation -> "تم حفظ مدد الاحتفاظ"
                                    body.isNull("delegateUid") -> "تم إلغاء التفويض"
                                    else -> "تم حفظ التفويض"
                                }
                                revision++
                                saved()
                            } catch (e: Exception) { failed(e) } finally { saving = false }
                        }
                    }
                }
            }
        }
    }
}

@Composable internal fun ArchiveEntry(
    row: JSONObject, offices: List<JSONObject>, busy: Boolean, openDocument: (String) -> Unit
) {
    val template = row.optString("template")
    val type = when (template) {
        "paper_intake" -> "وارد ورقي"
        "financial_opinion" -> "طلب إفادة مالية"
        "plan_approval" -> "طلب اعتماد خطة"
        "implementation_followup" -> "متابعة تنفيذ توجيه"
        else -> template
    }
    val office = offices.firstOrNull { it.optString("id") == row.optString("officeId") }
    val documents = row.optJSONArray("documents").records()
    val match = row.optJSONObject("ocrMatch")
    val target = match?.optString("documentId").orEmpty().ifBlank { row.optString("id") }
    TextButton(enabled = !busy && target.isNotBlank(), onClick = { openDocument(target) }) {
        Text(row.optString("title"), style = MaterialTheme.typography.titleMedium)
    }
    Text(row.optString("referenceNumber") + " · " + type + " · ${documents.size} وثيقة متاحة")
    Text(office?.optString("nameAr") ?: row.optString("officeId"))
    Text((if (template == "paper_intake") "أُرشف في " else "أُغلقت في ") + adenEventTime(row.optString("closedAt")))
    if (!row.isNull("retentionReviewAt")) Text("مراجعة الاحتفاظ · " + adenEventTime(row.optString("retentionReviewAt")))
    row.optJSONArray("stages").records().forEach { stage ->
        val name = when (val value = stage.optString("status")) {
            "awaiting_governor" -> "بانتظار إجراء مكتب المحافظ"
            "awaiting_finance" -> "بانتظار الإفادات"
            "awaiting_final_reply" -> "بانتظار الرد النهائي من مكتب المحافظ"
            "closed" -> "مغلقة"
            else -> value
        }
        val hours = runCatching {
            java.time.Duration.between(Instant.parse(stage.getString("startedAt")),
                Instant.parse(stage.getString("completedAt"))).toMillis() / 3600000.0
        }.getOrNull()
        Text(if (hours == null) name else name + " · %.1f ساعة".format(hours))
    }
    match?.let { Text(it.optString("fileName") + " · " + it.optString("snippet"), color = Accent) }
    documents.forEach { doc ->
        val id = doc.optString("id")
        TextButton(enabled = !busy && id.isNotBlank(), onClick = { openDocument(id) }) {
            Text(doc.optString("title"))
        }
    }
}
