package org.abyan.correspondence

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate

internal val staffCitizenCategories = mapOf(
    "general" to "عام", "service_delay" to "تأخر خدمة أو معاملة", "sanitation" to "نظافة ومخلفات",
    "water" to "مياه", "roads" to "طرق وبنية تحتية", "education" to "تعليم",
    "health" to "صحة", "conduct" to "سلوك موظف أو جهة"
)
internal val staffCitizenKinds = mapOf("complaint" to "شكوى", "suggestion" to "مقترح", "report" to "بلاغ خدمي")
private val proposals = mapOf("evaluation" to "قيد التقييم", "study" to "يحتاج دراسة",
    "pilot" to "معتمد للتجربة", "implementing" to "جارٍ التنفيذ", "implemented" to "منفذ", "rejected" to "غير معتمد")

@Composable internal fun CitizenGovernance(token: String, user: JSONObject) {
    val tabs = buildMap {
        put("oversight", "مؤشرات طلبات المواطنين")
        if (user.optBoolean("canManageAccounts")) {
            put("reviewers", "مراجعو الشكاوى الحساسة")
            put("messages", "سجل محاكاة الرسائل")
        }
        if (user.optString("officeId") == "governor_office" && user.optString("role") == "manager")
            put("policy", "سياسة المهل")
    }
    var selected by remember(token) { mutableStateOf("oversight") }
    val tab = selected.takeIf { it in tabs } ?: "oversight"
    var offices by remember(token) { mutableStateOf(emptyList<JSONObject>()) }
    var refresh by remember { mutableIntStateOf(0) }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(10.dp)) {
        if (tabs.size > 1 && !busy) StaffChoice("القسم", tab, tabs.toList()) { selected = it }
        else Text(tabs.getValue(tab), style = MaterialTheme.typography.titleLarge)
        key(tab, token) {
            var query by remember { mutableStateOf("") }
            val path = when (tab) {
                "reviewers" -> "/api/admin/citizen-reviewers"
                "messages" -> "/api/admin/citizen-reviewers/messages"
                "policy" -> "/api/citizen/requests/settings/policy"
                else -> "/api/citizen/requests/oversight$query"
            }
            var data by remember(path) { mutableStateOf<JSONObject?>(null) }
            var error by remember(path) { mutableStateOf("") }
            var saved by remember { mutableStateOf(false) }
            LaunchedEffect(path, refresh) {
                do {
                    try {
                        if (tab == "oversight" || tab == "reviewers") {
                            offices = staffRequest("/api/offices", token).getJSONArray("offices").records()
                        }
                        data = staffRequest(path, token)
                        error = ""
                    } catch (e: CancellationException) { throw e }
                    catch (e: Exception) {
                        if(e is StaffError && e.status in setOf(401,403)) data=null
                        error = staffMessage(e)
                    }
                    if (tab != "oversight" && tab != "messages") break
                    delay(if (tab == "messages") 15000L else 30000L)
                } while (true)
            }
            val names = offices.associate { it.optString("id") to it.optString("nameAr") }
            if (tab == "oversight") OversightFilters(offices) { query = it; refresh++ }
            if (error.isNotBlank()) {
                Text(error)
                TextButton(enabled = !busy, onClick = { refresh++ }) { Text("إعادة التحميل") }
            }
            if (saved) Text("تم حفظ التعديلات.")
            if (busy || (data == null && error.isBlank())) LinearProgressIndicator(Modifier.fillMaxWidth())
            fun save(body: JSONObject) {
                if (busy) return
                busy = true
                error = ""
                saved = false
                scope.launch {
                    try {
                        val result = staffRequest(path, token, "PUT", body)
                        data = if (tab == "reviewers") JSONObject(data.toString())
                            .put("uids", result.getJSONArray("uids")) else result
                        saved = true
                    } catch (e: CancellationException) { throw e }
                    catch (e: Exception) { error = staffMessage(e) }
                    finally { busy = false }
                }
            }
            data?.let { result ->
                when (tab) {
                    "reviewers" -> key(result) { ReviewerSettings(result, names, user.optString("uid"), busy, ::save) }
                    "policy" -> key(result) { DeadlinePolicy(result, busy, ::save) }
                    "messages" -> {
                        Text("محاكاة محلية فقط، لا تُرسل رسائل خارجية. تُعاد المحاولة تلقائيًا حتى ثلاث مرات.")
                        val labels=mapOf("pending" to "بانتظار المحاكاة","processing" to "جارٍ التنفيذ",
                            "retry" to "بانتظار إعادة المحاولة","simulated" to "نجحت المحاكاة","failed" to "فشلت المحاكاة")
                        result.optJSONObject("counts")?.let { counts ->
                            counts.keys().forEach { Text("${labels[it]?:it} · ${counts.optInt(it)}") }
                        }
                        val deliveries = result.optJSONArray("deliveries").records()
                        if (deliveries.isEmpty()) Text("لا توجد رسائل مسجلة.")
                        deliveries.forEach { row -> GlassPanel {
                            Text(row.optString("maskedRecipient") + " · " + row.optString("at"))
                            Text(row.optString("message"))
                        } }
                    }
                    else -> OversightResults(result, names)
                }
            }
        }
    }
}

