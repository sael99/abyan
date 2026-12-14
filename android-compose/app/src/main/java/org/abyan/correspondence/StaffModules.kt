package org.abyan.correspondence

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.json.JSONObject
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import java.time.Instant

private val requestKinds = mapOf("complaint" to "شكوى", "suggestion" to "مقترح", "report" to "بلاغ خدمي")
private val requestStatuses = mapOf(
    "received" to "تم الاستلام", "processing" to "قيد المعالجة",
    "awaiting_citizen" to "بانتظار استكمال البيانات", "answered" to "تم الرد — بانتظار تأكيد الحل", "closed" to "مغلق"
)
private val workActions = mapOf(
    "submit" to "إحالة المسودة للاعتماد", "approve" to "مراجعة واعتماد المراسلة",
    "send" to "إرسال المراسلة المعتمدة", "consultation" to "إعداد طلب إفادة",
    "opinion" to "إعداد الإفادة", "final_reply" to "إعداد الرد النهائي",
    "clarification" to "استكمال البيانات المطلوبة", "acknowledge" to "تأكيد استلام الرد النهائي"
)
private fun JSONObject.presentText(key:String) = if (isNull(key)) "" else optString(key)
private fun JSONObject.deadlineInstant() = runCatching { Instant.parse(optString("deadline")) }.getOrNull()

internal fun StaffSections(user:JSONObject)=buildMap<String,String>{
    if(user.optString("role")!="reader"){
        if(user.optString("officeId")!="governor_finance")put("new","تحرير مراسلة جديدة")
        put("work","مطلوب مني")
    }
    if(user.optString("role")!="reader" || user.optBoolean("canManageAccounts")) put("citizen","طلبات المواطنين")
    if (user.optBoolean("canDelegatePublishing") || user.optBoolean("canPublishBulletins")) put("bulletins","الأخبار والإعلانات")
    if(user.optBoolean("canManageAccounts") || user.optString("role") in setOf("manager","clerk")) put("citizenGovernance","سياسة طلبات المواطنين والرقابة")
    put("notifications","التنبيهات")
    if(user.optString("role")=="manager" && !user.optBoolean("canDelegatePublishing")){
        put("delegation","تفويض الاعتماد")
        if(user.optString("officeId")=="governor_office") put("retention","مدد الاحتفاظ")
    }
    put("cases","أرشيف المعاملات الإلكترونية")
    put("analytics","المؤشرات والتقارير")
    if(user.optString("role")=="manager"||user.optBoolean("canManageAccounts")) put("audit","سجل التدقيق")
    if(user.optBoolean("canManageAccounts")){
        put("homepage","تحرير الصفحة الرئيسية");put("directory","دليل الخدمات والجهات")
        put("accounts","إدارة الحسابات")
        put("offices","إدارة المكاتب والفروع")
        put("settings","الإعدادات التقنية")
    }
}

