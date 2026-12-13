package org.abyan.correspondence

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import kotlinx.coroutines.CancellationException
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

@Composable
internal fun HomepageEditor(token: String, data: JSONObject, busy: Boolean, save: (String,String,JSONObject)->Unit) {
    val sections = remember(data) {
        mutableStateListOf<JSONObject>().apply {
            add(data.getJSONObject("header"))
            addAll(data.getJSONArray("sections").records())
            add(data.getJSONObject("footer"))
        }
    }
    var selected by remember { mutableStateOf("hero") }
    var uploading by remember { mutableStateOf(false) }
    var reason by remember { mutableStateOf("") }
    var preview by remember { mutableStateOf(false) }
    val enabled = !busy && !uploading
    val index = sections.indexOfFirst { it.getString("id") == selected }.coerceAtLeast(0)
    val section = sections[index]
    val id = section.getString("id")
    val text = section.getJSONObject("text")
    fun update(field: String, value: Any) {
        sections[index] = JSONObject(sections[index].toString()).put(field,value)
    }
    fun title(item: JSONObject): String {
        val fields = item.getJSONObject("text")
        return fields.optString("title").ifBlank { fields.optString("brand").ifBlank { item.getString("id") } }
    }
    StaffChoice("القسم",id,sections.map { it.getString("id") to title(it) }) { if (enabled) selected = it }
    if (index in 1 until sections.lastIndex) {
        Row {
            TextButton(enabled=enabled && index>1,onClick={sections.add(index-1,sections.removeAt(index))}) { Text("رفع القسم") }
            TextButton(enabled=enabled && index<sections.lastIndex-1,onClick={sections.add(index+1,sections.removeAt(index))}) { Text("خفض القسم") }
        }
    }
    key(id) {
        Row {
            Checkbox(section.optBoolean("visible",true), { update("visible",it) }, enabled=enabled)
            Text("إظهار القسم")
        }
        val labels = mapOf("title" to "العنوان","description" to "الوصف","eyebrow" to "العنوان التمهيدي",
            "brand" to "اسم البوابة","subtitle" to "العنوان الفرعي","linkLabel" to "نص الرابط","linkHref" to "وجهة الرابط",
            "note" to "ملاحظة","accent" to "تكملة العنوان","bottom" to "النص السفلي","scrollLabel" to "نص رابط الاكتشاف",
            "centerTitle" to "عنوان الرسم","centerText" to "وصف الرسم","utility" to "النص الرسمي العلوي",
            "badge" to "شارة النسخة","staff" to "دخول الموظفين","search" to "البحث","track" to "متابعة الطلب",
            "copyright" to "حقوق الصفحة","empty" to "رسالة عدم وجود محتوى")
        text.keys().forEach { field ->
            val limit = when(field) { "description" -> 3000; "linkHref" -> 300; else -> 600 }
            OutlinedTextField(text.optString(field), {
                update("text",JSONObject(text.toString()).put(field,it.take(limit)))
            }, Modifier.fillMaxWidth(), enabled=enabled, label={Text(labels[field] ?: field)})
        }
        Text("صورة القسم")
        ContentImages(token,listOfNotNull(section.optJSONObject("image")),1,null,!enabled,{uploading=it}) {
            update("image",it.firstOrNull() ?: JSONObject.NULL)
        }
        if (id in setOf("services","news","announcements")) {
            SourceCards(token,section,enabled) { update("sourceIds",JSONArray(it)) }
        } else {
            val items = section.optJSONArray("items").records()
            fun edit(position:Int,field:String,value:Any) {
                val rows = items.toMutableList()
                rows[position] = JSONObject(rows[position].toString()).put(field,value)
                update("items",JSONArray(rows))
            }
            items.forEachIndexed { pos,item ->
                key(item.getString("id")) {
                    HorizontalDivider()
                    Text("عنصر ${pos+1}")
                    mapOf("title" to "عنوان العنصر","description" to "وصف العنصر","href" to "الرابط الداخلي").forEach { (field,label) ->
                        OutlinedTextField(item.optString(field), {edit(pos,field,it.take(if(field=="description") 2000 else 300))},
                            Modifier.fillMaxWidth(),enabled=enabled,label={Text(label)})
                    }
                    ContentImages(token,listOfNotNull(item.optJSONObject("image")),1,null,!enabled,{uploading=it}) {
                        edit(pos,"image",it.firstOrNull() ?: JSONObject.NULL)
                    }
                    fun move(to:Int) = update("items",JSONArray(items.toMutableList().apply { add(to,removeAt(pos)) }))
                    Row {
                        TextButton(enabled=enabled && pos>0,onClick={move(pos-1)}) { Text("أعلى") }
                        TextButton(enabled=enabled && pos<items.lastIndex,onClick={move(pos+1)}) { Text("أسفل") }
                        TextButton(enabled=enabled,onClick={update("items",JSONArray(items-item))}) { Text("إزالة العنصر") }
                    }
                }
            }
            OutlinedButton(enabled=enabled && items.size<16,onClick={
                val item=JSONObject().put("id",UUID.randomUUID().toString()).put("title","عنصر جديد")
                    .put("description","").put("href","").put("image",JSONObject.NULL)
                update("items",JSONArray(items+item))
            }) { Text("إضافة عنصر") }
        }
    }
    TextButton(onClick={preview=!preview}) { Text(if(preview) "إغلاق المعاينة" else "معاينة الأقسام قبل النشر") }
    if(preview) sections.filter { it.optBoolean("visible",true) }.forEach { row ->
        GlassPanel {
            Text(title(row),style=MaterialTheme.typography.titleLarge)
            Text(row.getJSONObject("text").optString("description"))
            row.optJSONArray("items").records().forEach { Text(it.optString("title")+" · "+it.optString("description")) }
        }
    }
    OutlinedTextField(reason,{reason=it.take(1000)},label={Text("سبب التغيير")})
    Button(enabled=enabled && reason.isNotBlank(),onClick={
        val home=JSONObject(data.toString()).put("header",sections.first()).put("footer",sections.last())
            .put("sections",JSONArray(sections.drop(1).dropLast(1))).put("reason",reason)
        save("/api/admin/content/homepage","PUT",home)
    }) { Text(if(uploading) "جارٍ رفع الصورة…" else "حفظ ونشر جميع الأقسام") }
}

