package org.abyan.correspondence

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.coroutines.delay
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

private val kinds=mapOf("complaint" to "شكوى","report" to "بلاغ خدمي","suggestion" to "مقترح")
private val categories=mapOf("general" to "عام","service_delay" to "تأخر خدمة أو معاملة","sanitation" to "نظافة ومخلفات","water" to "مياه","roads" to "طرق وبنية تحتية","education" to "تعليم","health" to "صحة","conduct" to "سلوك موظف أو جهة")
private val statuses=mapOf("received" to "تم الاستلام","processing" to "قيد المعالجة","awaiting_citizen" to "بانتظار استكمال البيانات","answered" to "تم الرد — بانتظار تأكيد الحل","closed" to "مغلق")
private fun objects(a:JSONArray?)=if(a==null) emptyList() else List(a.length()){a.getJSONObject(it)}
private fun JSONObject.text(key:String)=if(isNull(key))"" else optString(key)
private val proposalLabels=mapOf("evaluation" to "قيد التقييم","study" to "يحتاج دراسة","pilot" to "معتمد للتجربة","implementing" to "جارٍ التنفيذ","implemented" to "منفذ","rejected" to "غير معتمد")
private val taskLabels=mapOf("open" to "مهمة مفتوحة","working" to "جارٍ التنفيذ","done" to "إنجاز بانتظار اعتماد النتيجة")
private fun validPhone(value:String):Boolean{
    val phone=value.trim().map{if(it in '٠'..'٩'||it in '۰'..'۹') Character.digit(it,10).digitToChar() else it}
        .joinToString("").replace(Regex("""[\s()-]"""),"").replaceFirst(Regex("^00"),"+")
    return Regex("""(?:\+967|0)?7[0-9]{8}|\+[1-9][0-9]{7,14}""").matches(phone)
}
@Composable private fun Field(label:String,value:String,limit:Int,multiline:Boolean=false,keyboard:KeyboardType=KeyboardType.Text,changed:(String)->Unit){
    OutlinedTextField(value,{if(it.length<=limit)changed(it)},Modifier.fillMaxWidth(),label={Text(label)},singleLine=!multiline,minLines=if(multiline)3 else 1,keyboardOptions=KeyboardOptions(keyboardType=keyboard),
        visualTransformation=if(keyboard==KeyboardType.Password) PasswordVisualTransformation() else VisualTransformation.None,
        colors=OutlinedTextFieldDefaults.colors(focusedTextColor=Milk,unfocusedTextColor=Milk,focusedLabelColor=Accent,unfocusedLabelColor=Milk,focusedBorderColor=Accent,unfocusedBorderColor=Milk.copy(alpha=.6f),cursorColor=Accent))
}
@Composable private fun Choice(label:String,value:String,choices:Map<String,String>,changed:(String)->Unit){
    var expanded by remember{mutableStateOf(false)}
    Box{GlassButton("$label · ${choices[value]?:"اختر"}",Modifier.fillMaxWidth()){expanded=true}
        DropdownMenu(expanded,{expanded=false}){choices.forEach{(id,name)->DropdownMenuItem(text={Text(name)},onClick={changed(id);expanded=false})}}}
}

