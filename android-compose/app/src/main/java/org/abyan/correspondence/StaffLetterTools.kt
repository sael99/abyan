package org.abyan.correspondence

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.ui.Modifier
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.unit.dp
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.platform.LocalContext
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

private const val maxLetterAttachments = 3

internal val letterPriorities = mapOf("normal" to "عادية", "urgent" to "عاجلة", "top_urgent" to "عاجلة جدًا")
internal val letterClassifications = mapOf("normal" to "عادي", "confidential" to "سري", "top_secret" to "سري للغاية")

internal fun letterTime(value: String): String = runCatching {
    java.time.Instant.parse(value).atZone(java.time.ZoneId.of("Asia/Aden"))
        .format(java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm", java.util.Locale.ROOT))
}.getOrDefault(value)

private fun caseStepLabel(step: String) = when (step) {
    "request" -> "الطلب الأصلي"
    "consultation" -> "طلب إفادة"
    "opinion" -> "إعداد الإفادة"
    "final_reply" -> "إعداد الرد النهائي"
    else -> "مراسلة"
}

private fun requireUploadSuccess(http: java.net.HttpURLConnection, fallback: String) {
    val code = http.responseCode
    if (code in 200..299) return
    val error = http.errorStream?.bufferedReader()?.use { it.readText() }.orEmpty()
    val explanation = runCatching { JSONObject(error).optString("error") }.getOrNull()
    throw StaffError(code, explanation?.takeIf { it.isNotBlank() } ?: fallback)
}

@Composable internal fun StaffLetterTools(token:String, user:JSONObject,letter:JSONObject,case:JSONObject?,attachments:List<JSONObject>,reload:()->Unit,open:(String)->Unit,expired:()->Unit){
    val id=letter.getString("id")
    val base="/api/letters/"+part(id)
    var offices by remember(id){mutableStateOf(emptyList<JSONObject>())}
    var follow by remember(id){mutableStateOf<JSONObject?>(null)}
    var who by remember(id){mutableStateOf("")}
    var dest by remember(id){mutableStateOf("")}
    var title by remember(id){mutableStateOf("")}
    var note by remember(id){mutableStateOf("")}
    var urgency by remember(id) { mutableStateOf("normal") }
    var classification by remember(id) { mutableStateOf("normal") }
    var due by remember(id) { mutableStateOf("") }
    var command by remember(id){mutableStateOf("")}
    var reviewer by remember(id){mutableStateOf("")}
    var draftStep by remember(id) { mutableStateOf("") }
    var removing by remember(id) { mutableStateOf<JSONObject?>(null) }
    var busy by remember(id){mutableStateOf(false)}
    var message by remember(id){mutableStateOf("")}
    val scope=rememberCoroutineScope()
    val ctx=LocalContext.current
    fun failed(e:Exception){if(e is CancellationException)throw e;if(e is StaffError&&e.status==401)expired() else message=if(e is IllegalArgumentException) e.message.orEmpty() else staffMessage(e)}
    var candidates by remember(id){mutableStateOf(emptyList<JSONObject>())}
    var selected by remember(id){mutableStateOf(emptyList<String>())}
    var supplement by remember(id){mutableStateOf<JSONObject?>(null)}
    var fileRejected by remember(id) { mutableStateOf(false) }
    var retryResponse by remember(id) { mutableStateOf(false) }
    fun clearSupplement() {
        supplement = null
        fileRejected = false
        message = ""
    }
    val chooseSupplement = key(id) {
        androidx.activity.compose.rememberLauncherForActivityResult(androidx.activity.result.contract.ActivityResultContracts.OpenDocument()) { uri ->
            if (uri != null && command == "respond" && !busy) {
                // A failed replacement must never leave the previous file queued.
                clearSupplement()
                busy = true
                scope.launch {
                    try {
                        supplement = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
                            CitizenApi.fileMeta(ctx.contentResolver, uri)
                        }
                    } catch (e: CancellationException) {
                        throw e
                    } catch (e: Exception) {
                        fileRejected = true
                        message = if (e is IllegalArgumentException) e.message.orEmpty() else "تعذّرت قراءة المرفق."
                    } finally {
                        busy = false
                    }
                }
            }
        }
    }
    LaunchedEffect(id, token){
        try {
            offices=staffRequest("/api/offices",token).optJSONArray("offices").records()
        }catch(e:Exception){failed(e); if (e is StaffError && e.status == 401) return@LaunchedEffect}
        try {
            staffRequest("$base/read",token,"POST",JSONObject())
            follow=staffRequest("$base/followup",token)
            who=follow?.optJSONObject("assignment")?.optString("uid").orEmpty()
        }catch(e:Exception){
            // Office follow-up is optional on servers without PostgreSQL.
            if (e !is StaffError || e.status != 404) failed(e)
        }
    }
    val office=user.optString("officeId")
    val src=letter.optString("sourceOfficeId")
    val status=letter.optString("status")
    val activeOffices = offices.filter { it.optBoolean("isActive", true) && it.optString("id") != "sensitive_complaints" }
        .associate { it.getString("id") to it.optString("nameAr") }
    val names = mapOf("governor_finance" to "المالية الداخلية لمكتب المحافظ",
        "planning" to "مكتب التخطيط", "governor_office" to "مكتب المحافظ") + activeOffices
    val destination = letter.optString("originalDestinationOfficeId")
    val isCase = case != null || letter.optString("caseStep").isNotBlank() ||
        ((src == "health" || letter.has("caseTemplate")) && destination == "governor_office" && !letter.optBoolean("isCircular"))
    Text("إجراءات المراسلة", style = MaterialTheme.typography.titleLarge)
    if (status == "draft" && letter.optString("returnNote").isNotBlank()) {
        Text("ملاحظة الإعادة · " + letter.optString("returnNote"))
    }
    if (!letter.optBoolean("isCircular") && destination.isNotBlank()) {
        Text("المكتب المستلم · " + (names[destination] ?: destination))
    }
    Text("المكتب المصدر · "+(names[src]?:src))
    val priority = letter.optString("priority", "normal")
    val confidentiality = letter.optString("confidentiality", "normal")
    Text("الأولوية · ${letterPriorities[priority] ?: priority}   |   السرية · ${letterClassifications[confidentiality] ?: confidentiality}")
    letter.optString("dueDate").takeIf { it.isNotBlank() }?.let { Text("استحقاق الرد · $it") }
    if (letter.optBoolean("isCircular") && status != "sent") Text("سيصل التعميم عند الإرسال إلى جميع الجهات المؤهلة.")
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
                        requireUploadSuccess(http, "تعذر رفع المرفق")
                    }finally{http.disconnect()}
                }
                reload()
            }catch(e:Exception){failed(e)}finally{busy=false}}
        }
    }
    if (status == "draft" && author && user.optString("role") != "reader") {
        TextButton(enabled = !busy, onClick = {
            command = "edit"
            title = letter.optString("title")
            note = letter.optString("body")
            dest = destination
            urgency = priority
            classification = confidentiality
            due = letter.optString("dueDate")
            message = ""
        }) { Text("تعديل المسودة") }
        if (letter.optString("caseStep") != "final_reply") {
            Text("المرفقات · ${attachments.size} من $maxLetterAttachments · PDF أو PNG أو JPEG حتى 5 ميغابايت")
            TextButton(enabled = !busy && attachments.size < maxLetterAttachments, onClick = {
                pickFile.launch(arrayOf("application/pdf", "image/png", "image/jpeg"))
            }) { Text("إضافة مرفق") }
            attachments.forEach { attachment ->
                TextButton(enabled = !busy, onClick = {
                    removing = attachment
                    command = "delete-attachment"
                }) { Text("حذف المرفق · " + attachment.optString("fileName")) }
            }
        }
    }
    follow?.let { value ->
        value.optJSONObject("read")?.optString("firstReadAt")?.takeIf { it.isNotBlank() }?.let {
            Text("أول اطلاع لك · " + letterTime(it))
        }
        Text("مكلّف بالمتابعة · " + (value.optJSONObject("assignment")?.optString("displayName") ?: "لم يُعيّن مسؤول بعد"))
    }
    val people=follow?.optJSONArray("people").records()
    if(people.isNotEmpty() && !user.optBoolean("canDelegatePublishing") && (src == office || arrived)){
        StaffChoice("مسؤول المتابعة",who,listOf("" to "بدون تكليف")+people.map{it.getString("uid") to it.optString("displayName")}){who=it}
        OutlinedButton(enabled=!busy,onClick={command="assignment"}){Text("حفظ التكليف")}
    }
    if(status=="sent" && (arrived||src==office) && user.optString("role")!="reader"){
        OutlinedButton(enabled=!busy,onClick={command=if(stored)"unarchive" else "archive"}){Text(if(stored)"استعادة من الأرشيف" else "أرشفة المراسلة")}
        if (!isCase && arrived && src != office && user.optString("role") == "manager") {
            val targets = activeOffices.filterKeys { key ->
                key != src && key != office && key != "governor_finance" &&
                    (0 until received.length()).none { received.optString(it) == key }
            }
            if (targets.isNotEmpty()) {
                StaffChoice("اختر مكتب الإحالة", dest, targets.toList()) { dest = it }
                OutlinedButton(enabled = !busy && dest in targets, onClick = { command = "forward" }) {
                    Text("إحالة")
                }
            } else if (offices.isNotEmpty()) Text("لا توجد مكاتب إضافية متاحة للإحالة.")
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
    if (case != null) {
        Text(when (case.optString("template")) {
            "financial_opinion" -> "طلب إفادة مالية"
            "plan_approval" -> "طلب اعتماد خطة"
            "implementation_followup" -> "متابعة تنفيذ توجيه"
            else -> "متابعة المعاملة"
        }, style = MaterialTheme.typography.titleMedium)
        Text("المعاملة · " + case.optString("referenceNumber"), style = MaterialTheme.typography.titleMedium)
        Text(when (case.optString("status")) {
            "awaiting_governor" -> "بانتظار إجراء مكتب المحافظ"
            "awaiting_finance" -> "بانتظار الإفادات"
            "awaiting_final_reply" -> "بانتظار الرد النهائي من مكتب المحافظ"
            "closed" -> "مغلقة"
            else -> case.optString("status")
        })
        case.optString("deadline").takeIf { it.isNotBlank() }?.let { Text("المهلة · " + letterTime(it)) }
        case.optString("closedAt").takeIf { it.isNotBlank() }?.let { Text("أُغلقت في · " + letterTime(it)) }
        case.optString("acknowledgedAt").takeIf { it.isNotBlank() }?.let { Text("أكد المكتب المرسل استلام الرد النهائي · " + letterTime(it)) }
    }
    case?.optJSONArray("letters").records().forEach{doc->
        val step = doc.optString("step")
        val label = when (step) {
            "opinion" -> "الإفادة"
            "final_reply" -> "الرد النهائي"
            else -> caseStepLabel(step)
        }
        val officeName = names[doc.optString("reviewerOffice")]
        val caption = listOfNotNull(label, officeName, doc.optString("referenceNumber")).joinToString(" · ")
        if (doc.optString("id") == id) Text(caption)
        else TextButton(enabled = !busy, onClick = { open(doc.getString("id")) }) { Text(caption) }
    }
    (case?.optJSONArray("clarificationHistory").records()+listOfNotNull(case?.optJSONObject("clarification"))).forEach{entry->
        Text("طلب الاستكمال · " + entry.optString("request"))
        if (entry.optString("response").isNotBlank()) Text("الرد · " + entry.optString("response"))
        entry.optJSONObject("attachment")?.let{file->TextButton(onClick={downloadFile=file;saveFile.launch(file.getString("fileName"))}){Text(file.getString("fileName"))}}
    }
    if(case?.optString("status")=="closed") Governance(case,user,busy){payload ->
        busy=true
        scope.launch {try{staffRequest("$base/archive-governance",token,"POST",payload);reload()}catch(e:Exception){failed(e)}finally{busy=false}}
    }
    if(author && status=="draft" && user.optString("role") != "reader" && case?.optJSONArray("editableSelection")!=null){
        OutlinedButton(onClick={candidates=case.optJSONArray("editableSelection").records();selected=attachments.map{it.getString("id")};command="case-attachments"}){Text("تعديل المرفقات المشاركة")}
    }
    case?.optJSONArray("draftOptions").records().forEach{option->
        val step=option.optString("step")
        OutlinedButton(enabled = !busy, onClick={draftStep=step;candidates=option.optJSONArray("attachments").records();selected=emptyList();command="case-draft";title="";note="";reviewer=option.optString("reviewerOffice")}){
            Text(caseStepLabel(step) + if (step == "consultation") " · " + (names[option.optString("reviewerOffice")] ?: option.optString("reviewerOffice")) else "")
        }
    }
    listOf(Triple("canRequestClarification","request","طلب استكمال بيانات"),Triple("canRespondToClarification","respond","استكمال البيانات"),Triple("canAcknowledge","acknowledge","تأكيد استلام الرد")).forEach{(field,key,label)->if(case?.optBoolean(field)==true)TextButton(enabled=!busy,onClick={command=key;clearSupplement();note=""}){Text(label)}}
    if(command.isNotEmpty()) androidx.compose.ui.window.Dialog(onDismissRequest={if(!busy) command=""}) {
        Surface(shape=MaterialTheme.shapes.large) {
        Column(Modifier.verticalScroll(rememberScrollState()).padding(16.dp)) {
        Text(when(command){"forward" -> "تأكيد الإحالة إلى "+names[dest].orEmpty(); "case-draft" -> "تحرير مسودة المعاملة"; "edit" -> "تعديل المسودة"; else -> "تأكيد الإجراء"},style=MaterialTheme.typography.titleLarge)
        if (command == "delete-attachment") Text("حذف المرفق «" + removing?.optString("fileName") + "» من المسودة؟")
        if (command == "case-draft") Text(caseStepLabel(draftStep) + (names[reviewer]?.let { " · $it" } ?: ""))
        if (command == "case-attachments" || command == "case-draft" && draftStep == "final_reply") {
            Text(if (candidates.isEmpty()) "لا تتضمن الإفادات مرفقات متاحة للمشاركة."
                else "اختر مرفقات الإفادات لمشاركتها مع صاحب الطلب · ${selected.size} من $maxLetterAttachments")
        }
        if(command=="case-draft" || command=="case-attachments") candidates.forEach{file ->
            val fid=file.getString("id")
            androidx.compose.foundation.layout.Row{Checkbox(fid in selected,{on->selected=if(on)selected+fid else selected-fid}, enabled = !busy && (fid in selected || selected.size < maxLetterAttachments));Text(file.optString("fileName"))}
        }
        if (command == "respond" && (supplement != null || fileRejected)) {
            TextButton(enabled = !busy, onClick = { clearSupplement() }) {
                Text(if (fileRejected) "المتابعة دون مرفق" else "إزالة مرفق الاستكمال")
            }
        }
        if(command=="respond") TextButton(enabled = !busy, onClick={chooseSupplement.launch(arrayOf("application/pdf","image/jpeg","image/png"))}){Text(supplement?.optString("name") ?: "إرفاق ملف الاستكمال")}
        if(message.isNotBlank()) Text(message)
        if(command in setOf("case-draft","edit"))OutlinedTextField(title,{title=it},enabled=!busy,isError=title.trim().length>180,label={Text("الموضوع")},supportingText={Text("${title.trim().length} / 180")})
        val noteLimit = when (command) {
            "request", "respond" -> 3000
            "case-draft", "edit" -> 12000
            else -> null
        }
        val noteLength = note.trim().length
        if(command in setOf("case-draft","edit","return","request","respond"))OutlinedTextField(note,{note=it},enabled=!busy,minLines=3,
            isError=noteLimit != null && noteLength > noteLimit,
            supportingText={if (noteLimit != null) Text("$noteLength / $noteLimit")},label={Text(when(command) {
            "request" -> "البيانات المطلوب استكمالها"
            "respond" -> "بيانات الاستكمال"
            "return" -> "سبب إعادة المسودة"
            else -> "النص"
        })})
        val validDue = due.isBlank() || (due.trim().matches(Regex("[0-9]{4}-[0-9]{2}-[0-9]{2}")) &&
            runCatching { java.time.LocalDate.parse(due.trim()) }.isSuccess)
        if (command == "edit") {
            StaffChoice("الأولوية", urgency, letterPriorities.toList()) { urgency = it }
            StaffChoice("درجة السرية والتصنيف", classification, letterClassifications.toList()) { classification = it }
            OutlinedTextField(due, {due=it}, enabled=!busy, singleLine=true, isError=!validDue,
                label={Text("تاريخ استحقاق الرد (YYYY-MM-DD)")})
            if (letter.optJSONObject("paperIntake") != null) Text("يبقى الوارد الورقي موجهًا إلى مكتب محدد عند التعديل.")
        }
        val editTargets = activeOffices.filterKeys { it != office && it != "governor_finance" }
        val canChangeDestination = command == "edit" && !isCase && !letter.optBoolean("isCircular")
        if (canChangeDestination) StaffChoice("المكتب المستلم", dest, editTargets.toList()) { dest = it }
        val valid = when (command) {
            "request", "respond" -> noteLength in 1..3000 && (command != "respond" || !fileRejected)
            "case-draft", "edit" -> title.trim().length in 1..180 && noteLength in 1..12000 &&
                (!canChangeDestination || dest in editTargets) && (command != "edit" || validDue)
            "return" -> note.isNotBlank()
            else -> true
        }
        if (!valid) Text(when (command) {
            "request", "respond" -> if (fileRejected) "اختر ملفًا صالحًا أو تابع دون مرفق." else "أدخل نص الاستكمال من 1 إلى 3000 حرف."
            "return" -> "أدخل سبب إعادة المسودة."
            else -> if (command == "edit" && !validDue) "أدخل تاريخًا صالحًا بصيغة YYYY-MM-DD أو اترك الحقل فارغًا."
                else if (canChangeDestination && dest !in editTargets) "اختر مكتبًا مستلمًا نشطًا."
                else "الموضوع مطلوب حتى 180 حرفًا والنص حتى 12000 حرف."
        })
        if (command == "respond" && retryResponse) {
            Text("لم يتأكد وصول الرد. تحقّق من حالة الطلب أولًا. لن يُرسل شيء أثناء التحقق.")
            Button(enabled = !busy, onClick = {
                if (busy) return@Button
                busy = true
                scope.launch {
                    try {
                        val latest = staffRequest(base, token).optJSONObject("caseView")
                        val original = case?.optJSONObject("clarification")?.optString("requestedAt").orEmpty()
                        val current = latest?.optJSONObject("clarification")
                        if (original.isNotBlank() && latest?.optBoolean("canRespondToClarification") == true &&
                            current != null && current.optString("requestedAt") == original &&
                            current.isNull("respondedAt") && current.isNull("response")) {
                            retryResponse = false
                            message = "ما زال الطلب بانتظار الرد. راجع البيانات ثم اضغط تأكيد لإعادة المحاولة."
                        } else {
                            message = "تغيّرت حالة الطلب أو تعذّر التحقق منها. أغلق النافذة وحدّث المراسلة قبل المتابعة."
                        }
                    } catch (e: Exception) {
                        failed(e)
                    } finally {
                        busy = false
                    }
                }
            }) { Text("التحقق من حالة الطلب") }
        } else Button(enabled = !busy && valid, onClick={
            if (busy) return@Button
            if (command == "respond" && (retryResponse || fileRejected)) return@Button
            message = ""
            busy=true
            scope.launch{try{
                val body=when(command){
                    "request","respond","acknowledge"->JSONObject().put("action",command).put("message",note.trim())
                    "edit"->JSONObject().put("title",title.trim()).put("body",note.trim()).put("destinationOfficeId", dest)
                        .put("isCircular", letter.optBoolean("isCircular") && letter.optJSONObject("paperIntake") == null)
                        .put("priority",urgency).put("confidentiality",classification).put("dueDate",due.trim())
                    "assignment"->JSONObject().put("uid",who)
                    "forward"->JSONObject().put("targetOfficeId",dest)
                    "return"->JSONObject().put("note",note)
                    "case-attachments"->JSONObject().put("attachmentIds",JSONArray(selected))
                    "case-draft"->JSONObject().put("title",title).put("body",note).put("attachmentIds",JSONArray(selected)).apply{if(reviewer.isNotBlank())put("reviewerOffice",reviewer)}
                    else->JSONObject()
                }
                val route=when(command){"delete-attachment" -> "$base/attachments/" + part(requireNotNull(removing).getString("id")); "edit"->base;"request","respond","acknowledge"->"$base/case-followup";else->"$base/$command"}
                val file=supplement
                val result=if(command=="respond" && file!=null) kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO){
                    val http=connection(route)
                    try{http.setRequestProperty("Authorization","Bearer $token");CitizenApi.sendFile(http,ctx.contentResolver,file,body)
                        requireUploadSuccess(http, "تعذر إرسال الاستكمال")
                        JSONObject()
                    }finally{http.disconnect()}
                } else if (command == "delete-attachment") staffRequest(route, token, "DELETE")
                else staffRequest(route,token,if(command in setOf("edit","assignment","case-attachments"))"PUT" else "POST",body)
                when (command) {
                    "case-draft" -> open(result.getJSONObject("letter").getString("id"))
                    "assignment" -> {
                        follow = JSONObject(follow.toString()).put("assignment", result.optJSONObject("assignment"))
                        message = if (who.isBlank()) "أُلغي التكليف." else "تم حفظ التكليف."
                    }
                    else -> reload()
                }
                command=""
            } catch (e: Exception) {
                if (command == "respond" && e !is CancellationException &&
                    (e !is StaffError || e.status == 408 || e.status >= 500)) {
                    retryResponse = true
                }
                failed(e)
            } finally { busy=false }}
        }){Text("تأكيد")}
        TextButton(enabled=!busy,onClick={command=""}){Text("إلغاء")}
        }
        }
    }
    val reference=letter.optString("referenceNumber")
    if(reference.isNotBlank()){
        if (status == "sent" && !isCase) TextButton(enabled=!busy,onClick={scope.launch{try{
            val valid=staffRequest("/api/verify/"+part(reference)).optBoolean("isValid")
            message=if(valid)"تم التحقق من الوثيقة" else "تعذر التحقق من الوثيقة"
        }catch(e:Exception){failed(e)}}}){Text("التحقق الإلكتروني")}
        TextButton(onClick={printStaffLetter(ctx,letter,names)}){Text("طباعة المراسلة A4")}
    }
    if(message.isNotEmpty())Text(message)
}
