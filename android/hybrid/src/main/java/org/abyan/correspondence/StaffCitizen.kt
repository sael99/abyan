package org.abyan.correspondence

import androidx.compose.material3.*
import androidx.compose.runtime.*
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONObject

@Composable internal fun StaffCitizen(token:String,user:JSONObject,reference:String,back:()->Unit,expired:()->Unit){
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
    fun fail(e:Exception){if(e is CancellationException)throw e;if(e is StaffError&&e.status==401)expired() else error=staffMessage(e)}
    LaunchedEffect(reference,refresh){try{
        content=staffRequest(path,token)
        offices=staffRequest("/api/offices",token).optJSONArray("offices").records().filter{it.optString("id")!="governor_office"}.map{it.getString("id") to it.optString("nameAr")}
    }catch(e:Exception){fail(e)}}
    TextButton(onClick=back){Text("العودة إلى الطلبات")}
    if(error.isNotBlank())Text(error)
    val request=content?.optJSONObject("request")?:return
    Text(reference);Text(request.optString("subject"),style=MaterialTheme.typography.titleLarge);Text(request.optString("details"))
    if(!request.isNull("reply"))Text(request.optString("reply"))
    content?.optJSONArray("events").records().forEach{Text(it.optString("actorName")+" · "+it.optString("at"));if(!it.isNull("text"))Text(it.optString("text"))}
    val manager=user.optString("role")=="manager"
    val governor=user.optBoolean("isGovernor") || user.optString("officeId")=="governor_office"
    val stage=request.optString("stage")
    val status=request.optString("status")
    if(status in setOf("closed","answered"))return
    val choices=buildList{
        if(manager && status!="awaiting_citizen"){
            if(request.optBoolean("sensitive") || governor){
                if(stage=="received")add("start" to "بدء المعالجة")
                if(!request.optBoolean("sensitive") && stage in setOf("received","direct"))add("refer" to "إحالة إلى مكتب")
                if(request.optBoolean("sensitive") || stage in setOf("received","advised"))add("request_citizen" to "طلب استكمال من المواطن")
                if(stage=="advised")add("return" to "استكمال الإفادة")
                if(request.optBoolean("sensitive") || stage in setOf("received","direct","advised"))add("close" to "نشر رد للمواطن")
            }else if(stage in setOf("referred","returned"))add("advise" to "رفع الإفادة")
        }
        if(user.optString("uid") in listOf(request.optString("assigneeUid"),request.optString("backupUid")) || manager && request.optString("assignedOfficeId","governor_office")==user.optString("officeId"))add("note" to "ملاحظة داخلية")
    }
    if(choices.isEmpty())return
    StaffChoice("الإجراء",action,choices){action=it;message=""}
    if(action.isBlank())return
    if(action=="refer")StaffChoice("الجهة المختصة",office,offices){office=it}
    if(action!="start")OutlinedTextField(message,{message=it},label={Text(if(action=="close")"الرد الذي سيظهر للمواطن" else "نص الإجراء")})
    Button(enabled=!busy&&(action=="start"||message.isNotBlank())&&(action!="refer"||office.isNotBlank()),onClick={
        busy=true
        scope.launch{try{
            val body=JSONObject().put("action",action).put("revision",request.getInt("revision")).put("text",message)
            if(action=="refer")body.put("officeId",office)
            staffRequest("$path/actions",token,"POST",body)
            action="";message="";error="";refresh++
        }catch(e:Exception){fail(e)}finally{busy=false}}
    }){Text("تأكيد الإجراء")}
}
