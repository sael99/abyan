package org.abyan.correspondence

import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.platform.LocalContext
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import java.time.LocalDate
import java.time.ZoneId
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONObject

@Composable internal fun StaffCitizen(token:String,user:JSONObject,reference:String,back:()->Unit,expired:()->Unit){
    key(reference) { CitizenDetail(token,user,reference,back,expired) }
}

@Composable private fun CitizenDetail(token:String,user:JSONObject,reference:String,back:()->Unit,expired:()->Unit){
    val path="/api/citizen/requests/"+part(reference)
    var content by remember(reference){mutableStateOf<JSONObject?>(null)}
    var offices by remember{mutableStateOf(emptyList<Pair<String,String>>())}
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
        offices=staffRequest("/api/offices",token).optJSONArray("offices").records().filter{it.optString("id")!="governor_office"}.map{it.getString("id") to it.optString("nameAr")}
    }catch(e:Exception){fail(e)}}
    TextButton(onClick=back,enabled=!busy){Text("العودة إلى الطلبات")}
    if(error.isNotBlank()){Text(error);TextButton(enabled=!busy,onClick={refresh++}){Text("تحديث الطلب")}}
    if(content==null&&error.isBlank()) CircularProgressIndicator()
    val request=content?.optJSONObject("request")?:return
    Text(reference);Text(request.optString("subject"),style=MaterialTheme.typography.titleLarge);Text(request.optString("details"))
    if(!request.isNull("reply"))Text(request.optString("reply"))
    content?.optJSONArray("events").records().forEach{Text(it.optString("actorName")+" · "+it.optString("at"));if(!it.isNull("text"))Text(it.optString("text"))}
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
    if(suggestion)Text("حالة المقترح · "+proposalLabels[current].orEmpty())
    task?.let{Text("مهمة التنفيذ · "+it.optString("officeName")+" · "+it.optString("ownerName")+" · "+it.optString("dueAt").take(10));Text(it.optString("note"))}
    for((field,label) in listOf("assigneeName" to "المسؤول","backupName" to "البديل","deadline" to "المهلة","supplementRequest" to "الاستكمال المطلوب","supplementResponse" to "رد المواطن")){
        if(!request.isNull(field)&&request.optString(field).isNotBlank())Text("$label · "+request.optString(field))
    }
    val context=LocalContext.current
    var reason by remember{mutableStateOf("")}
    var shared by remember{mutableStateOf(false)}
    var selected by remember{mutableStateOf<Pair<String,String>?>(null)}
    fun perform(block:suspend ()->Unit){
        if(busy)return
        busy=true;error=""
        scope.launch{try{block()}catch(e:Exception){fail(e)}finally{busy=false}}
    }
    val download=rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/octet-stream")){uri->
        val choice=selected
        if(uri!=null&&choice!=null)perform{CitizenApi.staffDownload(context.contentResolver,uri,reference,token,choice.first,choice.second,reason.trim())}
    }
    val upload=rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()){uri->
        if(uri!=null)perform{
            val file=CitizenApi.fileMeta(context.contentResolver,uri)
            CitizenApi.staffUpload(context.contentResolver,reference,token,file,shared)
            shared=false;refresh++
        }
    }
    if(sensitive && manager){
        OutlinedTextField(reason,{if(it.length<=500)reason=it},label={Text("سبب الاطلاع على الأصل")})
        TextButton(enabled=!busy&&reason.isNotBlank(),onClick={perform{
            content=staffRequest("$path/reveal",token,"POST",JSONObject().put("reason",reason.trim()))
        }}){Text("عرض البيانات الأصلية وتسجيل الاطلاع")}
        content?.optString("revealedPhone")?.takeIf{it.isNotBlank()}?.let{Text(it)}
        TextButton(enabled=!busy,onClick={reason="";refresh++}){Text("إخفاء البيانات الأصلية")}
        content?.optJSONArray("accessLog").records().forEach{Text(it.optString("at")+" · "+it.optString("action")+" · "+it.optString("reason"))}
    }
    val files=request.optJSONArray("files").records()
    var editing by remember { mutableStateOf<JSONObject?>(null) }
    editing?.let { file ->
        CitizenRedactionEditor("$path/files/"+part(file.getString("id")),token,file.optString("name"),
            file.optString("mimeType")=="application/pdf",expired) { editing=null }
    }
    files.forEach{f->
        Text(f.optString("name"))
        if(!sensitive||manager){
            TextButton(enabled=!busy&&(!sensitive||reason.isNotBlank()),onClick={
                selected=f.getString("id") to if(sensitive)"original" else "download"
                download.launch(f.getString("name"))
            }){Text(if(sensitive)"تنزيل الأصل مع تسجيل السبب" else "تنزيل المرفق")}
            if(sensitive)TextButton(enabled=!busy,onClick={editing=f}){Text("تحرير مناطق الحجب ومعاينة النسخة")}
            if(sensitive)TextButton(enabled=!busy,onClick={
                selected=f.getString("id") to "redacted"
                download.launch("redacted-"+f.getString("name"))
            }){Text("تنزيل النسخة المحجوبة المحفوظة")}
        }
    }
    if(status in setOf("closed","answered"))return
    if((manager||assigned||task?.optString("ownerUid")==user.optString("uid"))&&files.count{it.optString("source")=="staff"}<3){
        if(governor||sensitive){Checkbox(shared,{shared=it},enabled=!busy);Text("إتاحة المرفق التالي للمواطن")}
        OutlinedButton(enabled=!busy,onClick={upload.launch(arrayOf("application/pdf","image/png","image/jpeg"))}){Text("رفع مرفق للطلب")}
    }
    val choices=buildList{
        if(manager && status!="awaiting_citizen"){
            if(request.optBoolean("sensitive") || governor){
                if(stage=="received")add("start" to "بدء المعالجة")
                if(!request.optBoolean("sensitive") && stage in setOf("received","direct"))add("refer" to "إحالة إلى مكتب")
                if(stage in setOf("received","direct","advised"))add("request_citizen" to "طلب استكمال من المواطن")
                if(stage=="advised")add("return" to "استكمال الإفادة")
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
    var owner by remember(action,office){mutableStateOf("")}
    var backup by remember(action){mutableStateOf("")}
    var people by remember(action,office){mutableStateOf(emptyList<Pair<String,String>>())}
    val pilot=action=="proposal"&&state=="pilot"
    LaunchedEffect(action,office,pilot){
        val url=when{
            action=="assign"->"$path/assignees"
            pilot&&office.isNotBlank()->"/api/citizen/requests/task-owners?officeId="+part(office)
            else->return@LaunchedEffect
        }
        try{people=staffRequest(url,token).optJSONArray("users").records().map{it.getString("uid") to it.optString("displayName")}}
        catch(e:Exception){fail(e)}
    }
    if(action=="proposal")StaffChoice("القرار",state,transitions.map{it to proposalLabels.getValue(it)}){state=it}
    if(action=="task_update")StaffChoice("حالة المهمة",state,listOf("working" to "قيد التنفيذ","done" to "مكتملة")){state=it}
    if(pilot){
        StaffChoice("جهة التنفيذ",office,offices){office=it}
        OutlinedTextField(due,{due=it},label={Text("تاريخ الاستحقاق YYYY-MM-DD")})
    }
    val date=runCatching{LocalDate.parse(due).atTime(23,59).atZone(ZoneId.systemDefault()).toInstant()}.getOrNull()
    if(pilot||action=="assign")StaffChoice("المسؤول",owner,people){owner=it;if(backup==it)backup=""}
    if(action=="assign")StaffChoice("البديل",backup,listOf("" to "بدون بديل")+people.filter{it.first!=owner}){backup=it}
    if(action=="refer")StaffChoice("الجهة المختصة",office,offices){office=it}
    if(action!="start")OutlinedTextField(message,{message=it},label={Text(if(action=="close")"الرد الذي سيظهر للمواطن" else "نص الإجراء")})
    val maxLength=when(action){"assign","refer"->1000;"note"->2000;else->5000}
    if(message.length>maxLength)Text("الحد الأقصى $maxLength حرف")
    val ready=when(action){
        "refer"->office.isNotBlank()
        "assign"->owner.isNotBlank()
        "proposal"->state in transitions&&(!pilot||(office.isNotBlank()&&owner.isNotBlank()&&date?.isAfter(java.time.Instant.now())==true))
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
