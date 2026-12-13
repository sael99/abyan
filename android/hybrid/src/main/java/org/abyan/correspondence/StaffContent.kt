package org.abyan.correspondence

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import org.json.JSONArray
import org.json.JSONObject

@Composable internal fun StaffContent(section:String,data:JSONObject,offices:List<JSONObject>,busy:Boolean,save:(String,String,JSONObject)->Unit){
    var group by remember { mutableStateOf("services") }
    var selected by remember(group){mutableStateOf("")}
    val homeSections=listOfNotNull(data.optJSONObject("header"))+data.optJSONArray("sections").records()+listOfNotNull(data.optJSONObject("footer"))
    val entries=when(section){
        "homepage"->homeSections
        "directory"->if(group=="services")data.optJSONArray("services").records() else offices
        else->data.optJSONArray("entries").records()
    }
    if(section=="directory")StaffChoice("القسم",group,listOf("services" to "الخدمات","offices" to "المكاتب")){group=it}
    val options=entries.map{
        val title=it.optJSONObject("text")?.optString("title").orEmpty().ifBlank{it.optJSONObject("draft")?.optString("title").orEmpty()}.ifBlank{it.optString("title",it.optString("nameAr",it.optString("id")))}
        it.getString("id") to title
    }
    StaffChoice("اختر عنصرًا",selected,if(section=="bulletins")listOf("" to "مادة جديدة")+options else options){selected=it}
    if(selected.isBlank() && section!="bulletins")return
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
            else->if(group=="offices") mapOf("description" to "اختصاص المكتب","address" to "العنوان","phone" to "الهاتف","email" to "البريد","workingHours" to "ساعات العمل")
                else mapOf("title" to "اسم الخدمة","audience" to "الفئة المستهدفة","description" to "الوصف","requirements" to "المتطلبات","steps" to "الخطوات","fees" to "الرسوم","duration" to "المدة","coverage" to "التغطية")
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
        var reason by remember{mutableStateOf("")}
        if(section!="bulletins")OutlinedTextField(reason,{reason=it},label={Text("سبب التغيير")})
        when(section){
            "homepage"->Button(enabled=!busy&&reason.isNotBlank(),onClick={
                val home=JSONObject(data.toString())
                val target=(listOf(home.getJSONObject("header"))+home.getJSONArray("sections").records()+listOf(home.getJSONObject("footer"))).first{it.getString("id")==selected}
                target.put("text",payload)
                save("/api/admin/content/homepage","PUT",home.put("reason",reason))
            }){Text("حفظ ونشر التعديلات")}
            "directory"->{
                var status by remember{mutableStateOf(obj.optString("status","draft"))}
                StaffChoice("حالة النشر",status,listOf("draft" to "مسودة","published" to "منشور","archived" to "مؤرشف")){status=it}
                Button(enabled=!busy&&reason.isNotBlank(),onClick={save("/api/admin/content/"+group,"PUT",payload.put("id",selected).put("status",status).put("revision",obj.optInt("revision")).put("reason",reason))}){Text("حفظ")}
            }
            else->{
                var kind by remember{mutableStateOf(obj.optString("kind","news"))}
                StaffChoice("النوع",kind,listOf("news" to "خبر","announcement" to "إعلان")){kind=it}
                listOf("draft" to "حفظ مسودة","publish" to "نشر","withdraw" to "سحب من النشر").forEach{(action,label)->
                    Button(enabled=!busy && (selected.isNotEmpty()||action!="withdraw"),onClick={
                        val body=JSONObject().put("action",action).put("draft",payload.put("kind",kind).put("images",obj.optJSONArray("images")?:JSONArray()))
                        if(entry!=null)body.put("revision",entry.getInt("revision"))
                        save("/api/admin/bulletins"+if(selected.isBlank())"" else "/"+part(selected),if(selected.isBlank())"POST" else "PUT",body)
                    }){Text(label)}
                }
            }
        }
    }
}
