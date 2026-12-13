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
    val homeSections=listOfNotNull(data.optJSONObject("header"))+data.optJSONArray("sections").records()+listOfNotNull(data.optJSONObject("footer"))
    val entries=when(section){
        "homepage"->homeSections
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
            "homepage"->entry?.optJSONObject("text")
            "directory"->if(group=="offices")data.optJSONArray("officeProfiles").records().find{it.optString("id")==selected} else entry
            else->entry?.optJSONObject("draft")
        }?:JSONObject()
        val values=remember{mutableStateMapOf<String,String>()}
        val fields=when(section){
            "homepage"->obj.keys().asSequence().associateWith{mapOf("title" to "العنوان","description" to "الوصف","eyebrow" to "العنوان التمهيدي","brand" to "اسم البوابة","subtitle" to "العنوان الفرعي","linkLabel" to "نص الرابط","linkHref" to "وجهة الرابط")[it]?:it}
            "bulletins"->mapOf("title" to "العنوان","summary" to "الملخص","body" to "النص","issuer" to "الجهة المصدرة","deadline" to "الموعد")
            else->if(group=="articles") mapOf("title" to "العنوان","summary" to "الملخص","category" to "التصنيف","body" to "النص","issuer" to "الجهة المعلنة","deadline" to "الموعد") else if(group=="offices") mapOf("description" to "اختصاص المكتب","address" to "العنوان","phone" to "الهاتف","email" to "البريد","workingHours" to "ساعات العمل")
                else mapOf("category" to "التصنيف","title" to "اسم الخدمة","audience" to "الفئة المستهدفة","description" to "الوصف","requirements" to "المتطلبات","steps" to "الخطوات","fees" to "الرسوم","duration" to "المدة","coverage" to "التغطية")
        }
        val payload=JSONObject(obj.toString())
        fields.forEach{(field,label)->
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
        var mainImage by remember {mutableStateOf(entry?.optJSONObject("image"))}
        val items=remember {mutableStateListOf<JSONObject>().apply{addAll(entry?.optJSONArray("items").records())}}
        var visible by remember {mutableStateOf(entry?.optBoolean("visible",true) ?: true)}
        if(section=="homepage"){
            Row{Checkbox(visible,{visible=it});Text("إظهار القسم")}
            Text("صورة القسم")
            ContentImages(token,listOfNotNull(mainImage),1,null,busy||uploading,{uploading=it}){mainImage=it.firstOrNull()}
            items.forEachIndexed{index,item->
                mapOf("title" to "عنوان العنصر","description" to "وصف العنصر","href" to "وجهة الرابط").forEach{(field,label)->
                    OutlinedTextField(item.optString(field),{items[index]=JSONObject(items[index].toString()).put(field,it)},label={Text(label)})
                }
                ContentImages(token,listOfNotNull(item.optJSONObject("image")),1,null,busy||uploading,{uploading=it}){pictures->
                    items[index]=JSONObject(items[index].toString()).put("image",pictures.firstOrNull() ?: JSONObject.NULL)
                }
            }
        }else if(section=="bulletins" || group=="articles"){
            ContentImages(token,images,if(section=="bulletins")4 else 6,if(section=="bulletins")selected else null,busy||uploading,{uploading=it}){images=it}
            payload.put("images",JSONArray(images))
        }
        var reason by remember{mutableStateOf("")}
        if(section!="bulletins")OutlinedTextField(reason,{reason=it},label={Text("سبب التغيير")})
        when(section){
            "homepage"->Button(enabled=!busy&&!uploading&&reason.isNotBlank(),onClick={
                val home=JSONObject(data.toString())
                val target=(listOf(home.getJSONObject("header"))+home.getJSONArray("sections").records()+listOf(home.getJSONObject("footer"))).first{it.getString("id")==selected}
                target.put("visible",visible).put("text",payload).put("image",mainImage ?: JSONObject.NULL).put("items",JSONArray(items))
                save("/api/admin/content/homepage","PUT",home.put("reason",reason))
            }){Text("حفظ ونشر التعديلات")}
            "directory"->{
                if(group=="articles"){
                    var kind by remember {mutableStateOf(obj.optString("kind","news"))}
                    StaffChoice("نوع المحتوى",kind,listOf("news" to "خبر","announcement" to "إعلان","guide" to "دليل إرشادي")){kind=it}
                    payload.put("kind",kind)
                }
                var status by remember{mutableStateOf(obj.optString("status","draft"))}
                StaffChoice("حالة النشر",status,listOf("draft" to "مسودة","published" to "منشور","archived" to "مؤرشف")){status=it}
                Button(enabled=!busy&&!uploading&&reason.isNotBlank(),onClick={save("/api/admin/content/"+group,"PUT",payload.apply{if(selected.isNotEmpty())put("id",selected)}.put("status",status).put("revision",obj.optInt("revision")).put("reason",reason))}){Text("حفظ")}
            }
            else->{
                var kind by remember{mutableStateOf(obj.optString("kind","news"))}
                StaffChoice("النوع",kind,listOf("news" to "خبر","announcement" to "إعلان")){kind=it}
                listOf("draft" to "حفظ مسودة","publish" to "نشر","withdraw" to "سحب من النشر").forEach{(action,label)->
                    Button(enabled=!busy&&!uploading && (selected.isNotEmpty()||action!="withdraw"),onClick={
                        val body=JSONObject().put("action",action).put("draft",payload.put("kind",kind))
                        if(entry!=null)body.put("revision",entry.getInt("revision"))
                        save("/api/admin/bulletins"+if(selected.isBlank())"" else "/"+part(selected),if(selected.isBlank())"POST" else "PUT",body)
                    }){Text(label)}
                }
            }
        }
    }
}


