package org.abyan.correspondence
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.selection.toggleable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import org.json.JSONObject
import java.time.*

@Composable internal fun archiveFilters(rows:List<JSONObject>,offices:List<JSONObject>):List<JSONObject>{
    var office by remember {mutableStateOf("")}
    var template by remember {mutableStateOf("")}
    var privacy by remember {mutableStateOf("")}
    var date by remember {mutableStateOf("")}
    var review by remember {mutableStateOf(false)}
    StaffChoice("المكتب",office,listOf("" to "جميع المكاتب المتاحة")+offices.map{it.optString("id") to it.optString("nameAr")}){office=it}
    StaffChoice("نوع المعاملة",template,listOf("" to "جميع الأنواع","paper_intake" to "وارد ورقي","financial_opinion" to "طلب إفادة مالية","plan_approval" to "طلب اعتماد خطة","implementation_followup" to "متابعة تنفيذ توجيه")){template=it}
    StaffChoice("السرية",privacy,listOf("" to "جميع الدرجات","normal" to "عادي","confidential" to "سري","top_secret" to "سري للغاية")){privacy=it}
    val start=remember(date) {
        runCatching { LocalDate.parse(date).atStartOfDay().toInstant(ZoneOffset.ofHours(3)) }.getOrNull()
    }
    val invalidDate=date.isNotBlank() && start==null
    OutlinedTextField(date,{value -> date=value.trim().map { ch -> ch.digitToIntOrNull()?.digitToChar() ?: ch }.joinToString("")},
        Modifier.fillMaxWidth(),singleLine=true,isError=invalidDate,label={Text("أُغلقت ابتداءً من (YYYY-MM-DD)")})
    if(invalidDate)Text("أدخل تاريخًا صحيحًا مثل 2026-03-15",color=MaterialTheme.colorScheme.error)
    Row(Modifier.fillMaxWidth().toggleable(value=review,role=Role.Checkbox,onValueChange={review=it}),
        verticalAlignment=Alignment.CenterVertically){
        Checkbox(review,null)
        Text("ملفات تستحق مراجعة الاحتفاظ")
    }
    if (office.isNotEmpty() || template.isNotEmpty() || privacy.isNotEmpty() || date.isNotEmpty() || review) {
        TextButton(onClick={office="";template="";privacy="";date="";review=false}) { Text("مسح مرشحات الأرشيف") }
    }
    val now=Instant.now()
    fun instant(row:JSONObject,key:String)=runCatching{Instant.parse(row.optString(key))}.getOrNull()
    val result=rows.filter{r->
        (office.isEmpty() || r.optString("officeId")==office) && (template.isEmpty() || r.optString("template")==template) &&
        (privacy.isEmpty() || r.optString("confidentiality")==privacy) &&
        (date.isBlank() || start!=null && instant(r,"closedAt")?.isBefore(start)==false) &&
        (!review || instant(r,"retentionReviewAt")?.isAfter(now)==false)
    }
    Text("عدد الملفات المؤرشفة · "+result.size)
    val durations=result.mapNotNull{r->instant(r,"openedAt")?.let{a->instant(r,"closedAt")?.let{b->Duration.between(a,b).toMillis()/86400000.0}}}
    if(durations.isNotEmpty())Text("متوسط الإنجاز · %.1f يوم".format(durations.average()))
    val measured=result.filter{it.optJSONArray("stages").records().isNotEmpty()}
    if(measured.isNotEmpty()){
        val timely=measured.count{it.optJSONArray("stages").records().all{s->val deadline=instant(s,"deadline");deadline!=null && instant(s,"completedAt")?.isAfter(deadline)==false}}
        Text("ضمن المهل %.0f٪ · استكمال البيانات %.0f٪ · %d معاملات مقاسة".format(100.0*timely/measured.size,100.0*measured.count{it.optInt("clarificationCount")>0}/measured.size,measured.size))
    }
    return result
}
