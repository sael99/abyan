package org.abyan.correspondence

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import org.json.JSONObject

@Composable private fun AboutAbyan(open:(String)->Unit) {
    val browser=LocalUriHandler.current
    var failed by remember { mutableStateOf(false) }
    val agriculture="https://mokhacenter.org/wp-content/uploads/2024/08/%D8%A2%D8%AB%D8%A7%D8%B1-%D8%AA%D8%BA%D9%8A%D8%B1-%D8%A7%D9%84%D9%85%D9%86%D8%A7%D8%AE-%D9%88%D8%A7%D9%84%D8%AD%D8%B1%D8%A8-%D8%B9%D9%84%D9%89-%D8%A7%D9%84%D9%82%D8%B7%D8%A7%D8%B9-%D8%A7%D9%84%D8%B2%D8%B1%D8%A7%D8%B9%D9%8A-%D9%81%D9%8A-%D9%85%D8%AD%D8%A7%D9%81%D8%B8%D8%A9-%D8%A3%D8%A8%D9%8A%D9%86.pdf#page=41"
    GlassPanel {
        Text("أبين ومقوماتها",style=MaterialTheme.typography.titleLarge)
        Text("تقع أبين شرق عدن في جنوب اليمن، ومركزها زنجبار. تضم 11 مديرية، وتشتهر دلتا أبين ووادي بنا بزراعة القطن والخضروات والفواكه والحبوب.")
        Text("الشريط الساحلي والثروة السمكية",color=Accent)
        Text("يمتد الساحل على البحر العربي من زنجبار عبر شُقرة إلى أحور. تنتشر على امتداده مراكز الإنزال السمكي وتجهيز الأسماك وحفظها ونقلها.")
        GlassButton("تعرّف إلى المديريات"){open("/directorates")}
        Text("أبين بالأرقام",style=MaterialTheme.typography.titleLarge)
        Text("اختر رقمًا لفتح مصدره في المتصفح.")
        listOf(
            "المساحة الإدارية · 16,943 كم²" to "https://www.yemeninvestment.org/why_abyan.php",
            "تقدير السكان لعام 2026 · 654,100 نسمة" to "https://www.ipcinfo.org/fileadmin/user_upload/ipcinfo/docs/IPC_Yemen_GoY_Acute_Food_Insecurity_Mar_Dec2026_Snapshot.pdf#page=2",
            "الأراضي الصالحة للزراعة عام 2022 · 60,756 هكتارًا" to agriculture,
            "المساحة المحصولية عام 2022 · 37,782 هكتارًا" to agriculture
        ).forEach { (label,url) -> GlassButton(label){failed=runCatching{browser.openUri(url)}.isFailure} }
        if(failed) Text("تعذّر فتح المصدر الخارجي.")
        Text("الخدمات الرقمية المخطط لها",style=MaterialTheme.typography.titleLarge)
        Text("تشمل الخطة تراخيص البناء ومزاولة المهنة، وخدمات المنشآت والسجل التجاري، والشهادات والإفادات وحجز المواعيد. يبدأ التقديم لكل خدمة بعد اعتماد إجراءاتها.")
        GlassButton("عرض دليل الخدمات"){open("/services")}
    }
}

