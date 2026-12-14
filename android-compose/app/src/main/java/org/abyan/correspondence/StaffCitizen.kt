package org.abyan.correspondence

import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.platform.LocalContext
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import android.content.Intent
import android.net.Uri
import java.time.LocalDateTime
import java.time.Instant
import java.time.format.DateTimeFormatter
import java.time.ZoneId
import java.util.Locale
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONObject

@Composable internal fun StaffCitizen(token:String,user:JSONObject,reference:String,back:()->Unit,expired:()->Unit){
    key(token,reference) { CitizenDetail(token,user,reference,back,expired) }
}

private val eventNames = mapOf(
    "proposal" to "تحديث قرار المقترح", "task_update" to "تحديث مهمة التنفيذ",
    "start" to "بدء المعالجة", "refer" to "إحالة إلى مكتب", "advise" to "رفع الإفادة",
    "return" to "طلب استكمال الإفادة", "request_citizen" to "طلب بيانات من المواطن",
    "citizen_supplement" to "استكمال من المواطن", "close" to "نشر الرد للمواطن",
    "assign" to "تعيين المسؤول والبديل", "note" to "ملاحظة داخلية",
    "confirm" to "تأكيد الحل", "reopen" to "إعادة فتح الطلب", "auto_close" to "إغلاق دون تأكيد المواطن",
    "file_added" to "إضافة مرفق", "warning" to "تنبيه قرب انتهاء المهلة", "escalate" to "تصعيد التأخير"
)
private val fieldLabels = mapOf(
    "proposal" to "القرار وأسبابه والنتيجة التي ستظهر للمواطن",
    "task_update" to "الإجراء المنفذ ودليل النتيجة (داخلي)", "assign" to "سبب التعيين أو تغيير المسؤول",
    "note" to "الملاحظة الداخلية أو سبب التأخير", "refer" to "سبب الإحالة",
    "request_citizen" to "البيانات المطلوبة من المواطن", "advise" to "الإفادة",
    "return" to "ملاحظة الاستكمال", "close" to "الرد النهائي الذي سيظهر للمواطن"
)
private fun JSONObject.detailValue(key:String) = if(isNull(key)) "" else optString(key)
private fun detailTime(value:String):String = runCatching {
    Instant.parse(value).atZone(ZoneId.systemDefault()).format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm"))
}.getOrDefault(value)

@Composable private fun SharedLocation(location:JSONObject) {
    val context=LocalContext.current
    val lat=location.optDouble("latitude")
    val lon=location.optDouble("longitude")
    if(lat !in -90.0..90.0 || lon !in -180.0..180.0)return
    val point=String.format(Locale.US,"%.6f, %.6f",lat,lon)
    var confirm by remember { mutableStateOf(false) }
    var failed by remember { mutableStateOf(false) }
    Text("الموقع الذي شاركه مقدم الطلب · \u2066$point\u2069")
    location.optDouble("accuracy").takeIf { it.isFinite() && it>=0 }?.let {
        Text("الدقة التقريبية ${kotlin.math.ceil(it).toLong()} متر. لا يثبت الموقع عنوان الإقامة أو مكان الواقعة.")
    }
    TextButton(onClick={confirm=true}) { Text("فتح الموقع في الخرائط (خدمة خارجية)") }
    if(failed) Text("تعذّر فتح الخرائط على هذا الجهاز.")
    if(confirm) AlertDialog(onDismissRequest={confirm=false},
        text={Text("سيُرسل موقع مقدم الطلب إلى خرائط Google. هل تريد المتابعة؟")},
        confirmButton={TextButton(onClick={
            confirm=false
            failed=runCatching {
                context.startActivity(Intent(Intent.ACTION_VIEW,Uri.parse("https://www.google.com/maps?q="+Uri.encode(point))))
            }.isFailure
        }){Text("فتح الخرائط")}}, dismissButton={TextButton(onClick={confirm=false}){Text("إلغاء")}})
}

