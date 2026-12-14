package org.abyan.correspondence

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import org.json.JSONArray
import org.json.JSONObject

private fun publication(entry:JSONObject):String {
    val live = entry.optJSONObject("published")
    return when {
        live != null && live.optInt("revision") != entry.optInt("revision") -> "منشور مع تعديلات غير منشورة"
        live != null || entry.optString("status") == "published" -> "منشور"
        entry.optString("status") == "archived" -> "مؤرشف"
        else -> "مسودة"
    }
}

@Composable internal fun StaffContent(token:String,section:String,data:JSONObject,offices:List<JSONObject>,busy:Boolean,save:(String,String,JSONObject)->Unit){
    if (section == "homepage") {
        HomepageEditor(token, data, busy, save)
        return
    }
    val bulletin = section == "bulletins"
    var group by remember { mutableStateOf(if (bulletin) "bulletins" else "services") }
    var selected by remember(group){mutableStateOf("")}
    var uploading by remember { mutableStateOf(false) }
    val enabled = !busy && !uploading
    val entries=when(group){
        "offices" -> offices
        "bulletins" -> data.optJSONArray("entries").records()
        else -> data.optJSONArray("services").records()
    }
    val profiles=data.optJSONArray("officeProfiles").records().associateBy { it.optString("id") }
    if(!bulletin)StaffChoice("القسم",group,listOf("services" to "الخدمات","offices" to "المكاتب")){if(enabled)group=it}
    val options=entries.map{
        val id=it.getString("id")
        val title=it.optJSONObject("draft")?.optString("title").orEmpty().ifBlank{it.optString("title",it.optString("nameAr",id))}
        val current=if(group=="offices") profiles[id] else it
        id to (title+" · "+(current?.let(::publication) ?: "بلا بيانات"))
    }
    StaffChoice("اختر عنصرًا",selected,if(bulletin)listOf("" to "مادة جديدة")+options else options){if(enabled)selected=it}
    if(selected.isBlank() && !bulletin)return
    key(selected,group){
        val entry=entries.find{it.optString("id")==selected}
        val obj=when(group){
            "offices" -> profiles[selected]
            "bulletins" -> entry?.optJSONObject("draft")
            else -> entry
        }?:JSONObject()
        // Keep the draft controls stable when the preview subtree is inserted or removed.
        var reason by remember(group, selected) { mutableStateOf("") }
        var status by remember(group, selected) { mutableStateOf(obj.optString("status","draft")) }
        val values=remember{mutableStateMapOf<String,String>()}
        val fields=when(group){
            "bulletins"->mapOf("title" to "العنوان","summary" to "الملخص","body" to "النص","issuer" to "الجهة المصدرة","deadline" to "الموعد")
            "offices"->mapOf("description" to "اختصاص المكتب","address" to "العنوان","phone" to "الهاتف","email" to "البريد","workingHours" to "ساعات العمل")
            else->mapOf("category" to "التصنيف","title" to "اسم الخدمة","audience" to "الفئة المستهدفة","description" to "الوصف","requirements" to "المتطلبات","steps" to "الخطوات","fees" to "الرسوم","duration" to "المدة","coverage" to "التغطية")
        }
        val payload=JSONObject()
        var kind by remember { mutableStateOf(obj.optString("kind","news")) }
        if (bulletin) {
            StaffChoice("نوع المحتوى", kind, listOf("news" to "خبر", "announcement" to "إعلان")) { if(enabled)kind=it }
            payload.put("kind",kind)
        }
        val limits=when(group){
            "bulletins" -> mapOf("title" to 160,"summary" to 500,"issuer" to 150,"deadline" to 10)
            "offices" -> mapOf("description" to 5000,"address" to 500,"phone" to 80,"email" to 254,"workingHours" to 500)
            else -> mapOf("title" to 180,"category" to 80,"audience" to 200,"description" to 3000,"fees" to 1000,"duration" to 1000,"coverage" to 1000)
        }
        var invalid=false
        fields.forEach{(field,label)->
            if (field in setOf("issuer","deadline") && kind != "announcement") return@forEach
            val array=field in setOf("body","requirements","steps")
            val list=obj.optJSONArray(field)
            val initial=if(array && list!=null)(0 until list.length()).joinToString("\n"){list.getString(it)} else obj.optString(field)
            val value=values[field]?:initial
            val lines=if(array)value.lines().map { it.trim() }.filter{it.isNotBlank()} else emptyList()
            val required=field in setOf("title","summary","body","description","category","audience","fees","duration","coverage")
            val issue=when{
                required && value.isBlank() -> "حقل مطلوب"
                field=="body" && (lines.size>50 || lines.any{it.length>4000} || lines.joinToString("\n").length>20000) -> "حتى 50 فقرة، 4000 حرف للفقرة و20000 للنص"
                array && field!="body" && (lines.size>40 || lines.any{it.length>500}) -> "حتى 40 سطرًا، 500 حرف لكل سطر"
                field=="email" && value.isNotBlank() && !Regex("""\S+@\S+\.\S+""").matches(value.trim()) -> "أدخل بريدًا صحيحًا"
                field=="deadline" && value.isNotBlank() && (value.length!=10 || runCatching { java.time.LocalDate.parse(value) }.isFailure) -> "أدخل موعدًا صحيحًا بصيغة YYYY-MM-DD"
                value.length>(limits[field]?:Int.MAX_VALUE) -> "الحد الأقصى ${limits[field]} حرفًا"
                else -> ""
            }
            if(issue.isNotEmpty())invalid=true
            OutlinedTextField(value,{values[field]=it},enabled=enabled,isError=issue.isNotEmpty() && value.isNotEmpty(),
                label={Text(if(required)"$label *" else label)},modifier=Modifier.fillMaxWidth())
            if(issue.isNotEmpty() && value.isNotEmpty())Text(issue,color=MaterialTheme.colorScheme.error)
            else if(array)Text(if(field=="body")"كل فقرة في سطر مستقل" else "كل عنصر في سطر مستقل")
            payload.put(field,if(array)JSONArray(lines)else value.trim())
        }
        if(group=="services"){
            var office by remember {mutableStateOf(obj.optString("officeId"))}
            if(selected!="complaints") StaffChoice("الجهة المسؤولة",office,listOf("" to "قيد اعتماد الجهة")+offices.map{it.getString("id") to it.optString("nameAr")}){if(enabled)office=it}
            else Text("جهة الشكاوى ثابتة ولا يمكن تعديلها هنا")
            payload.put("officeId",office)
        }
        var images by remember {mutableStateOf(obj.optJSONArray("images").records())}
        if (bulletin) {
            ContentImages(token,images,4,selected,!enabled,{uploading=it}){images=it}
            payload.put("images",JSONArray(images))
        }
        var preview by remember { mutableStateOf(false) }
        TextButton(onClick = { preview = !preview }) { Text(if (preview) "إغلاق المعاينة" else "معاينة قبل الحفظ") }
        if (preview) GlassPanel {
            Text("معاينة محلية — لم تُحفظ بعد")
            fields.forEach { (field, label) ->
                val lines = payload.optJSONArray(field)
                val text = if (lines == null) payload.optString(field) else (0 until lines.length()).joinToString("\n") { lines.getString(it) }
                if (text.isNotBlank()) Text("$label · $text")
            }
            if(group=="services")Text(offices.find{it.optString("id")==payload.optString("officeId")}?.optString("nameAr") ?: "قيد اعتماد الجهة")
            if(bulletin)images.forEach { ContentPicture(token,it,selected) }
        }
        val described = images.all { it.optString("alt").isNotBlank() }
        if (!described) Text("أضف وصفًا لكل صورة.")
        val ready = enabled && described && !invalid
        if(!bulletin){

            OutlinedTextField(reason,{reason=it.take(1000)},enabled=enabled,label={Text("سبب التغيير *")})

            StaffChoice("حالة النشر",status,listOf("draft" to "مسودة","published" to "منشور","archived" to "مؤرشف")){if(enabled)status=it}
            Button(enabled=ready && reason.isNotBlank(),onClick={save("/api/admin/content/"+group,"PUT",payload.put("id",selected).put("status",status).put("revision",obj.optInt("revision")).put("reason",reason))}){Text("حفظ المحتوى")}
        }else{
            fun submit(action:String){
                val body=JSONObject().put("action",action)
                if(action!="withdraw")body.put("draft",payload)
                if(entry!=null)body.put("revision",entry.getInt("revision"))
                save("/api/admin/bulletins"+if(selected.isBlank())"" else "/"+part(selected),if(selected.isBlank())"POST" else "PUT",body)
            }
            Button(enabled=ready,onClick={submit("draft")}){Text("حفظ مسودة")}
            Button(enabled=ready,onClick={submit("publish")}){Text("نشر")}
            if(entry?.optJSONObject("published")!=null){
                var confirm by remember{mutableStateOf(false)}
                OutlinedButton(enabled=enabled,onClick={confirm=true}){Text("سحب من النشر")}
                if(confirm)AlertDialog(onDismissRequest={confirm=false},title={Text("سحب المادة المنشورة؟")},
                    text={Text("ستختفي المادة من البوابة وتبقى المسودة المحفوظة. لن تُحفظ تعديلات هذا النموذج.")},
                    confirmButton={TextButton(enabled=enabled,onClick={confirm=false;submit("withdraw")}){Text("سحب")}},
                    dismissButton={TextButton(onClick={confirm=false}){Text("إلغاء")}})
            }
        }
    }
}