@Composable private fun OversightFilters(offices: List<JSONObject>, apply: (String) -> Unit) {
    var from by remember { mutableStateOf("") }
    var to by remember { mutableStateOf("") }
    var office by remember { mutableStateOf("") }
    var district by remember { mutableStateOf("") }
    OutlinedTextField(from, { from = it }, label = { Text("من YYYY-MM-DD") }, singleLine = true)
    OutlinedTextField(to, { to = it }, label = { Text("إلى YYYY-MM-DD") }, singleLine = true)
    fun options(rows: List<JSONObject>) = rows.map { it.optString("id") to it.optString("nameAr") }
    StaffChoice("المكتب", office, listOf("" to "جميع المكاتب") + options(offices)) { office = it }
    StaffChoice("المديرية", district, listOf("" to "جميع المديريات") +
        options(offices.filter { it.optString("category") == "directorate" })) { district = it }
    val valid = listOf(from, to).all { it.isEmpty() || runCatching { LocalDate.parse(it) }.isSuccess } &&
        (from.isEmpty() || to.isEmpty() || from <= to)
    if (!valid) Text("تحقق من التاريخ وترتيب الفترة.")
    Button(enabled = valid, onClick = {
        val filters = mapOf("from" to from, "to" to to, "officeId" to office, "districtId" to district)
        apply(filters.filterValues { it.isNotBlank() }.entries.joinToString("&", "?") { "${it.key}=${part(it.value)}" })
    }) { Text("تطبيق المرشحات") }
    TextButton(onClick = {
        from = ""; to = ""; office = ""; district = ""
        apply("")
    }) { Text("مسح المرشحات") }
}

@Composable private fun OversightResults(data: JSONObject, names: Map<String, String>) {
    Text(data.optString("scope"))
    if (!data.isNull("generatedAt")) Text("آخر تحديث · " + data.optString("generatedAt"))
    Text("الإجمالي ${data.optInt("total")} · المتأخر ${data.optInt("overdue")}")
    for ((id, label) in mapOf("firstResponse" to "أول رد", "resolution" to "الحل", "ratings" to "التقييم")) {
        val row = data.optJSONObject(id) ?: continue
        val field = if (id == "ratings") "average" else "hours"
        val value = if (row.isNull(field)) "—" else "%.1f".format(row.optDouble(field))
        val samples = row.optInt(if (id == "ratings") "count" else "samples")
        val unit = if (field == "hours" && samples > 0) " ساعة" else ""
        Text("متوسط $label · $value$unit · عدد العينات $samples")
    }
    for ((id, label) in mapOf("confirmed" to "التأكيد", "reopened" to "إعادة الفتح", "onTime" to "الرد في المهلة")) {
        val row = data.optJSONObject(id) ?: continue
        val count=row.optInt("count")
        val total=row.optInt("total")
        val percentage=if(total==0) "—" else "%.1f%%".format(100.0*count/total)
        Text("$label · $count من $total · $percentage")
    }
    for ((id, label) in mapOf("offices" to "المكاتب", "districts" to "المديريات", "categories" to "الفئات", "proposals" to "المقترحات")) {
        val rows = data.optJSONArray(id).records()
        if (rows.isEmpty()) continue
        Text(label, style = MaterialTheme.typography.titleMedium)
        rows.forEach { row ->
            val key = row.optString("id", row.optString("state"))
            val name = when (id) {
                "categories" -> staffCitizenCategories[key]
                "proposals" -> proposals[key]
                else -> names[key]
            } ?: if (key == "unknown") "غير محدد" else key
            if (id == "proposals") Text("$name · ${row.optInt("count")}")
            else Text("$name · ${row.optInt("total")} · متأخر ${row.optInt("overdue")} · أعيد فتحه ${row.optInt("reopened")}")
        }
    }
}