@Composable internal fun PortalDirectory(page:String, open:(String)->Unit) {
    val services = page == "/services"
    val title = when(page) {
        "/services" -> "دليل الخدمات الإلكترونية"
        "/offices" -> "دليل الجهات"
        "/directorates" -> "دليل المديريات"
        "/privacy" -> "الخصوصية والمساعدة"
        "/about" -> "عن محافظة أبين"
        else -> "تواصل معنا"
    }
    val directory = page !in setOf("/privacy","/contact","/about")
    var query by rememberSaveable { mutableStateOf("") }
    var active by rememberSaveable { mutableStateOf(false) }
    var category by rememberSaveable { mutableStateOf("") }
    var office by rememberSaveable { mutableStateOf("") }
    var districtId by rememberSaveable { mutableStateOf("") }
    var history by rememberSaveable { mutableStateOf(emptyList<String>()) }
    val selected = history.lastOrNull()?.substringAfter(':').orEmpty()
    val serviceDetail = history.lastOrNull()?.startsWith("service:") == true
    fun show(id:String,isService:Boolean=false){
        if(id.isBlank()) return
        val key = (if(isService)"service:" else "office:") + id
        val index = history.indexOf(key)
        history = if(index<0) history+key else history.take(index+1)
    }
    fun back(){ history=history.dropLast(1) }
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
    fun normalize(s:String) = java.text.Normalizer.normalize(s.trim(),java.text.Normalizer.Form.NFKC)
        .replace(Regex("[أإآ]"),"ا").replace(Regex("[ً-ٟـ]"),"")
    fun isDistrict(row:JSONObject) = row.optString("category")=="directorate" &&
        row.optString("kind")!="branch" && (row.isNull("parentOfficeId") || row.optString("parentOfficeId").isBlank())
    val districts = offices.filter(::isDistrict)
    val search = normalize(query)
    val rows = (if(services) catalog else offices).filter { row ->
        val district = isDistrict(row)
        val group = if(!services && row.optString("kind")=="branch") "branch" else row.optString("category")
        val text = if(services) row.optString("title")+" "+row.optString("description") else row.optString("nameAr")
        (services || district==(page=="/directorates")) && (!active || row.optBoolean("active")) &&
            (office.isEmpty() || row.optString("officeId")==office) &&
            (category.isEmpty() || group==category) &&
            (districtId.isEmpty() || row.optString("districtId")==districtId) &&
            normalize(text).contains(search,ignoreCase=true)
    }
    BackHandler(history.isNotEmpty()) { back() }
    val detail = (if(serviceDetail) catalog else offices).find { selected.isNotBlank() && it.optString("id")==selected }
    key(detail?.optString("id"),serviceDetail) {
        LazyColumn(Modifier.fillMaxSize(), contentPadding=PaddingValues(16.dp), verticalArrangement=Arrangement.spacedBy(12.dp)) {
            item { GlassButton(if(history.isEmpty())"الرئيسية" else if(history.size==1)"العودة إلى الدليل" else "رجوع") {
                if(history.isEmpty()) open("home") else back()
            } }
            item { Text(when {
                detail==null || history.size==1 -> title
                serviceDetail -> "تفاصيل الخدمة"
                isDistrict(detail) -> "بيانات المديرية"
                else -> "بيانات الجهة"
            },style=MaterialTheme.typography.headlineSmall) }
            when {
                page=="/about" -> item { AboutAbyan(open) }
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
                    Text(if(serviceDetail) detail.optString("title") else detail.optString("nameAr"),style=MaterialTheme.typography.titleLarge)
                    if(!serviceDetail){
                        if(!detail.isNull("code")) Text("رمز الجهة · "+detail.optString("code"))
                        for((field,label) in listOf("parentOfficeId" to "المكتب الرئيسي","districtId" to "المديرية")){
                            val id=detail.optString(field)
                            if(id!=selected && name(id).isNotBlank()) GlassButton("$label · "+name(id)){show(id)}
                        }
                    }
                    val data = if(serviceDetail) detail else profiles.find { it.optString("id")==selected }
                    if(data==null) Text("لم تُنشر بيانات التواصل بعد.")
                    else {
                        val fields = if(serviceDetail) listOf("description" to "عن الخدمة","audience" to "المستفيدون","fees" to "الرسوم","duration" to "مدة المعالجة","coverage" to "النطاق الجغرافي")
                            else listOf("description" to "عن الجهة","address" to "العنوان","phone" to "الهاتف","email" to "البريد الإلكتروني","workingHours" to "ساعات العمل")
                        for((field,label) in fields) if(!data.isNull(field) && data.optString(field).isNotBlank()) {
                            Text(label,color=Accent)
                            Text(data.optString(field))
                        }
                    }
                    if(serviceDetail) {
                        val officeId = detail.optString("officeId")
                        if(name(officeId).isBlank()) Text("قيد اعتماد الجهة المختصة")
                        else GlassButton("الجهة المسؤولة · "+name(officeId)){show(officeId)}
                        for((field,label) in listOf("requirements" to "المتطلبات","steps" to "خطوات الخدمة")) {
                            Text(label,color=Accent)
                            val list=detail.optJSONArray(field)
                            if(list==null || list.length()==0) Text("قيد الاعتماد")
                            else for(i in 0 until list.length()) Text("• "+list.optString(i))
                        }
                        if(detail.optBoolean("active")) GlassButton("بدء الطلب",primary=true){open("/services/complaints/apply")}
                        else Text("التقديم غير متاح حالياً")
                    } else {
                        val linked = catalog.filter { it.optString("officeId")==selected }
                        Text("الخدمات المرتبطة",color=Accent)
                        if(linked.isEmpty()) Text("لا توجد خدمات منشورة لهذه الجهة حالياً.")
                        linked.forEach { service ->
                            GlassButton(service.optString("title")){show(service.optString("id"),true)}
                        }
                        val branches = offices.filter { it.optString("parentOfficeId")==selected }
                        if(branches.isNotEmpty()) Text("فروع المكتب",color=Accent)
                        branches.forEach { branch ->
                            GlassButton(branch.optString("nameAr")){show(branch.optString("id"))}
                        }
                    }
                } }
                else -> {
                    item { GlassPanel {
                        TextField(query,{query=it},Modifier.fillMaxWidth(),label={Text("بحث")},singleLine=true)
                        if(services) {
                            GlassButton(if(active)"عرض جميع الخدمات" else "المتاحة فقط"){active=!active}
                            StaffChoice("الفئة",category,listOf("" to "كل الفئات")+catalog.map{it.optString("category")}.distinct().map{it to it}){category=it}
                            StaffChoice("الجهة",office,listOf("" to "كل الجهات")+offices.filter{row->catalog.any{it.optString("officeId")==row.optString("id")}}.map{it.optString("id") to it.optString("nameAr")}){office=it}
                        } else if(page=="/offices"){
                            StaffChoice("نوع الجهة",category,listOf("" to "كل أنواع الجهات","governor" to "ديوان المحافظة","executive" to "المكاتب والإدارات","branch" to "فروع المكاتب")){category=it}
                            StaffChoice("المديرية",districtId,listOf("" to "جميع المديريات")+districts.map{it.optString("id") to it.optString("nameAr")}){districtId=it}
                        }
                        if(active || office.isNotEmpty() || query.isNotEmpty() || districtId.isNotEmpty() || category.isNotEmpty())
                            GlassButton("مسح البحث والتصفية"){query="";districtId="";category="";office="";active=false}
                        Text("عدد النتائج · "+rows.size,color=Accent)
                    } }
                    if(rows.isEmpty()) item { Text("لا توجد نتائج مطابقة.") }
                    items(rows) { row -> GlassPanel(click={show(row.optString("id"),services)}) {
                        Text(row.optString(if(services)"title" else "nameAr"),style=MaterialTheme.typography.titleMedium)
                        if(services) {
                            Text(row.optString("description"))
                            Text(if(row.optBoolean("active")) "متاحة للتجربة" else "قريباً",color=Accent)
                        } else name(row.optString("parentOfficeId")).takeIf{it.isNotBlank()}?.let{Text("المكتب الرئيسي · $it")}
                        Text("عرض التفاصيل",color=Accent)
                    } }
                }
            }
        }
    }
}