@Composable internal fun StaffModule(section:String,token:String,user:JSONObject,open:(String)->Unit,expired:()->Unit){
    var data by remember(section,token){mutableStateOf<JSONObject?>(null)}
    var loading by remember(section,token){mutableStateOf(false)}
    var offices by remember(section){mutableStateOf(emptyList<JSONObject>())}
    var version by remember(section){mutableIntStateOf(0)}
    var error by remember(section){mutableStateOf("")}
    var notice by remember(section){mutableStateOf("")}
    var busy by remember(section){mutableStateOf(false)}
    var citizenRef by remember(section){mutableStateOf("")}
    var kind by remember(section){mutableStateOf("")}
    var status by remember(section){mutableStateOf("")}
    var after by remember(section){mutableStateOf("")}
    var overdueOnly by remember(section){mutableStateOf(false)}
    var showService by remember(section){mutableStateOf(false)}
    val scope=rememberCoroutineScope()
    var archiveQuery by remember(section){mutableStateOf("")}
    var appliedQuery by remember(section){mutableStateOf("")}
    val path=when(section){
        "delegation"->"/api/approval-delegation"
        "retention"->"/api/archive-retention"
        "notifications"->"/api/notifications"
        "work"->"/api/work-items"
        "citizen"->"/api/citizen/requests" + listOf("kind" to kind,"status" to status,"after" to after)
            .filter { it.second.isNotEmpty() }.joinToString("&") { it.first+"="+part(it.second) }
            .let { if(it.isBlank()) "" else "?"+it }
        "cases"->"/api/case-archive?search="+part(appliedQuery)
        "analytics"->"/api/analytics"
        "audit"->"/api/audit-events"
        "offices"->"/api/admin/office-directory"
        "accounts"->"/api/admin/accounts"
        "homepage"->"/api/admin/content/homepage"
        "directory"->"/api/admin/content"
        "bulletins"->"/api/admin/bulletins"
        "settings"->"/api/admin/settings"
        else->"/api/offices"
    }
    fun failed(e:Exception){if(e is CancellationException)throw e;if(e is StaffError&&e.status==401)expired() else error=staffMessage(e)}
    LaunchedEffect(section,version,path,token){
        error=""
        loading=true
        if(section=="citizen") data=null
        try{
            val response=staffRequest(path,token)
            offices=when(section){
                "new","offices"->response.optJSONArray("offices").records()
                "accounts","directory","cases","analytics"->staffRequest("/api/offices",token).optJSONArray("offices").records()
                else->emptyList()
            }
            data=response
        }catch(e:Exception){
            if(e is StaffError && e.status in listOf(401,403)) data=null
            failed(e)
        }finally{loading=false}
    }
    fun save(url:String,method:String,body:JSONObject){
        if(busy)return
        busy=true;error=""
        scope.launch{try{
            val result = if (url.startsWith("/api/admin/accounts/") && url.endsWith("/publishing")) {
                setBulletinPublishing(token, body.getString("uid"), body.getBoolean("enabled"))
                JSONObject()
            } else staffRequest(url,token,method,body)
            if(section=="new")open(result.getJSONObject("letter").getString("id")) else {notice="تم الحفظ";version++}
        }catch(e:Exception){failed(e)}finally{busy=false}}
    }
    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(8.dp)){
        Text(StaffSections(user)[section].orEmpty(),style=MaterialTheme.typography.headlineSmall)
        if(error.isNotBlank()){
            Text(error)
            if(data!=null && section in setOf("work","analytics","audit","cases")) Text("تُعرض آخر بيانات متاحة. لم ينجح التحديث.")
            TextButton(enabled=!loading,onClick={version++}){Text("إعادة المحاولة")}
        }
        if(notice.isNotEmpty())Text(notice)
        if(data==null && error.isBlank()) CircularProgressIndicator()
        if(section=="citizen" && citizenRef.isEmpty()){
            StaffChoice("النوع",kind,listOf("" to "كل الأنواع")+requestKinds.toList()){kind=it;after=""}
            StaffChoice("الحالة",status,listOf("" to "كل الحالات")+requestStatuses.toList()){status=it;after=""}
            if(after.isNotEmpty()) TextButton(onClick={after=""}){Text("الصفحة الأولى")}
        }
        if(section in setOf("analytics","audit","work") && error.isBlank()){
            TextButton(enabled=!loading,onClick={version++}){Text(if(section=="audit") "تحديث السجل" else "تحديث")}
            if(loading && data!=null) LinearProgressIndicator(Modifier.fillMaxWidth())
        }
        if(section=="work"){
            LaunchedEffect(version,loading){if(!loading){kotlinx.coroutines.delay(30_000);version++}}
            if("delegation" in StaffSections(user)) InlineStaffPolicy("delegation",token,expired){version++}
            TextButton(onClick={showService=!showService}){Text("بطاقة خدمة طلب الإفادة المالية")}
            if(showService) Text("مالك الخدمة مكتب المحافظ. مدة كل مرحلة ثلاثة أيام ويُرفع التأخير إلى مدير المكتب المسؤول.\nمكتب الصحة · إعداد الطلب وإرساله · مدير الصحة\nمكتب المحافظ · طلب الإفادة · مدير مكتب المحافظ\nالمالية الداخلية لمكتب المحافظ · إعداد الإفادة · مدير المالية الداخلية\nمكتب المحافظ · إرسال الرد وإغلاق المعاملة · مدير مكتب المحافظ")
        }
        if(section=="cases"){
            if("retention" in StaffSections(user)) InlineStaffPolicy("retention",token,expired){version++}
            OutlinedTextField(archiveQuery,{archiveQuery=it.take(200)},label={Text("بحث في أرشيف المعاملات")})
            if (archiveQuery.any { it.isDigit() }) Text("قد تخطئ القراءة الآلية في أرقام المرفقات المصوّرة، خصوصًا الأرقام المكتوبة مثل ١٢٣٤. جرّب البحث بالموضوع وتحقّق من الرقم في الأصل.")
            LaunchedEffect(archiveQuery){
                kotlinx.coroutines.delay(250)
                appliedQuery=archiveQuery.trim()
            }
            TextButton(onClick={if(appliedQuery==archiveQuery.trim()) version++ else appliedQuery=archiveQuery.trim()}){Text("بحث")}
            if(loading && data!=null) LinearProgressIndicator(Modifier.fillMaxWidth())
        }
        val result=data
        LaunchedEffect(section,result,loading,error){
            if(section=="cases" && !loading && error.isBlank() && result?.optBoolean("ocrPending")==true){kotlinx.coroutines.delay(5000);version++}
        }
        if(section=="cases" && result?.optBoolean("ocrPending")==true)Text("جارٍ فهرسة النص من بعض المرفقات")
        if(section=="cases" && (result?.optInt("ocrFailed") ?: 0)>0)Text("تعذرت قراءة النص آليًا من ${result?.optInt("ocrFailed")} مرفق")
        if(result!=null) when(section){
            "delegation","retention" -> key(section,version){PolicyForm(section,result,busy){save(path,"PUT",it)}}
            "notifications" -> if(citizenRef.isNotBlank()) StaffCitizen(token,user,citizenRef,{citizenRef="";version++},expired) else {
                TextButton(onClick={version++}){Text("تحديث التنبيهات")}
                val notifications=result.optJSONArray("notifications").records()
                if(notifications.isEmpty())Text("لا توجد تنبيهات")
                notifications.forEach { n ->
                    OutlinedButton(enabled=!busy,onClick={
                        busy=true
                        scope.launch { try {
                            if(!n.optBoolean("isRead")) staffRequest("/api/notifications/"+part(n.getString("id"))+"/read",token,"POST")
                            val citizen=n.optString("citizenReference").takeUnless { it=="null" }.orEmpty()
                            if(citizen.isNotBlank()) citizenRef=citizen else if(n.optString("letterId").isNotBlank()) open(n.getString("letterId")) else version++
                        } catch(e:Exception){failed(e)} finally {busy=false} }
                    }){Column {Text(n.optString("title"));Text(n.optString("message"));Text(if(n.optBoolean("isRead")) "مقروء" else "غير مقروء")}}
                }
            }
            "homepage","directory","bulletins" -> key(section,version){StaffContent(token,section,result,offices,busy){url,method,body->save(url,method,body)}}
            "analytics" -> StaffAnalytics(result,offices,user)
            "work","cases","citizen","audit"->if(section=="citizen" && citizenRef.isNotEmpty()){
                StaffCitizen(token,user,citizenRef,{citizenRef="";version++},expired)
            }else{
                val field=mapOf("work" to "items","cases" to "cases","citizen" to "items","audit" to "events").getValue(section)
                val allRows=result.optJSONArray(field).records()
                val now=Instant.now()
                val rows=when(section){
                    "cases" -> archiveFilters(allRows,offices)
                    "work" -> {
                        val late=allRows.filter { it.deadlineInstant()?.isBefore(now)==true }
                        Text("${allRows.size} إجراء · ${late.size} متأخر")
                        Row(verticalAlignment=androidx.compose.ui.Alignment.CenterVertically){
                            Checkbox(checked=overdueOnly,onCheckedChange={overdueOnly=it})
                            Text("المتأخرة فقط")
                        }
                        if(overdueOnly) late else allRows
                    }
                    else -> allRows
                }
                if(section=="audit" && rows.isNotEmpty()) Text("آخر الأحداث · ${rows.size} · بتوقيت عدن")
                if(section=="cases"){
                    val measured=rows.count{it.optJSONArray("stages").records().isNotEmpty()}
                    if(measured>0) Text("عدد المعاملات المقاسة · $measured")
                }
                if(rows.isEmpty())Text(when(section){
                    "audit" -> "لا توجد أحداث مسجلة بعد"
                    "work" -> "لا توجد أعمال مطلوبة في هذا العرض."
                    "cases" -> "لا توجد معاملات مغلقة تطابق البحث."
                    else -> "لا توجد سجلات."
                })
                rows.forEach{row->GlassPanel{Column{
                    when(section){
                        "audit" -> key(row.optString("id")){StaffAuditEvent(row)}
                        "work"->TextButton(onClick={open(row.getString("letterId"))}){Column{
                            Text(row.optString("title")+" · "+row.optString("referenceNumber"))
                            when(row.presentText("reviewerOffice")){
                                "governor_finance"->Text("المالية الداخلية لمكتب المحافظ")
                                "planning"->Text("مكتب التخطيط")
                                else->Unit
                            }
                            runCatching { Instant.parse(row.optString("receivedAt")) }.getOrNull()?.let{
                                Text("منذ "+java.time.Duration.between(it,now).toHours().coerceAtLeast(0)+" ساعة")
                            }
                            Text(listOfNotNull(workActions[row.optString("action")],row.presentText("assignee").ifBlank{null},if(row.optBoolean("monitorOnly"))"للمتابعة" else null).joinToString(" · "))
                            row.presentText("blockedReason").takeIf{it.isNotBlank()}?.let{Text(it)}
                            row.presentText("escalatedAt").takeIf{it.isNotBlank()}?.let{Text("صُعّد للمدير في "+adenEventTime(it))}
                            row.deadlineInstant()?.let{
                                val label=if(it.isBefore(now)) "متأخر" else if(it.isBefore(now.plusSeconds(86400))) "قريب الاستحقاق" else "الاستحقاق"
                                Text(label+" · "+adenEventTime(it.toString()),color=if(it.isBefore(now)) MaterialTheme.colorScheme.error else Accent)
                            }
                        }}
                        "cases" -> ArchiveEntry(row,offices,busy || loading || archiveQuery.trim()!=appliedQuery){id->
                            if(!busy){
                                busy=true
                                scope.launch{
                                    try{
                                        staffRequest("/api/letters/"+part(id)+"/archive-view",token,"POST",JSONObject())
                                        open(id)
                                    }catch(e:Exception){failed(e)}finally{busy=false}
                                }
                            }
                        }
                        else->TextButton(onClick={citizenRef=row.getString("reference")}){Column{
                            val state=row.optString("status")
                            if(row.presentText("escalatedAt").isNotBlank() && state !in setOf("closed","answered")) Text("متأخر — مصعّد للمتابعة")
                            Text((if(row.optBoolean("sensitive")) "🔒 مقيّد · " else "")+row.optString("reference")+" · "+row.optString("subject"))
                            Text(listOfNotNull(requestKinds[row.optString("kind")],requestStatuses[state],row.presentText("createdAt").take(10).ifBlank{null}).joinToString(" · "))
                        }}
                    }
                }}}
                if(section=="citizen") result.presentText("next").takeIf{it.isNotBlank()}?.let{cursor->
                    TextButton(onClick={after=cursor}){Text("الصفحة التالية")}
                }
            }
            else->key(section,version){StaffEditor(section,user,result,offices,busy){url,method,body->save(url,method,body)}}
        }
    }
}