class CitizenActivity:ComponentActivity(){
    private var foreground by mutableStateOf(false)
    override fun onResume(){super.onResume();foreground=true}
    override fun onPause(){foreground=false;super.onPause()}
    private val drafts by lazy{getSharedPreferences("private-citizen-drafts",MODE_PRIVATE)}
    private fun switchForm(path:String){
        if(intent.getBooleanExtra("returnToForm",false)) finish()
        else startActivity(Intent(this,CitizenActivity::class.java).setData(Uri.parse(ORIGIN+path)).putExtra("returnToForm",true))
    }
    override fun onCreate(state:Bundle?){
        super.onCreate(state)
        window.addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)
        val track=intent.data?.path=="/services/track"
        val initialKind=intent.data?.getQueryParameter("kind")?.takeIf{it in kinds}?:"complaint"
        setContent{
            CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl,LocalContentColor provides Milk){
                Box(Modifier.fillMaxSize()){
                    Landscape(false)
                    Column(Modifier.fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(rememberScrollState()).padding(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
                        if(track)Tracking(intent.data?.getQueryParameter("reference").orEmpty()) else Submission(initialKind)
                    }
                }
            }
        }
    }
    @Composable private fun Submission(entry:String){
        fun fresh()=JSONObject().put("kind",entry).put("category","general").put("submissionKey",UUID.randomUUID().toString()).toString()
        var raw by rememberSaveable{mutableStateOf(drafts.getString(entry,null)?:fresh())}
        val f=remember(raw){JSONObject(raw)}
        val kind=f.getString("kind")
        var reviewing by rememberSaveable{mutableStateOf(false)}
        var busy by remember{mutableStateOf(false)}
        var message by rememberSaveable{mutableStateOf("")}
        var confirmDelete by remember{mutableStateOf(false)}
        val scope=rememberCoroutineScope()
        var offices by remember{mutableStateOf(emptyList<JSONObject>())}
        var reload by remember{mutableIntStateOf(0)}
        var optionError by remember{mutableStateOf(false)}
        var simulation by remember{mutableStateOf(false)}
        val files=objects(f.optJSONArray("files"))
        fun update(k:String,v:Any){
            val next=JSONObject(raw).put(k,v)
            next.put("submissionKey",UUID.randomUUID().toString())
            raw=next.toString()
        }
        fun persist(s:String){check(drafts.edit().putString(entry,s).commit()){"تعذّر حفظ المسودة على الجهاز."}}
        LaunchedEffect(reload){
            try{
                val options=CitizenApi.json("options")
                offices=objects(options.getJSONArray("offices"))
                simulation=options.optString("smsMode")=="simulation"
                optionError=false
            }
            catch(e:Exception){if(e is CancellationException)throw e;optionError=true}
        }
        val pick=rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()){uris->
            try{
                require(uris.size+files.size<=3){"الحد الأقصى ثلاثة مرفقات."}
                val chosen=uris.map{uri->CitizenApi.fileMeta(contentResolver,uri).also{contentResolver.takePersistableUriPermission(uri,Intent.FLAG_GRANT_READ_URI_PERMISSION)}}
                if(chosen.isNotEmpty())update("files",JSONArray(files+chosen))
            }catch(e:Exception){message=e.message?:"تعذّر فتح المرفق."}
        }
        fun send(){
            if(busy)return
            busy=true;message=""
            scope.launch{
                try{
                    val data=JSONObject(raw)
                    persist(data.toString())
                    if(data.text("reference").isEmpty()){
                        val body=JSONObject(data.toString()).apply{remove("files");remove("latitude");remove("longitude");remove("accuracy")}
                        if(data.text("latitude").isNotBlank()||data.text("longitude").isNotBlank()){
                            val lat=data.text("latitude").toDoubleOrNull();val lon=data.text("longitude").toDoubleOrNull()
                            require(lat!=null && lat in -90.0..90.0 && lon!=null && lon in -180.0..180.0){"تحقق من إحداثيات الموقع."}
                            val accuracy=data.text("accuracy").ifBlank{"0"}.toDoubleOrNull()
                            require(accuracy!=null&&accuracy.isFinite()&&accuracy>=0){"تحقق من دقة الموقع."}
                            body.put("location",JSONObject().put("latitude",lat).put("longitude",lon).put("accuracy",accuracy))
                        }
                        if(kind!="complaint" || !data.optBoolean("sensitive")){body.remove("sensitive");body.remove("complainedOfficeId");body.remove("redactionTerms")}
                        val reference=CitizenApi.json("submit",body).getString("reference")
                        require(reference.isNotBlank())
                        data.put("reference",reference);raw=data.toString();persist(raw)
                    }
                    val creds=JSONObject().put("reference",data.getString("reference")).put("phone",data.getString("phone"))
                    val pending=data.optJSONArray("files")?:JSONArray()
                    while(pending.length()>0){
                        CitizenApi.upload(contentResolver,pending.getJSONObject(0),creds)
                        pending.remove(0);data.put("files",pending);raw=data.toString();persist(raw)
                    }
                    DevicePush.account(applicationContext,"citizen",creds,false)
                    message="تم استلام الطلب وجميع مرفقاته."
                }catch(e:Exception){if(e is CancellationException)throw e;message=e.message?:"تعذّر إتمام الإرسال."}finally{busy=false}
            }
        }
        BackHandler(busy||reviewing){if(!busy)reviewing=false}
        GlassButton("رجوع"){if(!busy)finish()}
        if(!busy && !reviewing && f.text("reference").isEmpty())
            GlassButton("متابعة طلب سابق"){switchForm("/services/track")}
        GlassPanel{
            Text(if(f.text("reference").isNotEmpty())"تم استلام طلبك" else if(reviewing)"مراجعة الطلب قبل الإرسال" else "تقديم طلب أو شكوى",style=MaterialTheme.typography.headlineSmall)
            if(message.isNotEmpty())Text(message,color=Accent)
            if(busy){CircularProgressIndicator();Text("جارٍ الإرسال…")}
            else if(f.text("reference").isNotEmpty()){
                Text("رقم المتابعة: "+f.getString("reference"))
                Text("احتفظ بالرقم واستخدمه مع رقم الجوال لمتابعة حالة الطلب والموعد المتوقع للرد.")
                if(files.isNotEmpty()){
                    GlassButton("إعادة رفع المرفقات المتبقية · ${files.size}"){send()}
                    files.forEachIndexed{i,file->
                        GlassButton("تخطي رفع "+file.getString("name")){
                            val next=JSONObject(raw).put("files",JSONArray(files.filterIndexed{n,_->n!=i})).toString()
                            try{persist(next);raw=next;message="تم التخطي. يمكنك إضافة ملف من شاشة المتابعة."}
                            catch(e:Exception){message=e.message.orEmpty()}
                        }
                    }
                }
                GlassButton("متابعة الطلب",primary=true){startActivity(Intent(this@CitizenActivity,CitizenActivity::class.java).setData(Uri.parse("$ORIGIN/services/track?reference="+Uri.encode(f.getString("reference")))).putExtra("returnToForm",true))}
                if(files.isEmpty())GlassButton("تقديم طلب آخر"){drafts.edit().remove(entry).apply();raw=fresh();reviewing=false;message=""}
            }else if(reviewing){
                Text(kinds[kind].orEmpty()+" · "+categories[f.text("category")]);Text(f.text("subject"));Text(f.text("details"));Text("رقم الجوال: "+f.text("phone"))
                if(kind=="complaint"&&f.optBoolean("sensitive"))Text("شكوى ذات مراجعة مقيدة",color=Accent)
                if(kind=="complaint"&&f.optBoolean("sensitive")){
                    offices.find{it.optString("id")==f.text("complainedOfficeId")}?.let{Text("الجهة المشكو منها · "+it.optString("nameAr"))}
                    if(f.text("redactionTerms").isNotBlank()) Text("بيانات الحجب · "+f.text("redactionTerms"))
                }
                listOf("districtId" to "المديرية","suggestedOfficeId" to "الجهة المقترحة").forEach{(field,label)->
                    offices.find{it.optString("id")==f.text(field)}?.let{Text("$label · "+it.optString("nameAr"))}
                }
                if(f.text("latitude").isNotBlank())Text("الموقع · "+f.text("latitude")+"، "+f.text("longitude"))
                if(f.optBoolean("smsConsent"))Text("محاكاة الرسائل مفعّلة، لا تُرسل رسائل فعلية.")
                files.forEach{Text(it.getString("name"))}
                Text("تُحفظ نسخة خاصة على الجهاز عند الإرسال لتستطيع إعادة المحاولة إذا انقطع الاتصال.")
                GlassButton("تأكيد وإرسال",Modifier.fillMaxWidth(),true){send()};GlassButton("العودة للتعديل"){reviewing=false}
            }else{
                Choice("نوع الطلب",kind,kinds){update("kind",it)}
                Choice("الفئة",f.text("category"),categories){update("category",it)}
                Field("الموضوع",f.text("subject"),150){update("subject",it)}
                Field("التفاصيل",f.text("details"),5000,true){update("details",it)}
                Field("رقم الجوال",f.text("phone"),32,keyboard=KeyboardType.Phone){update("phone",it)}
                if(simulation||f.optBoolean("smsConsent"))Row{
                    Checkbox(f.optBoolean("smsConsent"),{update("smsConsent",it)})
                    Text("الموافقة على محاكاة الرسائل النصية فقط")
                }
                val options=offices.associate{it.getString("id") to it.getString("nameAr")}
                if(optionError)GlassButton("إعادة تحميل الجهات عند الاتصال"){reload++}
                Choice("المديرية",f.text("districtId"),mapOf("" to "اختياري")+offices.filter{it.optString("category")=="directorate"}.associate{it.getString("id") to it.getString("nameAr")}){update("districtId",it)}
                Choice("الجهة المقترحة",f.text("suggestedOfficeId"),mapOf("" to "اختياري")+options){update("suggestedOfficeId",it)}
                if(kind=="complaint"){
                    Row{Checkbox(f.optBoolean("sensitive"),{update("sensitive",it)});Text("طلب مراجعة مقيدة لشكوى حساسة")}
                    if(f.optBoolean("sensitive")){
                        Choice("الجهة المشكو منها",f.text("complainedOfficeId"),options){update("complainedOfficeId",it)}
                        Field("بيانات تُحجب عن نسخة المراجعة",f.text("redactionTerms"),1000,true){update("redactionTerms",it)}
                        Text("قد تبقى بعض الأسماء والأرقام ظاهرة بعد الحجب الآلي. تجنّب إرفاق بيانات شخصية غير ضرورية.")
                    }
                }
                var coords by rememberSaveable{mutableStateOf(f.text("latitude").isNotEmpty())}
                GlassButton(if(coords)"إزالة الموقع" else "إحداثيات الموقع (اختياري)"){
                    if(coords){
                        val next=JSONObject(raw)
                        listOf("latitude","longitude","accuracy").forEach{next.remove(it)}
                        raw=next.put("submissionKey",UUID.randomUUID().toString()).toString()
                    }
                    coords=!coords
                }
                if(coords){Field("خط العرض",f.text("latitude"),24){update("latitude",it)};Field("خط الطول",f.text("longitude"),24){update("longitude",it)};Field("دقة الموقع بالأمتار",f.text("accuracy"),12){update("accuracy",it)}}
                files.forEachIndexed{i,file->GlassButton("إزالة "+file.getString("name")){update("files",JSONArray(files.filterIndexed{n,_->n!=i}))}}
                if(files.size<3)GlassButton("إضافة مرفق · PDF أو صورة حتى 5 ميغابايت"){pick.launch(arrayOf("application/pdf","image/png","image/jpeg"))}
                GlassButton("حفظ مسودة على الجهاز"){try{persist(raw);message="حُفظت المسودة على هذا الجهاز."}catch(e:Exception){message=e.message.orEmpty()}}
                if(drafts.contains(entry))GlassButton("حذف المسودة"){confirmDelete=true}
                GlassButton("مراجعة الطلب",Modifier.fillMaxWidth(),true){
                    if(listOf("subject","details","phone").any{f.text(it).isBlank()})message="أدخل الموضوع والتفاصيل ورقم الجوال."
                    else if(!validPhone(f.text("phone")))message="تحقق من رقم الجوال، أو أدخل الرقم الدولي مسبوقًا برمز البلد."
                    else if(kind=="complaint"&&f.optBoolean("sensitive")&&f.text("complainedOfficeId").isBlank())message="اختر الجهة المشكو منها للحماية المقيدة."
                    else{message="";reviewing=true}
                }
            }
        }
        if(confirmDelete)AlertDialog(onDismissRequest={confirmDelete=false},text={Text("حذف المسودة المحفوظة من جهازك؟")},confirmButton={TextButton(onClick={drafts.edit().remove(entry).apply();raw=fresh();confirmDelete=false;message="حُذفت المسودة."}){Text("حذف")}},dismissButton={TextButton(onClick={confirmDelete=false}){Text("إلغاء")}})
    }
    @Composable private fun Tracking(prefill:String){
        var reference by rememberSaveable{mutableStateOf(prefill)}
        var secret by remember{mutableStateOf("")}
        var verified by remember{mutableStateOf<JSONObject?>(null)}
        var result by remember{mutableStateOf<JSONObject?>(null)}
        var note by rememberSaveable{mutableStateOf("")}
        var message by remember{mutableStateOf("")}
        var busy by remember{mutableStateOf(false)}
        var file by remember{mutableStateOf<JSONObject?>(null)}
        var rating by remember(reference,secret){mutableStateOf("")}
        val scope=rememberCoroutineScope()
        LaunchedEffect(verified,busy,foreground){
            val creds=verified?:return@LaunchedEffect
            if(busy||!foreground)return@LaunchedEffect
            while(true){
                delay(30_000)
                try {
                    val latest=CitizenApi.json("track",creds)
                    if(verified!==creds || busy || !foreground) return@LaunchedEffect
                    if(result?.text("updatedAt")!=latest.text("updatedAt")){
                        if(result?.text("status")!=latest.text("status")) note=""
                        message="يوجد تحديث جديد على طلبك."
                        result=latest
                    }
                } catch(e:CancellationException){throw e}
                catch(_:Exception){ /* Keep the last confirmed state while offline. */ }
            }
        }
        fun run(task:suspend ()->Unit){
            if(busy)return
            busy=true;message=""
            scope.launch{try{task()}catch(e:Exception){if(e is CancellationException)throw e;message=e.message?:"تعذّر إتمام الطلب."}finally{busy=false}}
        }
        fun credentials():JSONObject{
            val ref=reference.trim().uppercase(java.util.Locale.ROOT).map{if(it.isDigit())Character.digit(it,10).digitToChar() else it}.joinToString("")
            require(ref.isNotEmpty()&&secret.isNotBlank()){"أدخل رقم الطلب وبيانات المتابعة."}
            return JSONObject().put("reference",ref).put(if(ref.startsWith("CIT-"))"code" else "phone",secret.trim())
        }
        fun action(path:String,data:JSONObject){
            val creds=verified?:return
            run{
                for(k in creds.keys())data.put(k,creds.getString(k))
                result=CitizenApi.json(path,data);note="";message="حُدّثت حالة الطلب."
            }
        }
        val saveFile=rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/octet-stream")){uri->
            val selected=file;val creds=verified
            if(uri!=null && selected!=null && creds!=null)run{CitizenApi.download(contentResolver,uri,selected.getString("id"),creds);message="حُفظ المرفق في المكان المحدد."}
        }
        val addFile=rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()){uri->
            val creds=verified
            if(uri!=null&&creds!=null)run{
                CitizenApi.upload(contentResolver,CitizenApi.fileMeta(contentResolver,uri),creds)
                message="رُفع المرفق."
                result=CitizenApi.json("track",creds)
            }
        }
        BackHandler(busy){}
        GlassButton("رجوع"){if(!busy)finish()}
        if(!busy) GlassButton("تقديم طلب"){switchForm("/services/complaints/apply")}
        GlassPanel{
            Text("متابعة طلب",style=MaterialTheme.typography.headlineSmall)
            if(!busy){
                Field("رقم الطلب",reference,28){reference=it;secret="";result=null;verified=null;note="";message=""}
                Field(if(reference.startsWith("CIT-",true))"رمز المتابعة السابق" else "رقم الجوال",secret,32,keyboard=if(reference.startsWith("CIT-",true))KeyboardType.Password else KeyboardType.Phone){secret=it;result=null;verified=null;note="";message=""}
                GlassButton("عرض حالة الطلب",Modifier.fillMaxWidth(),true){
                    run{val creds=credentials();result=null;verified=null;result=CitizenApi.json("track",creds);verified=creds;if(!DevicePush.prefs(applicationContext).getBoolean("mute:"+creds.optString("reference"),false)) DevicePush.account(applicationContext,"citizen",creds,false)}
                }
            }else CircularProgressIndicator()
            if(message.isNotEmpty())Text(message,color=Accent)
        }
        val data=result?:return
        val tracked=verified
        if(!busy && tracked!=null){
            val ref=tracked.optString("reference")
            val localPrefs=DevicePush.prefs(applicationContext)
            var muted by remember(ref){mutableStateOf(localPrefs.getBoolean("mute:"+ref,false))}
            if(DevicePush.available && (DevicePush.allowed(applicationContext)||localPrefs.contains("citizen:"+ref))){
                GlassButton(if(muted)"استئناف تنبيهات هذا الطلب" else "إيقاف تنبيهات هذا الطلب"){
                    muted=!muted
                    localPrefs.edit().putBoolean("mute:"+ref,muted).apply()
                    DevicePush.account(applicationContext,"citizen",tracked,muted)
                    message=if(muted)"أُوقفت تنبيهات هذا الطلب على الجهاز." else "طُلب استئناف التنبيهات."
                }
            }
            GlassButton("مسح بيانات المتابعة من الشاشة"){
                reference="";secret="";verified=null;result=null;note="";message="";file=null;rating=""
            }
        }
        GlassPanel{
            Text(statuses[data.text("status")]?:data.text("status"),style=MaterialTheme.typography.titleLarge)
            if(data.text("confirmationDeadline").isNotBlank())Text("مهلة التأكيد · "+data.text("confirmationDeadline"))
            if(data.text("status") !in setOf("answered","closed") && data.text("deadline").isNotBlank())
                Text("الموعد المتوقع · "+data.text("deadline").take(10))
            Text(if(data.text("policyBasis")=="approved")"مهلة المعالجة معتمدة بمرجع إداري" else "مهلة المعالجة تقديرية")
            if(data.optBoolean("smsConsent"))Text("تنبيهات الرسائل النصية في وضع المحاكاة المحلية.")
            proposalLabels[data.text("proposalState")]?.let { Text("حالة المقترح · $it",color=Accent) }
            data.optJSONObject("taskSummary")?.let{task->
                Text("جهة التنفيذ · "+task.text("officeName")+" · "+task.text("dueAt").take(10))
                taskLabels[task.text("status")]?.let { Text(it) }
            }
            listOf("officeName" to "الجهة المسؤولة","updatedAt" to "آخر تحديث","nextStep" to "الخطوة التالية","reply" to "رد الجهة","proposalUpdate" to "تحديث المقترح").forEach{(key,label)->data.text(key).takeIf{it.isNotBlank()}?.let{Text("$label: $it")}}
            if(data.text("updatedAt").isBlank()) Text("تاريخ التقديم · "+data.text("createdAt").take(10))
            objects(data.optJSONArray("timeline")).forEach{Text(it.text("label")+" · "+it.text("at").take(10))}
            objects(data.optJSONArray("files")).forEach{attachment->
                GlassButton("تنزيل "+attachment.text("name")){if(!busy){file=attachment;saveFile.launch(attachment.text("name"))}}
            }
            if(data.text("status") !in setOf("closed","answered")&&objects(data.optJSONArray("files")).count{it.text("source")=="citizen"}<3){
                GlassButton("إضافة مرفق للطلب"){if(!busy)addFile.launch(arrayOf("application/pdf","image/jpeg","image/png"))}
            }
            if(data.text("status")=="awaiting_citizen"&&data.text("supplementRequest").isNotEmpty()){
                Text(data.text("supplementRequest"));Field("بيانات الاستكمال",note,5000,true){note=it}
                GlassButton("إرسال الاستكمال"){if(note.isNotBlank())action("supplement",JSONObject().put("text",note))}
            }
            if(data.optBoolean("canConfirm")){
                Text("يمكنك تأكيد الحل أو الاعتراض حتى انتهاء المهلة. عند عدم الرد يُغلق الطلب دون تأكيد الحل.")
                Choice("التقييم الاختياري",rating,mapOf("" to "دون تقييم")+(1..5).associate{it.toString() to "$it من 5"}){rating=it}
                GlassButton("تأكيد حل الطلب"){action("feedback",JSONObject().put("action","confirm").apply{rating.toIntOrNull()?.let{put("rating",it)}})}
            }
            if(data.optBoolean("canReopen")){
                Field("سبب استمرار المشكلة",note,2000,true){note=it}
                GlassButton("إعادة فتح الطلب"){if(note.isNotBlank())action("feedback",JSONObject().put("action","reopen").put("text",note))}
            }
        }
    }
}
