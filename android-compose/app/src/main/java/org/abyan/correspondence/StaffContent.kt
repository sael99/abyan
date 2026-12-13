package org.abyan.correspondence

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import org.json.JSONArray
import org.json.JSONObject

@Composable internal fun StaffContent(token:String,section:String,data:JSONObject,offices:List<JSONObject>,busy:Boolean,save:(String,String,JSONObject)->Unit){
    var group by remember { mutableStateOf("services") }
    var selected by remember(group){mutableStateOf("")}
    if (section == "homepage") {
        HomepageEditor(token, data, busy, save)
        return
    }
    val entries=when(section){
        "directory"->if(group=="offices")offices else data.optJSONArray(group).records()
        else->data.optJSONArray("entries").records()
    }
    if(section=="directory")StaffChoice("القسم",group,listOf("services" to "الخدمات","offices" to "المكاتب","articles" to "أخبار وأدلة البوابة")){group=it}
    val options=entries.map{
        val title=it.optJSONObject("text")?.optString("title").orEmpty().ifBlank{it.optJSONObject("draft")?.optString("title").orEmpty()}.ifBlank{it.optString("title",it.optString("nameAr",it.optString("id")))}
        it.getString("id") to title
    }
    StaffChoice("اختر عنصرًا",selected,if(section=="bulletins" || group=="articles")listOf("" to "مادة جديدة")+options else options){selected=it}
    if(selected.isBlank() && section!="bulletins" && group!="articles")return
    key(selected,group){
        val entry=entries.find{it.optString("id")==selected}
        val obj=when(section){
            "directory"->if(group=="offices")data.optJSONArray("officeProfiles").records().find{it.optString("id")==selected} else entry
            else->entry?.optJSONObject("draft")
        }?:JSONObject()
        val values=remember{mutableStateMapOf<String,String>()}
        val fields=when(section){
            "bulletins"->mapOf("title" to "العنوان","summary" to "الملخص","body" to "النص","issuer" to "الجهة المصدرة","deadline" to "الموعد")
            else->if(group=="articles") mapOf("title" to "العنوان","summary" to "الملخص","category" to "التصنيف","body" to "النص","issuer" to "الجهة المعلنة","deadline" to "الموعد") else if(group=="offices") mapOf("description" to "اختصاص المكتب","address" to "العنوان","phone" to "الهاتف","email" to "البريد","workingHours" to "ساعات العمل")
                else mapOf("category" to "التصنيف","title" to "اسم الخدمة","audience" to "الفئة المستهدفة","description" to "الوصف","requirements" to "المتطلبات","steps" to "الخطوات","fees" to "الرسوم","duration" to "المدة","coverage" to "التغطية")
        }
        val payload=JSONObject()
        var kind by remember { mutableStateOf(obj.optString("kind","news")) }
        if (section == "bulletins" || group == "articles") {
            val kinds = listOf("news" to "خبر", "announcement" to "إعلان")
            StaffChoice("نوع المحتوى", kind, if (section == "bulletins") kinds else kinds + ("guide" to "دليل إرشادي")) { kind = it }
            payload.put("kind",kind)
        }
        fields.forEach{(field,label)->
            if (field in setOf("issuer","deadline") && kind != "announcement") return@forEach
            val array=field in setOf("body","requirements","steps")
            val list=obj.optJSONArray(field)
            val initial=if(array && list!=null)(0 until list.length()).joinToString("\n"){list.getString(it)} else obj.optString(field)
            val value=values[field]?:initial
            OutlinedTextField(value,{values[field]=it},label={Text(label)},modifier=Modifier.fillMaxWidth())
            payload.put(field,if(array)JSONArray(value.lines().filter{it.isNotBlank()})else value)
        }
        if(section=="directory" && group=="services"){
            var office by remember {mutableStateOf(obj.optString("officeId"))}
            if(selected!="complaints") StaffChoice("الجهة المسؤولة",office,listOf("" to "قيد اعتماد الجهة")+offices.map{it.getString("id") to it.optString("nameAr")}){office=it}
            payload.put("officeId",office)
        }
        var uploading by remember { mutableStateOf(false) }
        var images by remember {mutableStateOf(obj.optJSONArray("images").records())}
        if (section=="bulletins" || group=="articles") {
            ContentImages(token,images,if(section=="bulletins")4 else 6,if(section=="bulletins")selected else null,busy||uploading,{uploading=it}){images=it}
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
        }
        val described = images.all { it.optString("alt").isNotBlank() }
        val deadline = payload.optString("deadline")
        val dateValid = deadline.isBlank() || runCatching { java.time.LocalDate.parse(deadline) }.isSuccess
        if (!described) Text("أضف وصفًا لكل صورة.")
        if (!dateValid) Text("أدخل الموعد بصيغة YYYY-MM-DD.")
        val ready = !busy && !uploading && described && dateValid
        var reason by remember{mutableStateOf("")}
        if(section!="bulletins")OutlinedTextField(reason,{reason=it},label={Text("سبب التغيير")})
        when(section){
            "directory"->{
                var status by remember{mutableStateOf(obj.optString("status","draft"))}
                StaffChoice("حالة النشر",status,listOf("draft" to "مسودة","published" to "منشور","archived" to "مؤرشف")){status=it}
                Button(enabled=ready && reason.trim().length in 1..1000,onClick={save("/api/admin/content/"+group,"PUT",payload.apply{if(selected.isNotEmpty())put("id",selected)}.put("status",status).put("revision",obj.optInt("revision")).put("reason",reason))}){Text("حفظ")}
            }
            else->{
                listOf("draft" to "حفظ مسودة","publish" to "نشر","withdraw" to "سحب من النشر").forEach{(action,label)->
                    if (action == "withdraw" && entry?.optJSONObject("published") == null) return@forEach
                    Button(enabled=ready && payload.optString("title").trim().length in 1..160 &&
                        payload.optString("summary").trim().length in 1..500 && payload.getJSONArray("body").length() in 1..50,onClick={
                        val body=JSONObject().put("action",action).put("draft",payload.put("kind",kind))
                        if(entry!=null)body.put("revision",entry.getInt("revision"))
                        save("/api/admin/bulletins"+if(selected.isBlank())"" else "/"+part(selected),if(selected.isBlank())"POST" else "PUT",body)
                    }){Text(label)}
                }
            }
        }
    }
}


