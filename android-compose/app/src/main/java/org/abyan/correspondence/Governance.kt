package org.abyan.correspondence

import androidx.compose.material3.*
import androidx.compose.runtime.*
import org.json.JSONObject

@Composable internal fun Governance(view:JSONObject,user:JSONObject,busy:Boolean,save:(JSONObject)->Unit){
    Text("بيان الأرشيف ومراجعة الوثائق",style=MaterialTheme.typography.titleMedium)
    val references=view.optJSONArray("letters").records().associate{it.optString("id") to it.optString("referenceNumber")}
    view.optJSONArray("archiveVersions").records().forEach{v->
        Text(references[v.optString("id")].orEmpty()+" · إصدار "+v.optString("revision"))
        Text("SHA-256 · " + v.optString("sha256"))
        v.optJSONArray("attachments").records().forEach{Text(it.optString("fileName")+" · "+it.optString("sha256"))}
    }
    view.optJSONArray("corrections").records().forEach {
        Text("تصحيح " + references[it.optString("documentId")].orEmpty() + " · " + it.optString("at").take(10))
        Text(it.optString("reason"))
        Text(it.optString("text"))
    }
    val retention=view.optJSONObject("retention")
    mapOf("hold" to "حجز قائم","recommendation" to "التوصية","decision" to "القرار").forEach{(key,label)->
        retention?.optJSONObject(key)?.let{
            val action = when (it.optString("action")) {
                "dispose" -> if (key == "decision") "اعتماد الإتلاف · " else "إتلاف · "
                "extend" -> "تمديد · "
                else -> ""
            }
            Text(label+" · "+action+it.optString("reason"))
        }
    }
    val held = retention?.optJSONObject("hold") != null
    val proposal = retention?.optJSONObject("recommendation")
    val blocked = held && proposal?.optString("action") == "dispose"
    if (proposal != null) {
        Text(if (proposal.optString("action") == "extend") "تمديد لمدة " + proposal.optInt("days") + " يوم"
            else "توصية بالإتلاف")
        if (blocked) Text("الإتلاف مجمّد بسبب الحجز")
    }
    if (user.optBoolean("canDelegatePublishing")) return
    val options=buildList{
        if(view.optBoolean("canCorrect")) add("correct" to "تسجيل إصدار تصحيحي")
        if(user.optString("officeId")=="governor_office") when(user.optString("role")){
            "clerk"->add("recommend" to "توصية الاحتفاظ")
            "manager" -> {
                add(if (held) "release" to "رفع الحجز" else "hold" to "حجز الملف")
                if (proposal != null && !blocked && proposal.optString("uid") != user.optString("uid")) {
                    add("decide" to "البت في التوصية")
                }
            }
        }
    }
    if(options.isEmpty())return
    var action by remember(view) {mutableStateOf("")}
    StaffChoice("الإجراء",action,options){action=it}
    if(options.none { it.first == action })return
    key(action){
        var reason by remember {mutableStateOf("")}
        var correction by remember {mutableStateOf("")}
        var decision by remember {mutableStateOf("extend")}
        var days by remember {mutableStateOf("")}
        val extending=action=="recommend" && decision=="extend"
        if(action=="recommend")StaffChoice("التوصية",decision,listOf("extend" to "تمديد","dispose" to "إتلاف")){decision=it}
        if(extending)OutlinedTextField(days,{days=it},label={Text("أيام التمديد")})
        if(action=="correct")OutlinedTextField(correction,{correction=it.take(12000)},label={Text("نص التصحيح")})
        OutlinedTextField(reason,{reason=it.take(1000)},label={Text("السبب")})
        Button(enabled=!busy && reason.isNotBlank() && (!extending || retentionDays(days) != null) && (action!="correct" || correction.isNotBlank()),onClick={
            val payload=JSONObject().put("action",action).put("reason",reason)
            if(action=="correct")payload.put("text",correction)
            if(action=="recommend")payload.put("decision",decision)
            if(extending)payload.put("days",requireNotNull(retentionDays(days)))
            save(payload)
        }){Text("حفظ الإجراء")}
    }
}