@Composable
private fun SourceCards(token:String,section:JSONObject,enabled:Boolean,change:(List<String>)->Unit) {
    var content by remember { mutableStateOf<JSONObject?>(null) }
    var error by remember { mutableStateOf("") }
    var retry by remember { mutableIntStateOf(0) }
    LaunchedEffect(token,retry) {
        try {
            error=""
            content=staffRequest("/api/admin/content",token)
        } catch(e:CancellationException) { throw e }
        catch(e:Exception) { error=staffMessage(e) }
    }
    if(error.isNotBlank()) TextButton(onClick={retry++}) { Text("$error · إعادة المحاولة") }
    val id=section.getString("id")
    val rows=if(id=="services") content?.optJSONArray("services").records() else
        content?.optJSONArray("articles").records().filter { (it.optString("kind")=="announcement") == (id=="announcements") }
    val ids=strings(section.optJSONArray("sourceIds")?.toString())
    if(ids.isEmpty()) Text("تُعرض أول ثلاث بطاقات منشورة تلقائيًا.")
    ids.forEachIndexed { index,source ->
        Text(rows.find { it.optString("id")==source }?.optString("title") ?: source)
        Row {
            TextButton(enabled=enabled && index>0,onClick={change(ids.toMutableList().apply { add(index-1,removeAt(index)) })}) { Text("أعلى") }
            TextButton(enabled=enabled,onClick={change(ids-source)}) { Text("إزالة الاختيار") }
        }
    }
    if(enabled && ids.size<12) StaffChoice("إضافة بطاقة","",rows.filter { it.getString("id") !in ids }.map {
        it.getString("id") to (it.optString("title")+ if(it.optString("status")=="published") " · منشور" else " · غير منشور")
    }) { change(ids+it) }
}
