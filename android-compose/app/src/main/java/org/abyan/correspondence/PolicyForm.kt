package org.abyan.correspondence

import androidx.compose.material3.*
import androidx.compose.runtime.*
import org.json.JSONObject
import java.time.LocalDate

@Composable internal fun PolicyForm(section:String,data:JSONObject,busy:Boolean,save:(JSONObject)->Unit) {
    if(section=="delegation"){
        var uid by remember { mutableStateOf("") }
        var date by remember { mutableStateOf("") }
        data.optJSONObject("active")?.let {
            Text("المفوّض الحالي · "+it.optString("delegateName")+" · "+it.optString("expiresAt").take(10))
            TextButton(enabled=!busy,onClick={save(JSONObject().put("delegateUid",JSONObject.NULL))}){Text("إلغاء التفويض")}
        }
        StaffChoice("اختر موظفًا من مكتبك",uid,data.optJSONArray("candidates").records().map{it.getString("uid") to it.optString("displayName")}){uid=it}
        OutlinedTextField(date,{date=it},label={Text("تاريخ انتهاء التفويض YYYY-MM-DD")})
        Button(enabled=!busy && uid.isNotBlank() && runCatching{LocalDate.parse(date)}.isSuccess,
            onClick={save(JSONObject().put("delegateUid",uid).put("expiresAt",date+"T20:59:59.999Z"))}){Text("حفظ التفويض")}
    } else {
        val values=remember { mutableStateMapOf<String,String>() }
        val policy=data.optJSONObject("policy") ?: return
        val labels=mapOf("normal" to "عادي","confidential" to "سري","top_secret" to "سري للغاية")
        fun days(key:String)=values[key] ?: policy.optString(key)
        labels.forEach{(key,label)->OutlinedTextField(days(key),{values[key]=it},label={Text("$label · بالأيام")})}
        Button(enabled=!busy && labels.keys.all{(days(it).toIntOrNull() ?: 0) in 1..36500},onClick={
            val result=JSONObject()
            labels.keys.forEach{result.put(it,days(it).toInt())}
            save(JSONObject().put("policy",result))
        }){Text("حفظ مدد الاحتفاظ")}
    }
}
