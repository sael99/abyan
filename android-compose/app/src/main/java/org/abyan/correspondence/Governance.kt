package org.abyan.correspondence

import androidx.compose.material3.*
import androidx.compose.runtime.*
import org.json.JSONObject

@Composable internal fun Governance(view:JSONObject,user:JSONObject,busy:Boolean,save:(JSONObject)->Unit){
    Text("بيان الأرشيف ومراجعة الوثائق",style=MaterialTheme.typography.titleMedium)
    val references=view.optJSONArray("letters").records().associate{it.optString("id") to it.optString("referenceNumber")}
    view.optJSONArray("archiveVersions").records().forEach{v->
        Text(references[v.optString("id")].orEmpty()+" · إصدار "+v.optString("revision"))
        Text(v.optString("sha256"))
        v.optJSONArray("attachments").records().forEach{Text(it.optString("fileName")+" · "+it.optString("sha256"))}
    }
    view.optJSONArray("corrections").records().forEach{Text("تصحيح · "+it.optString("reason")+" · "+it.optString("text"))}
    val retention=view.optJSONObject("retention")
    mapOf("hold" to "حجز قائم","recommendation" to "التوصية","decision" to "القرار").forEach{(key,label)->
        retention?.optJSONObject(key)?.let{Text(label+" · "+it.optString("reason"))}
    }
    val options=buildList{
        if(view.optBoolean("canCorrect")) add("correct" to "تسجيل إصدار تصحيحي")
        if(user.optString("officeId")=="governor_office") when(user.optString("role")){
            "clerk"->add("recommend" to "توصية الاحتفاظ")
            "manager"->addAll(listOf("hold" to "حجز الملف","release" to "رفع الحجز","decide" to "البت في التوصية"))
        }
    }
    if(options.isEmpty())return
    var action by remember {mutableStateOf("")}
    StaffChoice("الإجراء",action,options){action=it}
    if(action.isEmpty())return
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
        Button(enabled=!busy && reason.isNotBlank() && (!extending || (days.toIntOrNull() ?: 0) in 1..36500) && (action!="correct" || correction.isNotBlank()),onClick={
            val payload=JSONObject().put("action",action).put("reason",reason)
            if(action=="correct")payload.put("text",correction)
            if(action=="recommend")payload.put("decision",decision)
            if(extending)payload.put("days",days.toInt())
            save(payload)
        }){Text("حفظ الإجراء")}
    }
}
