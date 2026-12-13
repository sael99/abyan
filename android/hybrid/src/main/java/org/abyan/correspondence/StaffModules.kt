package org.abyan.correspondence

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.json.JSONObject
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

internal fun StaffSections(user:JSONObject)=buildMap<String,String>{
    if(user.optString("role")!="reader"){
        if(user.optString("officeId")!="governor_finance")put("new","تحرير مراسلة جديدة")
        put("work","مطلوب مني")
        put("citizen","طلبات المواطنين")
    }
    put("cases","أرشيف المعاملات الإلكترونية")
    put("analytics","المؤشرات والتقارير")
    if(user.optString("role")=="manager"||user.optBoolean("canManageAccounts")) put("audit","سجل التدقيق")
    if(user.optBoolean("canManageAccounts")){
        put("homepage","تحرير الصفحة الرئيسية");put("directory","دليل الخدمات والجهات");put("bulletins","الأخبار والإعلانات")
        put("accounts","إدارة الحسابات")
        put("offices","إدارة المكاتب والفروع")
        put("settings","الإعدادات التقنية")
    }
}

@Composable internal fun StaffModule(section:String,token:String,user:JSONObject,open:(String)->Unit,expired:()->Unit){
    var data by remember(section){mutableStateOf<JSONObject?>(null)}
    var offices by remember(section){mutableStateOf(emptyList<JSONObject>())}
    var version by remember(section){mutableIntStateOf(0)}
    var error by remember(section){mutableStateOf("")}
    var notice by remember(section){mutableStateOf("")}
    var busy by remember(section){mutableStateOf(false)}
    var citizenRef by remember(section){mutableStateOf("")}
    val scope=rememberCoroutineScope()
    val path=when(section){
        "work"->"/api/work-items"
        "citizen"->"/api/citizen/requests"
        "cases"->"/api/case-archive"
        "analytics"->"/api/analytics"
        "audit"->"/api/audit-events"
        "accounts"->"/api/admin/accounts"
        "homepage"->"/api/admin/content/homepage"
        "directory"->"/api/admin/content"
        "bulletins"->"/api/admin/bulletins"
        "settings"->"/api/admin/settings"
        else->"/api/offices"
    }
    fun failed(e:Exception){if(e is CancellationException)throw e;if(e is StaffError&&e.status==401)expired() else error=staffMessage(e)}
    LaunchedEffect(section,version){
        error=""
        try{
            val response=staffRequest(path,token)
            offices=when(section){
                "new","offices"->response.optJSONArray("offices").records()
                "accounts","directory"->staffRequest("/api/offices",token).optJSONArray("offices").records()
                else->emptyList()
            }
            data=response
        }catch(e:Exception){failed(e)}
    }
    fun save(url:String,method:String,body:JSONObject){
        if(busy)return
        busy=true;error=""
        scope.launch{try{
            val result=staffRequest(url,token,method,body)
            if(section=="new")open(result.getJSONObject("letter").getString("id")) else {notice="تم الحفظ";version++}
        }catch(e:Exception){failed(e)}finally{busy=false}}
    }
    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(8.dp)){
        Text(StaffSections(user)[section].orEmpty(),style=MaterialTheme.typography.headlineSmall)
        if(error.isNotBlank()){Text(error);TextButton(onClick={version++}){Text("تحديث")}}
        if(notice.isNotEmpty())Text(notice)
        val result=data
        if(result==null && error.isBlank()) CircularProgressIndicator()
        if(result!=null) when(section){
            "homepage","directory","bulletins" -> key(section,version){StaffContent(section,result,offices,busy){url,method,body->save(url,method,body)}}
            "analytics"->{
                val a=result.getJSONObject("analytics")
                mapOf("totalLetters" to "إجمالي المراسلات","inboxCount" to "الوارد","outboxCount" to "الصادر","archivedCount" to "المؤرشف","urgentCount" to "العاجل").forEach{(key,label)-> Text("$label · "+a.optInt(key))}
                a.optJSONArray("officeBreakdown").records().forEach{Text(it.optString("name")+" · "+it.optInt("count"))}
            }
            "work","cases","citizen","audit"->if(section=="citizen" && citizenRef.isNotEmpty()){
                StaffCitizen(token,user,citizenRef,{citizenRef="";version++},expired)
            }else{
                val field=mapOf("work" to "items","cases" to "cases","citizen" to "items","audit" to "events").getValue(section)
                val rows=result.optJSONArray(field).records()
                if(rows.isEmpty())Text("لا توجد سجلات.")
                rows.forEach{row->GlassPanel{Column{
                    when(section){
                        "audit"->{Text(row.optString("details"));Text(row.optString("performedByName")+" · "+row.optString("letterReference"))}
                        "work"->TextButton(onClick={open(row.getString("letterId"))}){Text(row.optString("title")+" · "+row.optString("referenceNumber"))}
                        "cases"->{Text(row.optString("title"));row.optJSONArray("documents").records().forEach{doc->TextButton(enabled=!busy,onClick={scope.launch{try{val id=doc.getString("id");staffRequest("/api/letters/"+part(id)+"/archive-view",token,"POST",JSONObject());open(id)}catch(e:Exception){failed(e)}}}){Text(doc.optString("title"))}}}
                        else->TextButton(onClick={citizenRef=row.getString("reference")}){Text(row.optString("reference")+" · "+row.optString("subject"))}
                    }
                }}}
            }
            else->key(section,version){StaffEditor(section,user,result,offices,busy){url,method,body->save(url,method,body)}}
        }
    }
}