@Composable private fun CitizenDetail(token:String,user:JSONObject,reference:String,back:()->Unit,expired:()->Unit){
    val path="/api/citizen/requests/"+part(reference)
    var content by remember(reference){mutableStateOf<JSONObject?>(null)}
    var officeRows by remember{mutableStateOf(emptyList<JSONObject>())}
    val names=remember(officeRows){officeRows.associate{it.optString("id") to it.optString("nameAr")}}
    fun officeName(id:String)=names[id]?:id
    val offices=remember(officeRows){officeRows.filter{it.optBoolean("isActive",true)&&it.optString("id") !in setOf("","sensitive_complaints")}.map{it.getString("id") to it.optString("nameAr")}}
    var action by remember{mutableStateOf("")}
    var message by remember{mutableStateOf("")}
    var office by remember{mutableStateOf("")}
    var error by remember{mutableStateOf("")}
    var refresh by remember{mutableIntStateOf(0)}
    var busy by remember{mutableStateOf(false)}
    val scope=rememberCoroutineScope()
    fun fail(e:Exception){if(e is CancellationException)throw e;if(e is StaffError&&e.status==401)expired() else error=e.message?:"تعذّر تنفيذ الإجراء"}
    LaunchedEffect(reference,refresh){try{
        content=null
        error=""
        content=staffRequest(path,token)
        officeRows=staffRequest("/api/offices",token).optJSONArray("offices").records()
    }catch(e:Exception){fail(e)}}
    TextButton(onClick=back,enabled=!busy){Text("العودة إلى الطلبات")}
    TextButton(enabled=!busy,onClick={action="";message="";office="";content=null;refresh++}){Text("تحديث الطلب")}
    if(error.isNotBlank())Text(error,color=MaterialTheme.colorScheme.error)
    if(content==null&&error.isBlank()) CircularProgressIndicator()
    var fileMessage by remember(token,reference){mutableStateOf("")}
    val request=content?.optJSONObject("request")?:return
    val statuses=mapOf("received" to "تم الاستلام","processing" to "قيد المعالجة","awaiting_citizen" to "بانتظار استكمال البيانات","answered" to "تم الرد بانتظار تأكيد الحل","closed" to "مغلق")
    Text(reference)
    Text(listOfNotNull(staffCitizenKinds[request.optString("kind")],statuses[request.optString("status")],detailTime(request.detailValue("createdAt"))).joinToString(" · "))
    Text(request.optString("subject"),style=MaterialTheme.typography.titleLarge)
    Text(request.optString("details"))
    Text("الفئة · "+(staffCitizenCategories[request.detailValue("category")]?:"عام"))
    request.detailValue("assignedOfficeId").takeIf{it.isNotBlank()}?.let{Text("الجهة المختصة · "+officeName(it))}
    request.optJSONObject("location")?.let{SharedLocation(it)}
    request.detailValue("reply").takeIf{it.isNotBlank()}?.let{Text("الرد المنشور",style=MaterialTheme.typography.titleMedium);Text(it)}
    var history by remember { mutableStateOf(false) }
    val events=content?.optJSONArray("events").records()
    if(events.isNotEmpty()){
        TextButton(onClick={history=!history}){Text(if(history)"إخفاء سجل المعالجة" else "سجل المعالجة الداخلي · ${events.size}")}
        if(history)events.forEach{e->GlassPanel{
            Text(eventNames[e.optString("action")]?:"تحديث")
            Text(e.detailValue("actorName").ifBlank{e.detailValue("actorId")}+" · "+officeName(e.detailValue("officeId"))+" · "+detailTime(e.detailValue("at")))
            e.detailValue("targetOfficeId").takeIf{it.isNotBlank()}?.let{Text("المكتب المحال إليه · "+officeName(it))}
            e.detailValue("text").takeIf{it.isNotBlank()}?.let{Text(it)}
        }}
    }
    val manager=user.optString("role")=="manager"
    val governor=user.optString("officeId")=="governor_office"
    val stage=request.optString("stage")
    val status=request.optString("status")
    val sensitive=request.optBoolean("sensitive")
    val responsible=sensitive || (if(request.isNull("assignedOfficeId"))"governor_office" else request.optString("assignedOfficeId"))==user.optString("officeId")
    val task=request.optJSONObject("proposalTask")
    val assigned=user.optString("uid") in listOf(request.optString("assigneeUid"),request.optString("backupUid"))
    val suggestion=request.optString("kind")=="suggestion"
    val proposalLabels=mapOf("evaluation" to "قيد التقييم","study" to "يحتاج دراسة","pilot" to "معتمد للتجربة","implementing" to "جارٍ التنفيذ","implemented" to "منفذ","rejected" to "غير معتمد")
    val current=request.optString("proposalState","evaluation")
    val transitions=when(current){
        "evaluation"->listOf("study","pilot","rejected")
        "study"->listOf("pilot","rejected")
        "pilot"->listOf("implementing","rejected")
        "implementing"->if(task?.optString("status")=="done") listOf("implemented","rejected") else listOf("rejected")
        else->emptyList()
    }
    if(suggestion){
        Text("حالة المقترح · "+proposalLabels[current].orEmpty())
        request.detailValue("proposalUpdate").takeIf{it.isNotBlank()}?.let{Text(it)}
    }
    task?.let{
        val taskStates=mapOf("open" to "مفتوحة","working" to "قيد التنفيذ","done" to "أُنجزت بانتظار اعتماد النتيجة")
        Text("مهمة التنفيذ · "+it.detailValue("id")+" · "+it.optString("officeName")+" · "+it.optString("ownerName"))
        Text(detailTime(it.detailValue("dueAt"))+" · "+taskStates[it.optString("status")].orEmpty())
        Text(it.detailValue("note"))
    }
    Text("المسؤول · "+request.detailValue("assigneeName").ifBlank{"لم يُعيّن بعد"}+" · البديل · "+request.detailValue("backupName").ifBlank{"غير معيّن"})
    for((field,label) in listOf("deadline" to "المهلة","warningAt" to "صدر تنبيه قرب انتهاء المهلة","escalatedAt" to "صُعّد التأخير","confirmationDeadline" to "مهلة تأكيد الحل")){
        request.detailValue(field).takeIf{it.isNotBlank()}?.let{Text("$label · "+detailTime(it))}
    }
    when(request.optString("closureReason")){
        "confirmed"->Text("أكد المواطن حل المشكلة.")
        "no_response"->Text("أُغلق دون تأكيد المواطن للحل.")
        "decision"->Text("أُغلق بقرار المقترح.")
    }
    for((field,label) in listOf("supplementRequest" to "الاستكمال المطلوب","supplementResponse" to "رد المواطن")){
        if(!request.isNull(field)&&request.optString(field).isNotBlank())Text("$label · "+request.optString(field))
    }
    val context=LocalContext.current
    var reason by remember{mutableStateOf("")}
    var shared by remember{mutableStateOf(false)}
    var pendingFile by remember{mutableStateOf<JSONObject?>(null)}

    var selected by remember{mutableStateOf<Pair<String,String>?>(null)}
    fun perform(block:suspend ()->Unit){
        if(busy)return
        busy=true;error=""
        scope.launch{try{block()}catch(e:Exception){fail(e)}finally{busy=false}}
    }
    val download=rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/octet-stream")){uri->
        val choice=selected
        selected=null
        if(uri!=null&&choice!=null)perform{
            fileMessage=""
            CitizenApi.staffDownload(context.contentResolver,uri,reference,token,choice.first,choice.second,reason.trim())
            fileMessage="حُفظ المرفق على الجهاز."
        }
    }
    val upload=rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()){uri->
        if(uri!=null)perform{
            fileMessage=""
            pendingFile=kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
                CitizenApi.fileMeta(context.contentResolver,uri)
            }
        }
    }
    if(sensitive && manager){
        Text("شكوى حساسة · الجهة المشكو منها "+officeName(request.detailValue("complainedOfficeId")))
        Text("الاطلاع محصور بالمراجعين المعيّنين. تُحجب بيانات التعريف افتراضيًا ويُسجّل سبب الاطلاع على الأصل.")
        OutlinedTextField(reason,{if(it.length<=500)reason=it},label={Text("سبب الاطلاع على الأصل")})
        TextButton(enabled=!busy&&reason.isNotBlank(),onClick={perform{
            content=staffRequest("$path/reveal",token,"POST",JSONObject().put("reason",reason.trim()))
        }}){Text("عرض البيانات الأصلية وتسجيل الاطلاع")}
        content?.detailValue("revealedPhone")?.takeIf{it.isNotBlank()}?.let{Text("رقم مقدم الطلب · $it")}
        TextButton(enabled=!busy,onClick={reason="";content=null;refresh++}){Text("إخفاء البيانات الأصلية")}
        val access=content?.optJSONArray("accessLog").records()
        var showAccess by remember { mutableStateOf(false) }
        if(access.isNotEmpty())TextButton(onClick={showAccess=!showAccess}){Text(if(showAccess)"إخفاء سجل الاطلاع" else "سجل الاطلاع · آخر ${access.size} عملية")}
        if(showAccess)access.forEach{entry->
            val label=when(entry.optString("action")){
                "list"->"عرض في القائمة"
                "open"->"فتح الملف"
                "download"->"تنزيل الأصل"
                "reveal"->"كشف النص الأصلي"
                "redacted_copy"->"إنشاء نسخة محجوبة"
                "redacted_download"->"تنزيل نسخة محجوبة"
                else->"اطلاع"
            }
            Text("$label · "+entry.detailValue("actorUid")+" · "+officeName(entry.detailValue("officeId"))+" · "+detailTime(entry.detailValue("at")))
        }
    }
    val files=request.optJSONArray("files").records()
    var editing by remember { mutableStateOf<JSONObject?>(null) }
    editing?.let { file ->
        CitizenRedactionEditor("$path/files/"+part(file.getString("id")),token,file.optString("name"),
            file.optString("mimeType")=="application/pdf",expired) { editing=null }
    }
    Text("المرفقات وأدلة المعالجة · ${files.size}",style=MaterialTheme.typography.titleMedium)
    if (sensitive && manager && files.isNotEmpty()) Text("قد يُبقي الحجب الآلي أسماءً أو أرقامًا ظاهرة، خصوصًا الأرقام المكتوبة مثل ١٢٣٤. راجع كل صفحة قبل مشاركة النسخة واحجب ما تبقّى يدويًا.")
    if(fileMessage.isNotBlank())Text(fileMessage)
    files.forEach{f->
        val visibility=when{
            f.optString("source")=="citizen"->"مرفق المواطن"
            f.optBoolean("public")->"دليل متاح للمواطن"
            else->"مرفق داخلي"
        }
        Text(f.optString("name")+" · "+visibility)
        if(!sensitive||manager){
            TextButton(enabled=!busy&&(!sensitive||reason.isNotBlank()),onClick={
                selected=f.getString("id") to if(sensitive)"original" else "download"
                download.launch(f.getString("name"))
            }){Text(if(sensitive)"تنزيل الأصل مع تسجيل السبب" else "تنزيل المرفق")}
            if(sensitive)TextButton(enabled=!busy,onClick={editing=f}){Text("تحرير مناطق الحجب ومعاينة النسخة")}
            if(sensitive)TextButton(enabled=!busy,onClick={
                selected=f.getString("id") to "redacted"
                download.launch(if(f.optString("mimeType")=="application/pdf")"redacted.pdf" else "redacted.jpg")
            }){Text("تنزيل النسخة المحجوبة المحفوظة")}
        }
    }
    if(status in setOf("closed","answered"))return
    if((manager||assigned||task?.optString("ownerUid")==user.optString("uid"))&&files.count{it.optString("source")=="staff"}<3){
        Text("حتى ثلاثة مرفقات للجهة من نوع PDF أو JPEG أو PNG، بحد 5 ميغابايت لكل ملف.")
        OutlinedButton(enabled=!busy,onClick={upload.launch(arrayOf("application/pdf","image/png","image/jpeg"))}){Text("اختيار مرفق للطلب")}
        pendingFile?.let{file->
            Text("المحدد · "+file.getString("name"))
            if(governor||sensitive){Checkbox(shared,{shared=it},enabled=!busy);Text("إتاحة المرفق للمواطن في المتابعة")}
            Button(enabled=!busy,onClick={perform{
                CitizenApi.staffUpload(context.contentResolver,reference,token,file,shared&&(governor||sensitive))
                pendingFile=null;shared=false;fileMessage="تم رفع المرفق.";refresh++
            }}){Text(if(shared)"رفع المرفق وإتاحته للمواطن" else "رفع مرفق داخلي")}
            TextButton(enabled=!busy,onClick={pendingFile=null;shared=false}){Text("إلغاء اختيار الملف")}
        }
    }
    val choices=buildList{
        if(manager && status!="awaiting_citizen"){
            if(request.optBoolean("sensitive") || governor){
                if(!suggestion&&stage=="received")add("start" to "بدء المعالجة")
                if(!suggestion&&!sensitive && stage in setOf("received","direct"))add("refer" to "إحالة إلى مكتب")
                if(stage in setOf("received","advised")||stage=="direct"&&(sensitive||suggestion))add("request_citizen" to "طلب استكمال من المواطن")
                if(!suggestion&&!sensitive&&stage=="advised")add("return" to "استكمال الإفادة")
                if(!suggestion && stage in setOf("received","direct","advised"))add("close" to "نشر رد للمواطن")
                if(suggestion&&transitions.isNotEmpty())add("proposal" to "تحديث قرار المقترح")
            }else if(stage in setOf("referred","returned"))add("advise" to "رفع الإفادة")
        }
        if(manager&&responsible)add("assign" to "تعيين المسؤول والبديل")
        if(responsible&&(assigned||manager))add("note" to "ملاحظة داخلية")
        if(status!="awaiting_citizen" && task!=null && current in setOf("pilot","implementing") && task.optString("officeId")==user.optString("officeId") && (manager||task.optString("ownerUid")==user.optString("uid")))add("task_update" to "تحديث مهمة التنفيذ")
    }
    if(choices.isEmpty())return
    StaffChoice("الإجراء",action,choices){if(!busy){action=it;message="";office=""}}
    if(choices.none{it.first==action})return
    var state by remember(action){mutableStateOf("")}
    var due by remember(action){mutableStateOf("")}
    var owner by remember(action,office){mutableStateOf(if(action=="assign")request.detailValue("assigneeUid") else "")}
    var backup by remember(action){mutableStateOf(if(action=="assign")request.detailValue("backupUid") else "")}
    var people by remember(action,office){mutableStateOf(emptyList<Pair<String,String>>())}
    val pilot=action=="proposal"&&state=="pilot"
    LaunchedEffect(action,office,pilot){
        val url=when{
            action=="assign"->"$path/assignees"
            pilot&&office.isNotBlank()->"/api/citizen/requests/task-owners?officeId="+part(office)
            else->return@LaunchedEffect
        }
        try{
            people=staffRequest(url,token).optJSONArray("users").records().map{it.getString("uid") to it.optString("displayName")}
            if(people.none{it.first==owner})owner=""
            if(people.none{it.first==backup}||backup==owner)backup=""
            if(people.isEmpty())error="لا توجد حسابات مؤهلة في المكتب المحدد."
        }
        catch(e:Exception){fail(e)}
    }
    if(action=="proposal"){
        if(current=="implementing"&&task?.optString("status")!="done") Text("يلزم توثيق إنجاز المهمة قبل اعتماد التنفيذ.")
        StaffChoice("القرار",state,transitions.map{it to proposalLabels.getValue(it)}){state=it}
    }
    if(action=="task_update")StaffChoice("حالة المهمة",state,listOf("working" to "قيد التنفيذ","done" to "مكتملة")){state=it}
    if(pilot){
        StaffChoice("جهة التنفيذ",office,offices){office=it}
        OutlinedTextField(due,{due=it},label={Text("موعد التنفيذ بالتوقيت المحلي")},placeholder={Text("2027-01-31 14:30")},singleLine=true)
    }
    val date=runCatching{LocalDateTime.parse(due.trim().replace(' ','T')).atZone(ZoneId.systemDefault()).toInstant()}.getOrNull()
    if(pilot&&due.isNotBlank()&&date?.isAfter(Instant.now())!=true)Text("أدخل تاريخًا ووقتًا في المستقبل بصيغة YYYY-MM-DD HH:mm")
    if(pilot||action=="assign")StaffChoice("المسؤول",owner,people){owner=it;if(backup==it)backup=""}
    if(action=="assign")StaffChoice("البديل",backup,listOf("" to "بدون بديل")+people.filter{it.first!=owner}){backup=it}
    if(action=="refer")StaffChoice("الجهة المختصة",office,offices.filter{it.first!="governor_office"}){office=it}
    if(action!="start")OutlinedTextField(message,{message=it},label={Text(fieldLabels[action]?:"نص الإجراء")})
    if(action=="close")Text("سيظهر الرد للمواطن مع خيار تأكيد الحل أو إعادة فتح الطلب، وتبدأ مهلة التأكيد بعد النشر.")
    val maxLength=when(action){"assign","refer"->1000;"note"->2000;else->5000}
    if(message.length>maxLength)Text("الحد الأقصى $maxLength حرف")
    val ready=when(action){
        "refer"->office.isNotBlank()
        "assign"->people.any{it.first==owner}&&owner!=backup&&(backup.isBlank()||people.any{it.first==backup})
        "proposal"->state in transitions&&(!pilot||(office.isNotBlank()&&people.any{it.first==owner}&&date?.isAfter(Instant.now())==true))
        "task_update"->state.isNotBlank()
        else->true
    }
    Button(enabled=!busy&&ready&&(action=="start"||message.isNotBlank()&&message.length<=maxLength),onClick={
        busy=true
        scope.launch{try{
            val body=JSONObject().put("action",action).put("revision",request.getInt("revision")).put("text",message)
            if(action=="refer")body.put("officeId",office)
            if(action=="assign")body.put("assigneeUid",owner).put("backupUid",backup)
            if(action=="proposal")body.put("proposalState",state)
            if(pilot)body.put("officeId",office).put("ownerUid",owner).put("dueAt",date.toString())
            if(action=="task_update")body.put("taskStatus",state)
            staffRequest("$path/actions",token,"POST",body)
            action="";message="";error="";refresh++
        }catch(e:Exception){fail(e)}finally{busy=false}}
    }){Text("تأكيد الإجراء")}
}