@Composable private fun StaffEditor(section:String,user:JSONObject,data:JSONObject,offices:List<JSONObject>,busy:Boolean,save:(String,String,JSONObject)->Unit){
    val accounts=data.optJSONArray("accounts").records()
    var selected by remember{mutableStateOf("")}
    val officeOptions=offices.map{it.optString("id") to it.optString("nameAr")}
    if(section=="offices"||section=="accounts"){
        val options = if (section == "offices") offices.map {
            it.getString("id") to (it.optString("nameAr") + if (it.optBoolean("isActive",true)) "" else " · معطلة")
        } else accounts.map { it.getString("uid") to (it.optString("displayName") + " · " + it.optString("email")) }
        StaffChoice("اختر السجل",selected,listOf("" to "إضافة سجل جديد")+options){selected=it}
    }
    if(section=="accounts" && selected==user.optString("uid")){ Text("حساب مسؤول البوابة محمي."); return }; key(selected){
        val source=when(section){
            "accounts"->accounts.find{it.optString("uid")==selected}
            "offices"->offices.find{it.optString("id")==selected}
            "settings"->data
            else->null
        }

        val values=remember{mutableStateMapOf<String,String>()}
        @Composable fun field(key:String,label:String,secret:Boolean=false){
            val value=values[key]?:source?.optString(key).orEmpty()
            OutlinedTextField(value,{values[key]=it},label={Text(label)},modifier=Modifier.fillMaxWidth(),
                visualTransformation=if(secret)androidx.compose.ui.text.input.PasswordVisualTransformation() else androidx.compose.ui.text.input.VisualTransformation.None)
        }
        @Composable fun choice(key:String,label:String,options:List<Pair<String,String>>,fallback:String=""){
            StaffChoice(label,values[key]?:source?.optString(key,fallback)?:fallback,options){values[key]=it}
        }
        fun value(key:String,default:String="")=values[key]?:source?.optString(key,default)?:default
        val body=JSONObject()
        var validDraft = false
        var validAdmin = true
        val path=when(section){
            "new"->{
                field("title","الموضوع");field("body","نص المراسلة")
                val excluded = setOf(user.optString("officeId"), "governor_finance", "sensitive_complaints")
                val destinations = offices.filter { it.optBoolean("isActive", true) && it.optString("id") !in excluded }
                    .map { it.getString("id") to it.optString("nameAr") }
                val paper = value("paper") == "true"
                val template = value("caseTemplate")
                if (user.optString("officeId") != "governor_office") {
                    StaffChoice("نوع المعاملة", template, listOf("" to "مراسلة عامة", "financial_opinion" to "طلب إفادة مالية", "plan_approval" to "طلب اعتماد خطة", "implementation_followup" to "متابعة تنفيذ توجيه")) {
                        values["caseTemplate"] = it
                        if (it.isNotEmpty()) values["circular"] = "false"
                    }
                }
                if (template.isNotEmpty()) body.put("caseTemplate", template)
                val circular = value("circular") == "true" && !paper && template.isEmpty()
                Row(verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
                    Checkbox(checked = paper, onCheckedChange = {
                        values["paper"] = it.toString()
                        if (it) values["circular"] = "false"
                    })
                    Text("تسجيل وارد ورقي")
                }
                if (paper) {
                    field("sender", "الجهة الورقية المرسلة")
                    field("reference", "الرقم الورقي")
                    field("receivedOn", "تاريخ الاستلام (YYYY-MM-DD)")
                    Text("أرفق النسخة الممسوحة بعد إنشاء المسودة وقبل إحالتها للاعتماد.")
                }
                Row(verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
                    Checkbox(checked = circular, enabled = !paper && template.isEmpty(), onCheckedChange = { values["circular"] = it.toString() })
                    Text("تعميم عام")
                }
                val destination = if (template.isNotEmpty()) "governor_office" else value("destinationOfficeId", destinations.firstOrNull()?.first.orEmpty())
                if (circular) Text("سيتم تعميمه لكافة الجهات عند الإرسال")
                else if (template.isNotEmpty()) Text("المكتب المستلم · مكتب المحافظ")
                else StaffChoice("المكتب المستلم", destination, destinations) { values["destinationOfficeId"] = it }
                choice("priority","الأولوية",listOf("normal" to "عادية","urgent" to "عاجلة","top_urgent" to "عاجلة جدًا"),"normal")
                choice("confidentiality","درجة السرية والتصنيف",listOf("normal" to "عادي (تداول إداري عام)", "confidential" to "سري (مقصور على القيادة)", "top_secret" to "سري للغاية ومكتوم"),"normal")
                field("dueDate","تاريخ استحقاق الرد (YYYY-MM-DD)")
                val date=value("dueDate").trim()
                if(date.isNotEmpty()){
                    if(runCatching { java.time.LocalDate.parse(date) }.isFailure) Text("أدخل تاريخًا صالحًا بصيغة YYYY-MM-DD")
                    else body.put("dueDate",date)
                }
                body.put("title",value("title").trim()).put("body",value("body")).put("destinationOfficeId",destination).put("priority",value("priority","normal")).put("confidentiality",value("confidentiality","normal")).put("isCircular",circular)
                val sender = value("sender").trim()
                val reference = value("reference").trim()
                val received = value("receivedOn").trim()
                val validPaper = sender.length in 1..180 && reference.length in 1..80 &&
                    received.matches(Regex("[0-9]{4}-[0-9]{2}-[0-9]{2}")) && runCatching { java.time.LocalDate.parse(received) }.isSuccess
                if (paper) {
                    body.put("paperIntake", JSONObject().put("sender",sender).put("reference",reference).put("receivedOn",received))
                    if (!validPaper) Text("أدخل الجهة المرسلة (حتى 180 حرفًا) والرقم الورقي (حتى 80 حرفًا) وتاريخ استلام صحيحًا.")
                }
                validDraft = value("title").trim().length in 1..180 && value("body").trim().length in 1..12000 &&
                    destinations.any { it.first == destination } && (!paper || validPaper) && (date.isBlank() || body.has("dueDate"))
                "/api/letters"
            }
            "settings"->{
                field("supportContact","وسيلة التواصل مع الدعم");field("loginNotice","إشعار صفحة الدخول")
                body.put("supportContact",value("supportContact")).put("loginNotice",value("loginNotice"))
                "/api/admin/settings"
            }
            "offices"->{
                val active = value("isActive", "true").toBoolean()
                Row(verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
                    Checkbox(active, { values["isActive"] = it.toString() }, enabled = !busy)
                    Text("جهة نشطة")
                }
                field("nameAr","اسم المكتب أو الفرع")
                field("code","الرمز (حروف لاتينية وأرقام وشرطة)")
                body.put("isActive", active)
                validAdmin = value("nameAr").trim().length in 1..150 && value("code").matches(Regex("[A-Za-z0-9-]{2,24}"))
                choice("kind","النوع",listOf("office" to "مكتب","branch" to "فرع"),"office")
                body.put("nameAr",value("nameAr")).put("code",value("code")).put("kind",value("kind","office"))
                if(selected.isNotEmpty())body.put("id",selected)
                if(value("kind")=="branch"){
                    choice("parentOfficeId","المكتب الرئيسي",officeOptions.filter{(id,_)->offices.any{it.optString("id")==id && it.optString("category")!="directorate" && it.optString("kind")!="branch"}})
                    choice("districtId","المديرية",officeOptions.filter{(id,_)->offices.any{it.optString("id")==id && it.optString("category")=="directorate"}})
                    validAdmin = validAdmin && value("parentOfficeId").isNotBlank() && value("districtId").isNotBlank()
                    body.put("parentOfficeId",value("parentOfficeId")).put("districtId",value("districtId"))
                }
                "/api/admin/offices"
            }
            else->{
                if(selected.isEmpty()){
                    field("displayName","الاسم");field("email","البريد الإلكتروني");field("password","كلمة المرور الأولية",true)
                    for(k in listOf("displayName","email","password"))body.put(k,value(k))
                }else body.put("uid",selected)
                validAdmin = value("officeId").isNotBlank() && (selected.isNotEmpty() ||
                    (value("displayName").trim().length in 1..120 && android.util.Patterns.EMAIL_ADDRESS.matcher(value("email")).matches() &&
                        value("password").length in 12..128))
                if (selected.isEmpty()) Text("كلمة المرور الأولية من 12 إلى 128 حرفًا.")
                choice("officeId","المكتب",officeOptions)
                choice("role","الدور",listOf("clerk" to "موظف مراسلات","manager" to "مدير","reader" to "مطّلع"),"clerk")
                choice("isActive","الحالة",listOf("true" to "نشط","false" to "معطّل"),"false")
                body.put("officeId",value("officeId")).put("role",value("role","clerk")).put("isActive",value("isActive")=="true")
                "/api/admin/accounts"
            }
        }
        if(section!="new"){field("reason","سبب التغيير");body.put("reason",value("reason"))}
        Button(enabled=!busy && (if(section=="new") validDraft else validAdmin && value("reason").trim().length in 1..1000),onClick={save(path,if(section=="new")"POST" else "PUT",body)}){Text(if(section=="new")"حفظ مسودة" else "حفظ")}
        if (section == "accounts" && source != null) {
            AccountActions(user, source, busy, save)
        }
    }
}