@Composable private fun ReviewerSettings(data: JSONObject, names: Map<String,String>, self: String,
                                         busy: Boolean, save: (JSONObject) -> Unit) {
    val users = data.optJSONArray("users").records().filter { it.optString("uid") != self }
    val uids = data.optJSONArray("uids") ?: JSONArray()
    var selected by remember { mutableStateOf(List(uids.length()) { uids.getString(it) }.toSet()) }
    var reason by remember { mutableStateOf("") }
    val choices = users.associateBy { it.optString("uid") }
    Text("اختر حتى 30 مديرًا نشطًا. يتعذر تعيين حسابك مراجعًا.")
    Text("يُستبعد مراجع الجهة المشكو منها تلقائيًا. إدارة القائمة لا تمنح حق الاطلاع على الملفات الحساسة.")
    for (uid in choices.keys + selected) {
        val person = choices[uid]
        Row {
            Checkbox(uid in selected, { checked -> selected = if (checked) selected + uid else selected - uid },
                enabled = !busy && (uid in selected || selected.size < 30))
            Text(if (person == null) "مراجع غير متاح · $uid" else
                person.optString("displayName") + " · " + names[person.optString("officeId")].orEmpty())
        }
    }
    OutlinedTextField(reason, { reason = it }, enabled = !busy, label = { Text("سبب التعديل") })
    Button(enabled = !busy && selected.all { it in choices } && reason.trim().length in 1..1000,
        onClick = { save(JSONObject().put("uids", JSONArray(selected.toList())).put("reason", reason.trim())) }) {
        Text("حفظ المراجعين")
    }
}

@Composable private fun DeadlinePolicy(data: JSONObject, busy: Boolean, save: (JSONObject) -> Unit) {
    val fields = remember { mutableStateMapOf<String,String>() }
    var reason by remember { mutableStateOf("") }
    var basis by remember { mutableStateOf(data.optString("basis", "trial")) }
    var reference by remember { mutableStateOf(data.optString("approvalReference")) }
    @Composable fun number(key: String, label: String, source: JSONObject? = data): String {
        val value = fields[key] ?: source?.optString(key).orEmpty()
        OutlinedTextField(value, { fields[key] = it }, enabled = !busy, label = { Text(label) }, singleLine = true)
        return value
    }
    val days = number("processingDays", "أيام المعالجة (1–90)").toIntOrNull() ?: 0
    val confirmation = number("confirmationDays", "أيام تأكيد الحل (1–30)").toIntOrNull() ?: 0
    val warning = number("warningHours", "التنبيه قبل انتهاء المهلة بالساعات").toIntOrNull() ?: 0
    var valid = days in 1..90 && confirmation in 1..30 && warning in 1..days * 24
    val body = JSONObject().put("processingDays", days).put("confirmationDays", confirmation).put("warningHours", warning)
    Text("مهل خاصة بالأيام. اترك الحقل فارغًا لاستخدام المهلة الافتراضية.")
    for ((group, labels) in mapOf("processingByKind" to staffCitizenKinds, "processingByCategory" to staffCitizenCategories)) {
        val overrides = JSONObject()
        for ((key, label) in labels) {
            val value = number(key, label, data.optJSONObject(group))
            if (value.isBlank()) continue
            val duration = value.toIntOrNull() ?: 0
            if (duration !in 1..90 || duration * 24 < warning) valid = false
            overrides.put(key, duration)
        }
        body.put(group, overrides)
    }
    if (!valid) Text("تحقق من المدد. يجب ألا تتجاوز فترة التنبيه أقصر مهلة معالجة.")
    StaffChoice("حالة الاعتماد", basis, listOf("trial" to "تجريبية", "approved" to "معتمدة")) { basis = it }
    if (basis == "approved") OutlinedTextField(reference, { reference = it }, label = { Text("مرجع قرار الاعتماد") })
    OutlinedTextField(reason, { reason = it }, label = { Text("سبب التعديل") })
    Button(enabled = !busy && valid && reason.trim().length in 1..1000 &&
        (basis == "trial" || reference.trim().length in 1..200), onClick = {
        save(body.put("basis", basis).put("approvalReference", reference.trim()).put("reason", reason.trim()))
    }) { Text("حفظ سياسة المهل") }
}