@Composable private fun StaffEditor(section:String,user:JSONObject,data:JSONObject,offices:List<JSONObject>,busy:Boolean,save:(String,String,JSONObject)->Unit){
    val accounts=data.optJSONArray("accounts").records()
    var selected by remember{mutableStateOf("")}
    val officeOptions=offices.map{it.optString("id") to it.optString("nameAr")}
    if(section=="offices"||section=="accounts"){
        val options=if(section=="offices")officeOptions else accounts.map{it.optString("uid") to it.optString("displayName")}
        StaffChoice("اختر السجل",selected,listOf("" to "إضافة سجل جديد")+options){selected=it}
    }
    if(section=="accounts" && selected==user.optString("uid")){ Text("حساب مسؤول البوابة محمي."); return }; key(selected){
        val source=when(section){
            "accounts"->accounts.find{it.optString("uid")==selected}
            "offices"->offices.find{it.optString("id")==selected}
            "settings"->data
            else->null
        }

        val values=remember{mutableStateMapOf<String,String>()}
        @Composable fun field(key:String,label:String,secret:Boolean=false){
            val value=values[key]?:source?.optString(key).orEmpty()
            OutlinedTextField(value,{values[key]=it},label={Text(label)},modifier=Modifier.fillMaxWidth(),
                visualTransformation=if(secret)androidx.compose.ui.text.input.PasswordVisualTransformation() else androidx.compose.ui.text.input.VisualTransformation.None)
        }
        @Composable fun choice(key:String,label:String,options:List<Pair<String,String>>,fallback:String=""){
            StaffChoice(label,values[key]?:source?.optString(key,fallback)?:fallback,options){values[key]=it}
        }
        fun value(key:String,default:String="")=values[key]?:source?.optString(key,default)?:default
        val body=JSONObject()
        val path=when(section){
            "new"->{
                field("title","الموضوع");field("body","نص المراسلة")
                val templates=listOf("" to "مراسلة عامة","financial_opinion" to "طلب إفادة مالية","plan_approval" to "طلب اعتماد خطة","implementation_followup" to "متابعة تنفيذ توجيه")
                if(user.optString("officeId")!="governor_office"){
                    Text("نوع المعاملة")
                    StaffChoice("نوع المعاملة",value("caseTemplate"),templates){values["caseTemplate"]=it}
                }
                val template=value("caseTemplate")
                if(template.isBlank()){
                    choice("destinationOfficeId","المكتب المستلم",officeOptions.filter{it.first!=user.optString("officeId") && it.first!="governor_finance"})
                }else{
                    body.put("caseTemplate",template)
                    Text("المكتب المستلم · مكتب المحافظ")
                }
                choice("priority","الأولوية",listOf("normal" to "عادية","urgent" to "عاجلة","top_urgent" to "عاجلة جدًا"),"normal")
                body.put("title",value("title")).put("body",value("body")).put("destinationOfficeId",if(template.isBlank())value("destinationOfficeId") else "governor_office").put("priority",value("priority","normal")).put("confidentiality","normal").put("isCircular",false)
                "/api/letters"
            }
            "settings"->{
                field("supportContact","وسيلة التواصل مع الدعم");field("loginNotice","إشعار صفحة الدخول")
                body.put("supportContact",value("supportContact")).put("loginNotice",value("loginNotice"))
                "/api/admin/settings"
            }
            "offices"->{
                field("nameAr","اسم المكتب أو الفرع");field("code","الرمز")
                choice("kind","النوع",listOf("office" to "مكتب","branch" to "فرع"),"office")
                body.put("nameAr",value("nameAr")).put("code",value("code")).put("kind",value("kind","office"))
                if(selected.isNotEmpty())body.put("id",selected)
                if(value("kind")=="branch"){
                    choice("parentOfficeId","المكتب الرئيسي",officeOptions.filter{(id,_)->offices.any{it.optString("id")==id && it.optString("category")!="directorate" && it.optString("kind")!="branch"}})
                    choice("districtId","المديرية",officeOptions.filter{(id,_)->offices.any{it.optString("id")==id && it.optString("category")=="directorate"}})
                    body.put("parentOfficeId",value("parentOfficeId")).put("districtId",value("districtId"))
                }
                "/api/admin/offices"
            }
            else->{
                if(selected.isEmpty()){
                    field("displayName","الاسم");field("email","البريد الإلكتروني");field("password","كلمة المرور الأولية",true)
                    for(k in listOf("displayName","email","password"))body.put(k,value(k))
                }else body.put("uid",selected)
                choice("officeId","المكتب",officeOptions)
                choice("role","الدور",listOf("clerk" to "موظف مراسلات","manager" to "مدير","reader" to "مطّلع"),"clerk")
                choice("isActive","الحالة",listOf("true" to "نشط","false" to "معطّل"),"false")
                body.put("officeId",value("officeId")).put("role",value("role","clerk")).put("isActive",value("isActive")=="true")
                "/api/admin/accounts"
            }
        }
        if(section!="new"){field("reason","سبب التغيير");body.put("reason",value("reason"))}
        Button(enabled=!busy && (if(section=="new") listOf("title","body","destinationOfficeId").all{body.optString(it).isNotBlank()} else value("reason").isNotBlank()),onClick={save(path,if(section=="new")"POST" else "PUT",body)}){Text(if(section=="new")"حفظ مسودة" else "حفظ")}
    }
}
