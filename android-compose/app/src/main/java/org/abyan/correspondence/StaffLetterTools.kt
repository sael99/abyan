package org.abyan.correspondence

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.ui.Modifier
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.unit.dp
import android.content.Context
import android.print.PrintAttributes
import android.print.PrintManager
import android.text.TextUtils


import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.platform.LocalContext
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

@Composable internal fun StaffLetterTools(token:String, user:JSONObject,letter:JSONObject,case:JSONObject?,attachments:List<JSONObject>,reload:()->Unit,open:(String)->Unit,expired:()->Unit){
    val id=letter.getString("id")
    val base="/api/letters/"+part(id)
    var offices by remember(id){mutableStateOf(emptyList<JSONObject>())}
    var follow by remember(id){mutableStateOf<JSONObject?>(null)}
    var who by remember(id){mutableStateOf("")}
    var dest by remember(id){mutableStateOf("")}
    var title by remember(id){mutableStateOf("")}
    var note by remember(id){mutableStateOf("")}
    var command by remember(id){mutableStateOf("")}
    var reviewer by remember(id){mutableStateOf("")}
    var busy by remember(id){mutableStateOf(false)}
    var message by remember(id){mutableStateOf("")}
    val scope=rememberCoroutineScope()
    val ctx=LocalContext.current
    fun failed(e:Exception){if(e is CancellationException)throw e;if(e is StaffError&&e.status==401)expired() else message=staffMessage(e)}
    var candidates by remember(id){mutableStateOf(emptyList<JSONObject>())}
    var selected by remember(id){mutableStateOf(emptyList<String>())}
    var supplement by remember(id){mutableStateOf<JSONObject?>(null)}
    val chooseSupplement=androidx.activity.compose.rememberLauncherForActivityResult(androidx.activity.result.contract.ActivityResultContracts.OpenDocument()){uri ->
        if(uri!=null) try { supplement=CitizenApi.fileMeta(ctx.contentResolver,uri) } catch(e:Exception){failed(e)}
    }
    LaunchedEffect(id){
        try {
            offices=staffRequest("/api/offices",token).optJSONArray("offices").records()
            staffRequest("$base/read",token,"POST",JSONObject())
            follow=staffRequest("$base/followup",token)
            who=follow?.optJSONObject("assignment")?.optString("uid").orEmpty()
        }catch(e:Exception){failed(e)}
    }
    val office=user.optString("officeId")
    val src=letter.optString("sourceOfficeId")
    val status=letter.optString("status")
    val names=offices.associate{it.optString("id") to it.optString("nameAr")}
    Text("المكتب المصدر · "+(names[src]?:src))
    val received=letter.optJSONArray("receivedOffices")
    val arrived=received!=null && (0 until received.length()).any{received.optString(it)==office}
    val archived=letter.optJSONArray("archivedOffices")
    val stored=archived!=null && (0 until archived.length()).any{archived.optString(it)==office}
    val author=letter.optString("authorUid")==user.optString("uid")
    val pickFile=androidx.activity.compose.rememberLauncherForActivityResult(androidx.activity.result.contract.ActivityResultContracts.OpenDocument()){uri->
        if(uri!=null){
            busy=true
            scope.launch{try{
                kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO){
                    val file=CitizenApi.fileMeta(ctx.contentResolver,uri)
                    val http=connection("$base/attachments")
                    try{
                        http.setRequestProperty("Authorization","Bearer $token")
                        CitizenApi.sendFile(http,ctx.contentResolver,file,JSONObject())
                        if(http.responseCode !in 200..299)throw StaffError(http.responseCode,"تعذر رفع المرفق")
                    }finally{http.disconnect()}
                }
                reload()
            }catch(e:Exception){failed(e)}finally{busy=false}}
        }
    }
    if(status=="draft" && author){
        TextButton(onClick={command="edit";title=letter.optString("title");note=letter.optString("body")}){Text("تعديل المسودة")}
        if(letter.optString("caseStep")!="final_reply")TextButton(enabled=!busy,onClick={pickFile.launch(arrayOf("application/pdf","image/png","image/jpeg"))}){Text("إضافة مرفق")}
    }
    val people=follow?.optJSONArray("people").records()
    if(people.isNotEmpty()){
        StaffChoice("مسؤول المتابعة",who,listOf("" to "بدون تكليف")+people.map{it.getString("uid") to it.optString("displayName")}){who=it}
        OutlinedButton(enabled=!busy,onClick={command="assignment"}){Text("حفظ التكليف")}
    }
    if(status=="sent" && (arrived||src==office) && user.optString("role")!="reader"){
        OutlinedButton(enabled=!busy,onClick={command=if(stored)"unarchive" else "archive"}){Text(if(stored)"استعادة من الأرشيف" else "أرشفة المراسلة")}
        if(case==null && src!=office && user.optString("role")=="manager"){
            val targets=names.filterKeys{k-> k!=src && k!="governor_finance" && (received==null || (0 until received.length()).none{received.optString(it)==k})}
            StaffChoice("إحالة إلى مكتب",dest,targets.toList()){dest=it}
            OutlinedButton(enabled=!busy&&dest.isNotBlank(),onClick={command="forward"}){Text("إحالة")}
        }
    }
    if(status=="pending" && src==office && user.optBoolean("canApprove"))OutlinedButton(onClick={command="return";note=""}){Text("إرجاع المسودة بملاحظة")}
    var downloadFile by remember(id){mutableStateOf<JSONObject?>(null)}
    val saveFile=androidx.activity.compose.rememberLauncherForActivityResult(androidx.activity.result.contract.ActivityResultContracts.CreateDocument("application/octet-stream")){uri ->
        val file=downloadFile
        if(uri!=null && file!=null) scope.launch {
            try {kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO){
                val http=connection("$base/case-followup/"+part(file.getString("id"))+"/download")
                try {http.setRequestProperty("Authorization","Bearer $token")
                    if(http.responseCode!=200)throw StaffError(http.responseCode,"تعذر تنزيل المرفق")
                    http.inputStream.use{input->requireNotNull(ctx.contentResolver.openOutputStream(uri)).use{output->input.copyTo(output)}}
                }finally{http.disconnect()}
            };message="تم تنزيل المرفق"}catch(e:Exception){failed(e)}
        }
    }
    case?.optJSONArray("letters").records().forEach{doc->
        TextButton(enabled=doc.optString("id")!=id,onClick={open(doc.getString("id"))}){Text(doc.optString("referenceNumber"))}
    }
    (case?.optJSONArray("clarificationHistory").records()+listOfNotNull(case?.optJSONObject("clarification"))).forEach{entry->
        Text(entry.optString("request"));Text(entry.optString("response"))
        entry.optJSONObject("attachment")?.let{file->TextButton(onClick={downloadFile=file;saveFile.launch(file.getString("fileName"))}){Text(file.getString("fileName"))}}
    }
    if(case?.optString("status")=="closed") Governance(case,user,busy){payload ->
        busy=true
        scope.launch {try{staffRequest("$base/archive-governance",token,"POST",payload);reload()}catch(e:Exception){failed(e)}finally{busy=false}}
    }
    if(author && status=="draft" && case?.optJSONArray("editableSelection")!=null){
        OutlinedButton(onClick={candidates=case.optJSONArray("editableSelection").records();selected=attachments.map{it.getString("id")};command="case-attachments"}){Text("تعديل المرفقات المشاركة")}
    }
    case?.optJSONArray("draftOptions").records().forEach{option->
        val step=option.optString("step")
        OutlinedButton(onClick={candidates=option.optJSONArray("attachments").records();selected=emptyList();command="case-draft";title="";note="";reviewer=option.optString("reviewerOffice")}){
            Text(when(step){"consultation"->"طلب إفادة · "+option.optString("reviewerOffice");"opinion"->"إعداد الإفادة";else->"إعداد الرد النهائي"})
        }
    }
    listOf(Triple("canRequestClarification","request","طلب استكمال بيانات"),Triple("canRespondToClarification","respond","استكمال البيانات"),Triple("canAcknowledge","acknowledge","تأكيد استلام الرد")).forEach{(field,key,label)->if(case?.optBoolean(field)==true)TextButton(onClick={command=key;supplement=null;note=""}){Text(label)}}
    if(command.isNotEmpty()) androidx.compose.ui.window.Dialog(onDismissRequest={if(!busy) command=""}) {
        Surface(shape=MaterialTheme.shapes.large) {
        Column(Modifier.verticalScroll(rememberScrollState()).padding(16.dp)) {
        Text(when(command){"forward" -> "تأكيد الإحالة إلى "+names[dest].orEmpty(); "case-draft" -> "تحرير مسودة المعاملة"; "edit" -> "تعديل المسودة"; else -> "تأكيد الإجراء"},style=MaterialTheme.typography.titleLarge)
        if(command=="case-draft" || command=="case-attachments") candidates.forEach{file ->
            val fid=file.getString("id")
            androidx.compose.foundation.layout.Row{Checkbox(fid in selected,{on->selected=if(on)selected+fid else selected-fid});Text(file.optString("fileName"))}
        }
        if(command=="respond") TextButton(onClick={chooseSupplement.launch(arrayOf("application/pdf","image/jpeg","image/png"))}){Text(supplement?.optString("name") ?: "إرفاق ملف الاستكمال")}
        if(message.isNotBlank()) Text(message)
        if(command in setOf("case-draft","edit"))OutlinedTextField(title,{title=it},label={Text("الموضوع")})
        if(command in setOf("case-draft","edit","return","request","respond"))OutlinedTextField(note,{note=it},label={Text("النص")})
        Button(enabled=!busy&&(command!="case-draft"||title.isNotBlank()&&note.isNotBlank())&&(command!="return"||note.isNotBlank()),onClick={
            busy=true
            scope.launch{try{
                val body=when(command){
                    "request","respond","acknowledge"->JSONObject().put("action",command).put("message",note)
                    "edit"->JSONObject().put("title",title).put("body",note).put("destinationOfficeId",letter.optString("originalDestinationOfficeId"))
                    "assignment"->JSONObject().put("uid",who)
                    "forward"->JSONObject().put("targetOfficeId",dest)
                    "return"->JSONObject().put("note",note)
                    "case-attachments"->JSONObject().put("attachmentIds",JSONArray(selected))
                    "case-draft"->JSONObject().put("title",title).put("body",note).put("attachmentIds",JSONArray(selected)).apply{if(reviewer.isNotBlank())put("reviewerOffice",reviewer)}
                    else->JSONObject()
                }
                val route=when(command){"edit"->base;"request","respond","acknowledge"->"$base/case-followup";else->"$base/$command"}
                val file=supplement
                val result=if(command=="respond" && file!=null) kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO){
                    val http=connection(route)
                    try{http.setRequestProperty("Authorization","Bearer $token");CitizenApi.sendFile(http,ctx.contentResolver,file,body)
                        if(http.responseCode !in 200..299) throw StaffError(http.responseCode,"تعذر إرسال الاستكمال")
                        JSONObject()
                    }finally{http.disconnect()}
                } else staffRequest(route,token,if(command in setOf("edit","assignment","case-attachments"))"PUT" else "POST",body)
                if(command=="case-draft")open(result.getJSONObject("letter").getString("id")) else reload()
                command=""
            }catch(e:Exception){failed(e)}finally{busy=false}}
        }){Text("تأكيد")}
        TextButton(enabled=!busy,onClick={command=""}){Text("إلغاء")}
        }
        }
    }
    val reference=letter.optString("referenceNumber")
    if(reference.isNotBlank()){
        TextButton(enabled=!busy,onClick={scope.launch{try{
            val valid=staffRequest("/api/verify/"+part(reference)).optBoolean("isValid")
            message=if(valid)"تم التحقق من الوثيقة" else "تعذر التحقق من الوثيقة"
        }catch(e:Exception){failed(e)}}}){Text("التحقق الإلكتروني")}
        TextButton(onClick={printStaffLetter(ctx,letter,names)}){Text("طباعة المراسلة A4")}
    }
    if(message.isNotEmpty())Text(message)
}





