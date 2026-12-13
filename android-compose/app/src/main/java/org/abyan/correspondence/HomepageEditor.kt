package org.abyan.correspondence

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.unit.dp
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

@Composable
internal fun HomepageEditor(token: String, data: JSONObject, busy: Boolean, save: (String,String,JSONObject)->Unit) {
    var saved by remember(data) { mutableStateOf(data) }
    var content by remember(token) { mutableStateOf<JSONObject?>(null) }
    var loadError by remember { mutableStateOf("") }
    var cardError by remember { mutableStateOf("") }
    var retry by remember { mutableIntStateOf(0) }
    var reloading by remember { mutableStateOf(false) }
    var confirmReload by remember { mutableStateOf(false) }
    var dirty by remember(saved) { mutableStateOf(false) }
    val scope=rememberCoroutineScope()
    val uri=LocalUriHandler.current
    LaunchedEffect(token,retry) {
        try {
            cardError=""
            content=staffRequest("/api/admin/content",token)
        } catch(e:CancellationException) { throw e }
        catch(e:Exception) { cardError=staffMessage(e) }
    }
    fun reload(){
        scope.launch {
            reloading=true
            loadError=""
            try {
                saved=staffRequest("/api/admin/content/homepage",token)
                retry++
            } catch(e:CancellationException) { throw e }
            catch(e:Exception) { loadError=staffMessage(e) }
            finally { reloading=false }
        }
    }
    val sections = remember(saved) {
        mutableStateListOf<JSONObject>().apply {
            add(saved.getJSONObject("header"))
            addAll(saved.getJSONArray("sections").records())
            add(saved.getJSONObject("footer"))
        }
    }
    var selected by remember { mutableStateOf("hero") }
    var uploading by remember { mutableStateOf(false) }
    var reason by remember(saved) { mutableStateOf("") }
    var preview by remember { mutableStateOf(false) }
    val enabled = !busy && !uploading && !reloading
    val index = sections.indexOfFirst { it.getString("id") == selected }.coerceAtLeast(0)
    val section = sections[index]
    val id = section.getString("id")
    val text = section.getJSONObject("text")
    fun update(field: String, value: Any) {
        dirty=true
        sections[index] = JSONObject(sections[index].toString()).put(field,value)
    }
    fun title(item: JSONObject): String {
        val fields = item.getJSONObject("text")
        return fields.optString("title").ifBlank { fields.optString("brand").ifBlank { item.getString("id") } }
    }
    val names=mapOf("header" to "ترويسة الصفحة","footer" to "تذييل الصفحة","hero" to "الافتتاحية","quick" to "الوصول السريع",
        "intro" to "التعريف بالبوابة","services" to "الخدمات","news" to "الأخبار","announcements" to "الإعلانات",
        "offices" to "المكاتب والمديريات","steps" to "خطوات تقديم الطلب","faq" to "الأسئلة الشائعة","cta" to "الروابط المساندة")
    Text(if(dirty)"توجد تغييرات غير منشورة" else "النسخة المحفوظة")
    TextButton(onClick={runCatching { uri.openUri("$ORIGIN/") }.onFailure { loadError="تعذر فتح البوابة" }}){Text("فتح الصفحة المنشورة")}
    OutlinedButton(enabled=enabled,onClick={if(dirty)confirmReload=true else reload()}){Text("تحميل النسخة المنشورة")}
    if(confirmReload)AlertDialog(onDismissRequest={confirmReload=false},title={Text("إلغاء التغييرات غير المحفوظة؟")},
        text={Text("سيتم استبدال التعديلات بالنسخة المنشورة.")},
        confirmButton={TextButton(enabled=enabled,onClick={confirmReload=false;reload()}){Text("إعادة التحميل")}},
        dismissButton={TextButton(onClick={confirmReload=false}){Text("إلغاء")}})
    if(loadError.isNotBlank())Text(loadError)
    if(cardError.isNotBlank())TextButton(onClick={retry++}){Text("$cardError · إعادة تحميل البطاقات")}
    StaffChoice("القسم",id,sections.map { it.getString("id") to ((names[it.getString("id")] ?: title(it)) + if(it.optBoolean("visible"))"" else " · مخفي") }) { if (enabled) selected = it }
    if (index in 1 until sections.lastIndex) {
        Row {
            TextButton(enabled=enabled && index>1,onClick={dirty=true;sections.add(index-1,sections.removeAt(index))}) { Text("رفع القسم") }
            TextButton(enabled=enabled && index<sections.lastIndex-1,onClick={dirty=true;sections.add(index+1,sections.removeAt(index))}) { Text("خفض القسم") }
        }
    }
    key(id) {
        Row {
            Checkbox(section.optBoolean("visible",true), { update("visible",it) }, enabled=enabled)
            Text("إظهار القسم")
        }
        if(!section.optBoolean("visible"))Text("ستُحفظ بيانات هذا القسم ولن تظهر للزوار.")
        if(id=="footer")Text("وصف العنصر هو عنوان مجموعة الروابط في التذييل.")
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
            SourceCards(content,section,enabled) { update("sourceIds",JSONArray(it)) }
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
    var phone by remember {mutableStateOf(true)}
    TextButton(onClick={preview=!preview}) { Text(if(preview) "إغلاق المعاينة" else "معاينة الأقسام قبل النشر") }
    if(preview) {
        Text("معاينة تقريبية للمحتوى قبل النشر")
        StaffChoice("العرض",if(phone)"phone" else "wide",listOf("phone" to "هاتف","wide" to "العرض المتاح")){phone=it=="phone"}
    }
    if(preview) sections.filter { it.optBoolean("visible",true) }.forEach { row ->
        Column(Modifier.widthIn(max=if(phone)390.dp else androidx.compose.ui.unit.Dp.Infinity)) {
        GlassPanel {
            row.optJSONObject("image")?.let { ContentPicture(token,it) }
            Text(title(row),style=MaterialTheme.typography.titleLarge)
            Text(row.getJSONObject("text").optString("description"))
            row.optJSONArray("items").records().forEach { item ->
                item.optJSONObject("image")?.let { ContentPicture(token,it) }
                Text(item.optString("title")+" · "+item.optString("description"))
            }
            if(row.optString("id") in setOf("services","news","announcements")){
                val rows=availableCards(content,row.getString("id")).filter { it.optString("status")=="published" }
                val ids=strings(row.optJSONArray("sourceIds")?.toString())
                val cards=if(ids.isEmpty())rows.take(3) else ids.mapNotNull { source -> rows.find { it.optString("id")==source } }
                if(content==null)Text("لم تُحمّل البطاقات بعد")
                else if(cards.isEmpty())Text(row.getJSONObject("text").optString("empty"))
                else cards.forEach { Text(it.optString("title")+" · "+it.optString("summary",it.optString("description"))) }
            }
        }
        }
    }
    val invalid=sections.firstOrNull { !validHomeSection(it) }
    if(invalid!=null)Text("راجع قسم ${names[invalid.optString("id")]} وأكمل العناوين وأوصاف الصور والروابط الداخلية التي تبدأ بـ /",color=MaterialTheme.colorScheme.error)
    OutlinedTextField(reason,{reason=it.take(1000)},label={Text("سبب التغيير")})
    Button(enabled=enabled && invalid==null && reason.isNotBlank(),onClick={
        val home=JSONObject(saved.toString()).put("header",sections.first()).put("footer",sections.last())
            .put("sections",JSONArray(sections.drop(1).dropLast(1))).put("reason",reason)
        save("/api/admin/content/homepage","PUT",home)
    }) { Text(if(uploading) "جارٍ رفع الصورة…" else "حفظ ونشر جميع الأقسام") }
}

private fun validHomeSection(section:JSONObject):Boolean {
    fun link(raw:String):Boolean {
        val value=raw.trim()
        return value.isEmpty() || (value.startsWith("/") && !value.startsWith("//") && value.none { it.isWhitespace() || it in "\\<>" })
    }
    fun described(item:JSONObject)=item.optJSONObject("image")?.optString("alt")?.isNotBlank() ?: true
    val fields=section.getJSONObject("text")
    return listOf("title","brand").all { !fields.has(it) || fields.optString(it).isNotBlank() } &&
        link(fields.optString("linkHref")) && described(section) && section.optJSONArray("items").records().all {
            it.optString("title").isNotBlank() && link(it.optString("href")) && described(it)
        }
}

private fun availableCards(content:JSONObject?,id:String):List<JSONObject> =
    if(id=="services") content?.optJSONArray("services").records() else
        content?.optJSONArray("articles").records().filter { (it.optString("kind")=="announcement") == (id=="announcements") }

@Composable
private fun SourceCards(content:JSONObject?,section:JSONObject,enabled:Boolean,change:(List<String>)->Unit) {
    val rows=availableCards(content,section.getString("id"))
    Text("البطاقات المعروضة وترتيبها · لن تظهر البطاقات غير المنشورة للزوار")
    val ids=strings(section.optJSONArray("sourceIds")?.toString())
    if(ids.isEmpty()) Text("تُعرض أول ثلاث بطاقات منشورة تلقائيًا.")
    ids.forEachIndexed { index,source ->
        Text(rows.find { it.optString("id")==source }?.optString("title") ?: source)
        Row {
            TextButton(enabled=enabled && index>0,onClick={change(ids.toMutableList().apply { add(index-1,removeAt(index)) })}) { Text("أعلى") }
            TextButton(enabled=enabled && index<ids.lastIndex,onClick={change(ids.toMutableList().apply { add(index+1,removeAt(index)) })}) { Text("أسفل") }
            TextButton(enabled=enabled,onClick={change(ids-source)}) { Text("إزالة الاختيار") }
        }
    }
    if(enabled && ids.size<12 && rows.any { it.optString("id") !in ids }) StaffChoice("إضافة بطاقة","",rows.filter { it.getString("id") !in ids }.map {
        it.getString("id") to (it.optString("title")+ if(it.optString("status")=="published") " · منشور" else " · غير منشور")
    }) { change(ids+it) }
}
