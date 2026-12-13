package org.abyan.correspondence

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import org.json.JSONObject

@Composable internal fun PolicyForm(section:String,data:JSONObject,busy:Boolean,save:(JSONObject)->Unit) {
    if(section=="delegation"){
        var uid by remember(data) { mutableStateOf("") }
        var date by remember(data) { mutableStateOf("") }
        var expired by remember(data) { mutableStateOf(false) }
        val candidates = data.optJSONArray("candidates").records().map {
            it.getString("uid") to it.optString("displayName")
        }
        data.optJSONObject("active")?.let {
            Text("المفوّض الحالي · "+it.optString("delegateName")+" · حتى "+delegationDay(it.optString("expiresAt")))
            TextButton(enabled=!busy,onClick={save(JSONObject().put("delegateUid",JSONObject.NULL))}){Text("إلغاء التفويض")}
        }
        if (candidates.isEmpty()) {
            Text("لا يوجد موظف مراسلات نشط متاح للتفويض في مكتبك.")
            return
        }
        StaffChoice("اختر موظفًا من مكتبك",uid,candidates){if (!busy) uid=it}
        val invalid = expired || (date.isNotEmpty() && delegationExpiry(date) == null)
        OutlinedTextField(date,{date=it; expired=false},Modifier.fillMaxWidth(),enabled=!busy,
            singleLine=true,isError=invalid,label={Text("آخر يوم للتفويض (YYYY-MM-DD)")})
        if (invalid) Text("أدخل تاريخ اليوم أو يومًا لاحقًا بصيغة YYYY-MM-DD.",color=MaterialTheme.colorScheme.error)
        Text("ينتهي التفويض بنهاية اليوم المحدد بتوقيت عدن.")
        Button(enabled=!busy && candidates.any { it.first == uid && uid.isNotBlank() } && date.isNotBlank() && !invalid,
            onClick={
                val expiry = delegationExpiry(date)
                if (expiry == null) expired = true
                else save(JSONObject().put("delegateUid",uid).put("expiresAt",expiry))
            }){Text("حفظ التفويض")}
    } else {
        val values=remember(data) { mutableStateMapOf<String,String>() }
        val policy=data.optJSONObject("policy") ?: return
        val labels=mapOf("normal" to "عادي","confidential" to "سري","top_secret" to "سري للغاية")
        fun days(key:String)=values[key] ?: if (policy.isNull(key)) "" else policy.optString(key)
        fun invalid(key:String)=days(key).isNotBlank() && retentionDays(days(key)) == null
        Text("تبدأ المدة عند الأرشفة. اترك الحقل فارغًا لإلغاء موعد المراجعة لهذا التصنيف.")
        labels.forEach{(key,label)->
            OutlinedTextField(days(key),{values[key]=it},Modifier.fillMaxWidth(),enabled=!busy,
                singleLine=true,isError=invalid(key),label={Text("$label · بالأيام")})
            if (invalid(key)) Text("أدخل عددًا صحيحًا من 1 إلى 36500.", color=MaterialTheme.colorScheme.error)
        }
        Button(enabled=!busy && labels.keys.none { invalid(it) },onClick={
            val result=JSONObject()
            labels.keys.forEach{key->retentionDays(days(key))?.let { result.put(key,it) }}
            save(JSONObject().put("policy",result))
        }){Text("حفظ مدد الاحتفاظ")}
    }
}
