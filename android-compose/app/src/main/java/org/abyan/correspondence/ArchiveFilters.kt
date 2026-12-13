package org.abyan.correspondence
import androidx.compose.material3.*
import androidx.compose.runtime.*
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
    OutlinedTextField(date,{date=it},label={Text("أُغلقت ابتداءً من (YYYY-MM-DD)")})
    val start=runCatching{LocalDate.parse(date).atStartOfDay().toInstant(ZoneOffset.ofHours(3))}.getOrNull()
    if(date.isNotBlank() && start==null)Text("أدخل تاريخًا صحيحًا")
    androidx.compose.foundation.layout.Row{Checkbox(review,{review=it});Text("ملفات تستحق مراجعة الاحتفاظ")}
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
        Text("ضمن المهل %.0f٪ · استكمال البيانات %.0f٪".format(100.0*timely/measured.size,100.0*measured.count{it.optInt("clarificationCount")>0}/measured.size))
    }
    return result
}
