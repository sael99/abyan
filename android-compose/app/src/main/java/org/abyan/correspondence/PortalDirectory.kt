package org.abyan.correspondence

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import org.json.JSONObject

@Composable internal fun PortalDirectory(page:String, open:(String)->Unit) {
    val services = page == "/services"
    val title = when(page) {
        "/services" -> "دليل الخدمات الإلكترونية"
        "/offices" -> "دليل الجهات"
        "/directorates" -> "دليل المديريات"
        "/privacy" -> "الخصوصية والمساعدة"
        else -> "تواصل معنا"
    }
    val directory = page !in setOf("/privacy","/contact")
    var query by rememberSaveable { mutableStateOf("") }
    var active by rememberSaveable { mutableStateOf(false) }
    var category by rememberSaveable { mutableStateOf("") }
    var office by rememberSaveable { mutableStateOf("") }
    var selected by rememberSaveable { mutableStateOf("") }
    var retry by remember { mutableIntStateOf(0) }
    var error by remember { mutableStateOf(false) }
    var content by remember { mutableStateOf<JSONObject?>(null) }
    var offices by remember { mutableStateOf(emptyList<JSONObject>()) }
    LaunchedEffect(retry) {
        if (!directory) return@LaunchedEffect
        error = false
        try {
            offices = staffRequest("/api/offices").getJSONArray("offices").records()
            content = staffRequest("/api/public/portal-content")
        } catch(e: CancellationException) { throw e }
        catch(_: Exception) { error = true }
    }
    val catalog = content?.optJSONArray("services").records()
    val profiles = content?.optJSONArray("officeProfiles").records()
    fun name(id:String) = offices.find { it.optString("id")==id }?.optString("nameAr").orEmpty()
    fun normalize(s:String) = s.trim().replace(Regex("[أإآ]"),"ا").replace(Regex("[ً-ْـ]"),"")
    val rows = (if(services) catalog else offices).filter { row ->
        val district = row.optString("category")=="directorate" && row.optString("kind")!="branch" && row.optString("parentOfficeId").isBlank()
        val text = if(services) row.optString("title")+" "+row.optString("description") else row.optString("nameAr")
        (services || district==(page=="/directorates")) && (!active || row.optBoolean("active")) &&
            (office.isEmpty() || row.optString("officeId")==office) &&
            (category.isEmpty() || row.optString("category")==category) &&
            normalize(text).contains(normalize(query),ignoreCase=true)
    }
    BackHandler(selected.isNotEmpty()) { selected="" }
    val detail = rows.find { it.optString("id")==selected }
    key(detail?.optString("id")) {
        LazyColumn(Modifier.fillMaxSize(), contentPadding=PaddingValues(16.dp), verticalArrangement=Arrangement.spacedBy(12.dp)) {
            item { GlassButton(if(detail==null)"الرئيسية" else "العودة إلى الدليل") {
                if(detail==null) open("home") else selected=""
            } }
            item { Text(title,style=MaterialTheme.typography.headlineSmall) }
            when {
                page=="/privacy" -> item { GlassPanel {
                    Text("تُستخدم البيانات المدخلة لمعالجة الطلب ومتابعته. تظهر للمستفيد حالته والرد المنشور وطلبات الاستكمال، وتبقى الإفادات الداخلية ضمن بيئة الموظفين.")
                    Text("احتفظ برقم الطلب ورقم الجوال المستخدم للتقديم ولا تشاركهما مع الآخرين.")
                    GlassButton("المساعدة والتواصل"){open("/contact")}
                } }
                page=="/contact" -> item { GlassPanel {
                    Text("اختر قناة التواصل المناسبة لموضوعك.")
                    GlassButton("تقديم شكوى أو مقترح"){open("/services/complaints/apply")}
                    GlassButton("متابعة بلاغ أو طلب"){open("/services/track")}
                    GlassButton("دليل الجهات"){open("/offices")}
                    GlassButton("دليل المديريات"){open("/directorates")}
                } }
                error -> item { GlassPanel { Text("تعذّر تحميل الدليل."); GlassButton("إعادة المحاولة"){retry++} } }
                content==null -> item { LinearProgressIndicator(Modifier.fillMaxWidth()) }
                detail!=null -> item { GlassPanel {
                    Text(if(services) detail.optString("title") else detail.optString("nameAr"),style=MaterialTheme.typography.titleLarge)
                    val data = if(services) detail else profiles.find { it.optString("id")==selected }
                    if(data==null) Text("لم تُنشر بيانات التواصل بعد.")
                    else {
                        val fields = if(services) listOf("description" to "عن الخدمة","audience" to "المستفيدون","fees" to "الرسوم","duration" to "مدة المعالجة","coverage" to "النطاق الجغرافي")
                            else listOf("description" to "عن الجهة","address" to "العنوان","phone" to "الهاتف","email" to "البريد الإلكتروني","workingHours" to "ساعات العمل")
                        for((field,label) in fields) if(!data.isNull(field) && data.optString(field).isNotBlank()) {
                            Text(label,color=Accent)
                            Text(data.optString(field))
                        }
                    }
                    if(services) {
                        Text(name(detail.optString("officeId")).ifBlank { "قيد اعتماد الجهة المختصة" })
                        for((field,label) in listOf("requirements" to "المتطلبات","steps" to "خطوات الخدمة")) {
                            Text(label,color=Accent)
                            val list=detail.optJSONArray(field)
                            if(list==null || list.length()==0) Text("قيد الاعتماد")
                            else for(i in 0 until list.length()) Text("• "+list.optString(i))
                        }
                        if(detail.optBoolean("active")) GlassButton("بدء الطلب",primary=true){open("/services/complaints/apply")}
                        else Text("التقديم غير متاح حالياً")
                    } else catalog.filter { it.optString("officeId")==selected }.forEach { service ->
                        Text(service.optString("title"))
                        if(service.optBoolean("active")) GlassButton("بدء الطلب"){open("/services/complaints/apply")}
                    }
                } }
                else -> {
                    item { GlassPanel {
                        TextField(query,{query=it},Modifier.fillMaxWidth(),label={Text("بحث")},singleLine=true)
                        if(services) {
                            GlassButton(if(active)"عرض جميع الخدمات" else "المتاحة فقط"){active=!active}
                            StaffChoice("الفئة",category,listOf("" to "كل الفئات")+catalog.map{it.optString("category")}.distinct().map{it to it}){category=it}
                            StaffChoice("الجهة",office,listOf("" to "كل الجهات")+offices.map{it.optString("id") to it.optString("nameAr")}){office=it}
                        }
                    } }
                    if(rows.isEmpty()) item { Text("لا توجد نتائج مطابقة.") }
                    items(rows) { row -> GlassPanel(click={selected=row.optString("id")}) {
                        Text(row.optString(if(services)"title" else "nameAr"),style=MaterialTheme.typography.titleMedium)
                        if(services) {
                            Text(row.optString("description"))
                            Text(if(row.optBoolean("active")) "متاحة للتجربة" else "قريباً",color=Accent)
                        }
                        Text("عرض التفاصيل",color=Accent)
                    } }
                }
            }
        }
    }
}
