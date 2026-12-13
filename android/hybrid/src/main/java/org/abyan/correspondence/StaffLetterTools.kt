package org.abyan.correspondence

import android.content.Context
import android.print.PrintAttributes
import android.print.PrintManager
import android.text.TextUtils
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.material3.*
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.ui.Modifier
import androidx.compose.runtime.*
import androidx.compose.ui.platform.LocalContext
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

@Composable internal fun StaffLetterTools(token:String, user:JSONObject,letter:JSONObject,case:JSONObject?,reload:()->Unit,open:(String)->Unit,expired:()->Unit){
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
    Text("إجراءات المراسلة",style=MaterialTheme.typography.titleLarge)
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
            if(targets.isNotEmpty()) StaffChoice("اختر مكتب الإحالة",dest,targets.toList()){dest=it}
            if(targets.isNotEmpty()) OutlinedButton(enabled=!busy&&dest.isNotBlank(),onClick={command="forward"}){Text("إحالة")}
        }
    }
    if(status=="pending" && src==office && user.optBoolean("canApprove"))OutlinedButton(onClick={command="return";note=""}){Text("إرجاع المسودة بملاحظة")}
    case?.optJSONArray("draftOptions").records().forEach{option->
        val step=option.optString("step")
        OutlinedButton(onClick={command="case-draft";title="";note="";reviewer=option.optString("reviewerOffice")}){
            Text(when(step){"consultation"->"طلب إفادة · "+(names[option.optString("reviewerOffice")]?:option.optString("reviewerOffice"));"opinion"->"إعداد الإفادة";else->"إعداد الرد النهائي"})
        }
    }
    listOf(Triple("canRequestClarification","request","طلب استكمال بيانات"),Triple("canRespondToClarification","respond","استكمال البيانات"),Triple("canAcknowledge","acknowledge","تأكيد استلام الرد")).forEach{(field,key,label)->if(case?.optBoolean(field)==true)TextButton(onClick={command=key;note=""}){Text(label)}}
    if(command.isNotEmpty()){
        val caption=mapOf("edit" to "تعديل المسودة","assignment" to "حفظ التكليف","forward" to "إحالة إلى مكتب","return" to "إرجاع المسودة","case-draft" to "تحرير مسودة المعاملة","archive" to "أرشفة المراسلة","unarchive" to "استعادة المراسلة","request" to "طلب استكمال","respond" to "الرد على الاستكمال","acknowledge" to "تأكيد الاستلام")
        AlertDialog(onDismissRequest={if(!busy)command=""},title={Text(caption[command].orEmpty())},text={Column(Modifier.verticalScroll(rememberScrollState())){
        if(command=="forward")Text(names[dest].orEmpty())
        if(message.isNotBlank()) Text(message)
        if(command in setOf("case-draft","edit"))OutlinedTextField(title,{title=it},label={Text("الموضوع")})
        if(command in setOf("case-draft","edit","return","request","respond"))OutlinedTextField(note,{note=it},label={Text("النص")})
        }},confirmButton={
        Button(enabled=!busy&&(command!="case-draft"||title.isNotBlank()&&note.isNotBlank())&&(command!="return"||note.isNotBlank()),onClick={
            busy=true
            scope.launch{try{
                val body=when(command){
                    "request","respond","acknowledge"->JSONObject().put("action",command).put("message",note)
                    "edit"->JSONObject().put("title",title).put("body",note).put("destinationOfficeId",letter.optString("originalDestinationOfficeId"))
                    "assignment"->JSONObject().put("uid",who)
                    "forward"->JSONObject().put("targetOfficeId",dest)
                    "return"->JSONObject().put("note",note)
                    "case-draft"->JSONObject().put("title",title).put("body",note).put("attachmentIds",JSONArray()).apply{if(reviewer.isNotBlank())put("reviewerOffice",reviewer)}
                    else->JSONObject()
                }
                val route=when(command){"edit"->base;"request","respond","acknowledge"->"$base/case-followup";else->"$base/$command"}
                val result=staffRequest(route,token,if(command in setOf("edit","assignment"))"PUT" else "POST",body)
                if(command=="case-draft")open(result.getJSONObject("letter").getString("id")) else reload()
                command=""
            }catch(e:Exception){failed(e)}finally{busy=false}}
        }){Text("تأكيد")}
        },dismissButton={TextButton(enabled=!busy,onClick={command=""}){Text("إلغاء")}})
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

private fun printStaffLetter(context:Context,letter:JSONObject,offices:Map<String,String>){
    fun esc(s:String)=TextUtils.htmlEncode(s)
    val title=letter.optString("title")
    val reference=letter.optString("referenceNumber")
    val signature=letter.optJSONObject("digitalSignature")
    val html="""<html dir="rtl" lang="ar"><meta charset="utf-8"><style>@page{size:A4;margin:16mm}body{font:12pt sans-serif;color:#142d34}header{border-bottom:2px solid #28544c}article{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.9}</style>
        <header><p>الجمهورية اليمنية · السلطة المحلية لمحافظة أبين</p><p>${esc(offices[letter.optString("sourceOfficeId")].orEmpty())}</p></header>
        <p>الرقم المرجعي: ${esc(reference)}</p><p>${esc(letter.optString("createdAt"))}</p><h2>${esc(title)}</h2><article>${esc(letter.optString("body"))}</article>
        <p>${esc(signature?.optString("signedByName").orEmpty())}</p><small>${esc(signature?.optString("signatureHash").orEmpty())}</small></html>"""
    val view=WebView(context)
    view.settings.allowFileAccess=false
    view.settings.blockNetworkLoads=true
    view.webViewClient=object:WebViewClient(){
        override fun onPageFinished(v:WebView,url:String){
            context.getSystemService(PrintManager::class.java).print(reference,v.createPrintDocumentAdapter(reference),PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build())
        }
    }
    view.loadDataWithBaseURL(null,html,"text/html","UTF-8",null)
}
