package org.abyan.correspondence

import android.net.ConnectivityManager
import android.net.Network
import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import org.json.JSONObject
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

private val boxes = linkedMapOf("inbox" to "الوارد","outbox" to "الصادر","archive" to "الأرشيف")
private val statuses = mapOf("draft" to "مسودة","pending" to "قيد الاعتماد","approved" to "معتمدة","sent" to "مرسلة")
internal fun staffMessage(e: Exception) = if (e is StaffError) e.message.orEmpty() else "تعذّر الاتصال بالمنصة. أعد المحاولة."

class StaffActivity : ComponentActivity() {
    private var online by mutableStateOf(false)
    private var token by mutableStateOf("")
    private var pendingLetter by mutableStateOf<String?>(null)
    private val network by lazy { requireNotNull(getSystemService(ConnectivityManager::class.java)) }
    private val callback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(n: Network) { runOnUiThread { online = true } }
        override fun onLost(n: Network) { runOnUiThread { online = network.activeNetwork != null } }
    }
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        window.setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE)
        pendingLetter = intent.data?.getQueryParameter("letter")
        setContent {
            CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl) {
                AbyanTheme {
                    Box(Modifier.fillMaxSize()) {
                        Landscape(rotate = false)
                        BoxWithConstraints(Modifier.fillMaxSize().safeDrawingPadding().imePadding()) {
                          val compact = maxHeight < 420.dp
                          Column(Modifier.widthIn(max = 840.dp).fillMaxSize().align(androidx.compose.ui.Alignment.TopCenter)) {
                            if (!compact) Text("منصة أبين للمراسلات الحكومية", Modifier.fillMaxWidth()
                                .background(Color(0xd014373a)).padding(12.dp),
                                style = MaterialTheme.typography.titleLarge)
                            GlassPanel(Modifier.padding(8.dp).weight(1f)) {
                                var verifying by remember { mutableStateOf(false) }
                                if (verifying) VerificationDialog { verifying = false }
                                if (token.isEmpty()) {
                                    TextButton(onClick = { verifying = true }) { Text("التحقق الإلكتروني من صحة المراسلات") }
                                    Login()
                                } else if (!online) Text("انقطع الاتصال. سيُعاد التحقق من الجلسة عند عودة الإنترنت.")
                                else key(token) { Workspace(compact) }
                            }
                            }
                        }
                    }
                }
            }
        }
        online = network.activeNetwork != null
        network.registerDefaultNetworkCallback(callback)
    }
    override fun onNewIntent(intent: android.content.Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        pendingLetter=intent.data?.getQueryParameter("letter")
    }
    override fun onDestroy() { network.unregisterNetworkCallback(callback); super.onDestroy() }
    private fun signOut() {
        DevicePush.account(this, "staff", JSONObject().put("session", token), true)
        pendingLetter = null
        token = ""
    }
    @Composable private fun Login() {
        var email by remember { mutableStateOf("") }
        var selectedAccount by remember { mutableStateOf("") }
        var password by remember { mutableStateOf("") }
        var office by remember { mutableStateOf("") }
        var role by remember { mutableStateOf("clerk") }
        var byOffice by remember { mutableStateOf(true) }
        var offices by remember { mutableStateOf(emptyList<JSONObject>()) }
        var loadingOffices by remember { mutableStateOf(false) }
        var officeError by remember { mutableStateOf("") }
        var loginNotice by remember { mutableStateOf("") }
        var support by remember { mutableStateOf("") }
        var refresh by remember { mutableIntStateOf(0) }
        var error by remember { mutableStateOf("") }
        var busy by remember { mutableStateOf(false) }
        val scope = rememberCoroutineScope()
        LaunchedEffect(online,refresh) {
            if (!online) return@LaunchedEffect
            loadingOffices = true
            officeError = ""
            try {
                offices = staffRequest("/api/offices").getJSONArray("offices").records()
                    .filter { it.optBoolean("isActive", true) && it.optString("id").isNotBlank() }
                if (offices.none { it.optString("id") == office }) office = ""
                if (offices.isEmpty()) officeError = "لا توجد مكاتب متاحة. يمكنك الدخول بالبريد الإلكتروني."
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                officeError = "تعذّر تحميل المكاتب. يمكنك الدخول بالبريد الإلكتروني."
            } finally {
                loadingOffices = false
            }
        }
        LaunchedEffect(online) {
            if (!online) return@LaunchedEffect
            try {
                val settings = staffRequest("/api/public-settings")
                loginNotice = settings.optString("loginNotice")
                support = settings.optString("supportContact")
            } catch (e: CancellationException) {
                throw e
            } catch (_: java.io.IOException) {
                // Public notices are optional and must not prevent authentication.
            } catch (_: org.json.JSONException) {
                loginNotice = ""
                support = ""
            }
        }
        Column(Modifier.verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(10.dp)) {
            Text("دخول الموظفين", style = MaterialTheme.typography.headlineMedium)
            Text("الجمهورية اليمنية - السلطة المحلية بمحافظة أبين",style=MaterialTheme.typography.titleMedium)
            Text("البوابة الرسمية لتداول المخاطبات والمذكرات الإدارية بين مكاتب المحافظة",style=MaterialTheme.typography.bodySmall)
            if(!online) Text("تسجيل الدخول متاح عند الاتصال بالإنترنت.")
            if (loginNotice.isNotBlank()) Text(loginNotice)
            TextButton(enabled=!busy,onClick={byOffice=!byOffice; password=""; error=""}){Text(if(byOffice)"الدخول بالبريد الإلكتروني" else "الدخول بالمكتب والصفة")}
            if(byOffice){
                if (loadingOffices) LinearProgressIndicator(Modifier.fillMaxWidth())
                if (online && officeError.isNotBlank()) {
                    Text(officeError)
                    TextButton(onClick={refresh++}){Text("تحديث المكاتب")}
                }
                if (offices.isNotEmpty()) {
                    StaffChoice("المكتب",office,offices.map{it.optString("id") to it.optString("nameAr")}){office=it;error=""}
                    StaffChoice("الصفة",role,listOf("clerk" to "سكرتارية المكتب","manager" to "مدير المكتب")){role=it;error=""}
                }
            } else {
                var showAccounts by remember(online, refresh) { mutableStateOf(false) }
                LaunchedEffect(online, refresh) {
                    if (!online) return@LaunchedEffect
                    try {
                        val health = staffRequest("/api/healthz")
                        showAccounts = health.opt("authentication") == "postgres" &&
                            health.opt("demoMode") == false
                    } catch (e: CancellationException) {
                        throw e
                    } catch (_: Exception) {
                        // The optional picker must never block manual sign-in.
                        showAccounts = false
                    }
                }
                if (showAccounts && !loadingOffices && officeError.isBlank()) {
                    val choices = remember(offices) {
                        val collator = java.text.Collator.getInstance(java.util.Locale.forLanguageTag("ar"))
                        val listed = offices.filterNot {
                            it.optString("id") in setOf("digital_portal", "sensitive_complaints")
                        }.sortedWith { a, b -> collator.compare(a.optString("nameAr"), b.optString("nameAr")) }
                        buildList {
                            if (listed.isNotEmpty()) {
                                add("" to "اختر حسابًا من القائمة")
                                add("governor@abyan.example" to "المحافظ")
                                listed.forEach {
                                    val id = it.optString("id").replace('_', '-')
                                    val name = it.optString("nameAr")
                                    add("$id.manager@abyan.example" to "مدير — $name")
                                    add("$id.secretary@abyan.example" to "سكرتير — $name")
                                }
                            }
                        }
                    }
                    if (choices.isNotEmpty()) {
                        Text("اختر حساب الموظف")
                        if (!busy) StaffChoice("اختر حسابًا من القائمة", selectedAccount, choices) {
                            selectedAccount = it
                            email = it
                            password = ""
                            error = ""
                        }
                    }
                }
                OutlinedTextField(email, {
                    email = it
                    selectedAccount = ""
                    password = ""
                    error = ""
                }, enabled = !busy, label = { Text("البريد الإلكتروني") }, singleLine = true)
            }
            OutlinedTextField(password,{password=it},label={Text("كلمة المرور الرسمية")},singleLine=true,visualTransformation=PasswordVisualTransformation())
            if(error.isNotBlank()) Text(error)
            val validIdentity = if (byOffice) !loadingOffices && officeError.isEmpty() && office.isNotBlank()
                else email.trim().length in 1..254
            Button(enabled=online&&!busy&&password.isNotBlank()&&password.length<=128&&validIdentity,onClick={
                error = ""
                busy=true
                scope.launch {
                    try {
                        val body=JSONObject().put("password",password)
                        if(byOffice)body.put("officeId",office).put("role",role) else body.put("email",email.trim())
                        token=staffRequest("/api/auth/login",method="POST",body=body).getString("token")
                    } catch(e:CancellationException){throw e} catch(e:Exception){error=staffMessage(e)} finally {busy=false}
                }
            }) {Text(if(busy)"جارٍ الدخول…" else "تسجيل الدخول إلى المنظومة")}
            Text("استخدم بيانات الدخول التي سلّمها لك مسؤول المنصة.",style=MaterialTheme.typography.bodySmall)
            if (support.isNotBlank()) Text("الدعم: $support")
            listOf("/services/complaints/apply" to "تقديم طلب مواطن", "/services/track" to "متابعة الطلب").forEach { (path, label) ->
                TextButton(onClick={ startActivity(android.content.Intent(this@StaffActivity, CitizenActivity::class.java).setData(android.net.Uri.parse(ORIGIN + path))) }) { Text(label) }
            }
        }
    }

    @Composable private fun ColumnScope.Workspace(compact: Boolean){
        var verifyingLetter by remember { mutableStateOf(false) }
        if (verifyingLetter) VerificationDialog { verifyingLetter=false }
        var section by remember { mutableStateOf("home") }
        var letter by remember { mutableStateOf(pendingLetter) }
        LaunchedEffect(pendingLetter){pendingLetter?.let{letter=it}}
        var priority by remember(section) { mutableStateOf("") }
        var source by remember(section) { mutableStateOf("") }
        var officeNames by remember { mutableStateOf(emptyList<Pair<String,String>>()) }
        var filters by remember(section) { mutableStateOf(false) }
        var profile by remember { mutableStateOf<JSONObject?>(null) }
        var data by remember { mutableStateOf<JSONObject?>(null) }
        var error by remember { mutableStateOf("") }
        var query by remember(section) { mutableStateOf("") }
        var search by remember(section) { mutableStateOf("") }
        var pageSize by remember { mutableIntStateOf(25) }
        var recipient by remember(section) { mutableStateOf("") }
        var statusFilter by remember(section) { mutableStateOf("") }
        var page by remember(section) { mutableIntStateOf(1) }
        var restore by remember(section, letter) { mutableStateOf<JSONObject?>(null) }
        var notice by remember(section, letter, search, page) { mutableStateOf("") }
        val listState = key(section, page, pageSize, search, statusFilter, recipient, source, priority) {
            rememberLazyListState()
        }
        var refresh by remember { mutableIntStateOf(0) }
        val passwordVisible = remember { mutableStateOf(false) }
        fun requestPasswordChange() { passwordVisible.value = true }
        fun dismissPasswordChange() { passwordVisible.value = false }
        var busy by remember { mutableStateOf(false) }
        var action by remember(letter){mutableStateOf("")}
        val scope=rememberCoroutineScope()
        fun handle(e:Exception){ if(e is CancellationException)throw e; if(e is StaffError && e.status==401)signOut() else error=staffMessage(e) }
        fun back(){ if(letter!=null){letter=null;pendingLetter=null} else section="home" }
        BackHandler(enabled=busy || ((letter!=null || section!="home") && profile?.optBoolean("mustChangePassword")!=true)){if (!busy) back()}
        LaunchedEffect(section,letter,refresh,search,page,pageSize,priority,source,recipient,statusFilter){
            data=null;error=""
            try {
                val me=staffRequest("/api/auth/me",token).getJSONObject("user")
                if (profile == null && !me.optBoolean("mustChangePassword")) {
                    DevicePush.account(this@StaffActivity, "staff", JSONObject().put("session", token).put("uid",me.optString("uid")), false)
                }
                profile=me
                if(me.optBoolean("mustChangePassword")){letter=null;return@LaunchedEffect}
                if (section !in boxes && section != "home" && section !in StaffSections(me)) {
                    section = "home"
                    letter = null
                    pendingLetter = null
                    return@LaunchedEffect
                }
                if(section=="offices") officeNames=emptyList()
                if(officeNames.isEmpty() && section in boxes) officeNames=staffRequest("/api/offices",token).optJSONArray("offices").records().map{it.getString("id") to it.optString("nameAr")}
                val id=letter
                data=when{
                    id!=null -> staffRequest("/api/letters/"+part(id),token).also {
                        if (it.optJSONObject("letter")?.optString("id") != id)
                            throw StaffError(502, "تعذّر تحميل المراسلة المطلوبة. أعد المحاولة.")
                    }
                    section=="inbox" -> try {
                        staffRequest("/api/inbox?page=$page&size=$pageSize&search="+part(search)+"&priority="+part(priority)+"&source="+part(source),token)
                    } catch (e: StaffError) {
                        if (e.status != 404 && (e.status != 503 || e.message != "هذه الخدمة تتطلب قاعدة PostgreSQL.")) throw e
                        staffRequest("/api/letters?box=inbox&search="+part(search),token).put("basicInbox",true)
                    }
                    section in boxes -> {
                        val criteria = "&recipient=" + part(recipient) + "&status=" + part(statusFilter) + "&priority=" + part(priority)
                        staffRequest("/api/letters?box=$section&page=$page&size=$pageSize&search="+part(search)+criteria,token)
                    }
                    else -> JSONObject()
                }
            }catch(e:Exception){handle(e)}
        }
        fun mutate(path:String,method:String,body:JSONObject?,after:()->Unit){
            if(busy)return
            busy=true;error=""
            scope.launch {
                try { staffRequest(path,token,method,body); after() }
                catch(e:Exception){handle(e)}finally{busy=false}
            }
        }
        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween){
            if((letter!=null||section!="home") && profile?.optBoolean("mustChangePassword")!=true)TextButton(onClick={back()},enabled=!busy){Text("رجوع")}
            TextButton(enabled=!busy,onClick={
                mutate("/api/auth/logout","POST",null){signOut()}
            }){Text("تسجيل الخروج")}
        }
        if(error.isNotBlank()){Text(error);TextButton(onClick={refresh++}){Text("إعادة التحميل")}}
        if(profile==null){if(error.isBlank())CircularProgressIndicator();return}
        if (!busy && profile?.optBoolean("mustChangePassword") != true) {
            val screens = linkedMapOf("home" to "الرئيسية").apply { putAll(boxes); putAll(StaffSections(profile!!)); put("password","تغيير كلمة المرور") }
            StaffChoice("انتقل إلى شاشة", section, screens.toList()) { next ->
                if (next == "password") requestPasswordChange() else { letter=null; pendingLetter=null; section=next; page=1; query=""; search="" }
            }
        }
        val required = profile?.optBoolean("mustChangePassword") == true
        PasswordPrompt(
            visible = passwordVisible,
            required = required,
            token = token,
            dismiss = { dismissPasswordChange() },
            signedOut = { signOut() },
            logout = {
                dismissPasswordChange()
                mutate("/api/auth/logout","POST",null){signOut()}
            }
        )
        if (required) {
            return
        }
        if(data==null){if(error.isBlank())CircularProgressIndicator();return}
        val currentLetter = data?.optJSONObject("letter")
        if (letter != null && currentLetter?.optString("id") != letter) { CircularProgressIndicator(); return }
        Column(Modifier.weight(1f).fillMaxWidth()){
        if(letter!=null){
            val item=requireNotNull(currentLetter)
            Column(Modifier.verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(8.dp)){
                Text(item.optString("title"),style=MaterialTheme.typography.headlineSmall)
                Text(item.optString("referenceNumber"))
                LetterClassification(item)
                Text(item.optString("body"))
                val status=item.optString("status")
                Text(statuses[status]?:status)
                val me=profile!!
                val own=item.optString("authorUid")==me.optString("uid")
                val source=item.optString("sourceOfficeId")==me.optString("officeId")
                LetterHistory(item, remember(officeNames) { officeNames.toMap() })
                val paperIntake = item.optJSONObject("paperIntake")
                val needsScan = paperIntake != null && data?.optJSONArray("attachments").records().isEmpty()
                paperIntake?.let {
                    Text("تسجيل وارد ورقي",style=MaterialTheme.typography.titleMedium)
                    Text("الجهة الورقية المرسلة · " + it.optString("sender"))
                    Text("الرقم الورقي · \u2068" + it.optString("reference") + "\u2069")
                    Text("تاريخ الاستلام · \u2066" + it.optString("receivedOn") + "\u2069")
                    if (needsScan && status=="draft") Text("أرفق النسخة الممسوحة قبل الإحالة للاعتماد.")
                }
                val actions=buildList {
                    if(status=="draft" && own && !needsScan)add("submit" to "إحالة للاعتماد")
                    if(status=="pending" && source && me.optBoolean("canApprove"))add("approve" to "اعتماد المراسلة")
                    if(status=="approved" && source && (me.optString("role")=="manager" ||
                        (own && me.optString("role")=="clerk")))add("send" to "إرسال المراسلة")
                }
                actions.forEach{(key,label)->OutlinedButton(enabled=!busy,onClick={action=key}){Text(label)}}
                if(action.isNotEmpty())AlertDialog(onDismissRequest={action=""},title={Text(actions.find{it.first==action}?.second.orEmpty())},text={Text("تأكيد الإجراء على هذه المراسلة؟")},confirmButton={TextButton(onClick={val key=action;action="";mutate("/api/letters/"+part(item.getString("id"))+"/"+key,"POST",JSONObject()){refresh++}}){Text("تأكيد")}},dismissButton={TextButton(onClick={action=""}){Text("إلغاء")}})
                DirectivePanel(item,me,busy){payload->mutate("/api/letters/"+part(item.getString("id"))+"/directives","POST",payload){refresh++}}
                StaffLetterTools(token,me,item,data?.optJSONObject("caseView"),data?.optJSONArray("attachments").records(),{refresh++},{letter=it},{signOut()})
                data?.optJSONArray("attachments").records().forEach{att->StaffAttachment(token,item.getString("id"),att)}
            }
        }else if(section=="citizenGovernance" && section in StaffSections(profile!!)){
            CitizenGovernance(token,profile!!)
        }else if(section in StaffSections(profile!!)){ StaffModule(section,token,profile!!,{letter=it},{signOut()}) }else if(section in boxes){
            val officeMap = remember(officeNames) { officeNames.toMap() }
            val payload = requireNotNull(data)
            val serverPaged = payload.has("total") && !payload.isNull("total")
            val matching = remember(payload,section,statusFilter,recipient,priority) {
                val rows = payload.optJSONArray("letters").records().filter { it.letterField("id").isNotEmpty() }
                // Older servers only return the letters array.
                if (serverPaged || section == "inbox") rows else rows.filter {
                    (priority.isEmpty() || it.letterField("priority").ifBlank { "normal" } == priority) &&
                    (statusFilter.isEmpty() || it.letterField("status") == statusFilter) &&
                        (recipient.isEmpty() || it.letterField("originalDestinationOfficeId") == recipient ||
                            (it.optBoolean("isCircular") && recipient in it.officeIds("receivedOffices")))
                }
            }
            val total = if (serverPaged) payload.optInt("total").coerceAtLeast(0) else matching.size
            val pages = 1 + (total - 1).coerceAtLeast(0) / pageSize
            LaunchedEffect(payload, pages) { if (page > pages) page = pages }
            val letters = if (serverPaged) matching else matching.drop((page - 1) * pageSize).take(pageSize)
            val myOffice = profile!!.optString("officeId")
            val canRestore = section == "archive" && profile!!.optString("role") in setOf("manager","clerk")
            restore?.let { row ->
                AlertDialog(onDismissRequest = { restore = null }, title = { Text("استعادة إلى الصندوق النشط") },
                    text = { Text(row.letterField("title") + "\n" + row.letterField("referenceNumber")) },
                    confirmButton = {
                        TextButton(enabled = !busy && canRestore, onClick = {
                            restore = null
                            mutate("/api/letters/"+part(row.getString("id"))+"/unarchive","POST",JSONObject()) {
                                notice = "تمت استعادة المراسلة إلى الصندوق النشط."
                                refresh++
                            }
                        }) { Text("تأكيد") }
                    }, dismissButton = { TextButton(onClick = { restore = null }) { Text("إلغاء") } })
            }
            LazyColumn(Modifier.fillMaxSize(), state=listState, verticalArrangement=Arrangement.spacedBy(8.dp)){
                item {
                    Column(verticalArrangement=Arrangement.spacedBy(6.dp)) {
                        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween){
                            Text(boxes.getValue(section),Modifier.weight(1f),style=MaterialTheme.typography.headlineMedium)
                            TextButton(enabled=!busy,onClick={refresh++}){Text("تحديث القائمة")}
                        }
                        if(notice.isNotEmpty()) Text(notice, color=MaterialTheme.colorScheme.primary)
                        OutlinedTextField(query,{query=it.take(200)},Modifier.fillMaxWidth(),label={Text("بحث في المراسلات")},singleLine=true,
                            trailingIcon={TextButton(enabled=!busy,onClick={page=1;search=query.trim();refresh++}){Text("بحث")}})
                        if(section=="inbox" && !payload.optBoolean("basicInbox")){
                            TextButton(onClick={filters=!filters}){Text("تصفية الوارد")}
                            if(filters){
                                StaffChoice("المكتب المصدر",source,listOf("" to "جميع المكاتب")+officeNames){source=it;page=1}
                                StaffChoice("الأولوية",priority,listOf("" to "جميع الأولويات","normal" to "عادية","urgent" to "عاجلة","top_urgent" to "عاجلة جدًا")){priority=it;page=1}
                                TextButton(onClick={page=1;search=query.trim();refresh++}){Text("تطبيق التصفية")}
                            }
                        }
                        if(section=="outbox" || section=="archive"){
                            StaffChoice("الجهة المستلمة",recipient,listOf("" to "جميع الجهات")+officeNames){recipient=it;page=1}
                            StaffChoice("حالة المراسلة",statusFilter,listOf("" to "جميع الحالات")+statuses.toList()){statusFilter=it;page=1}
                            StaffChoice("الأولوية",priority,listOf("" to "جميع الأولويات","normal" to "عادية","urgent" to "عاجلة","top_urgent" to "عاجلة جدًا")){priority=it;page=1}
                            if(section=="outbox" && "new" in StaffSections(profile!!)) TextButton(onClick={section="new"}){Text("مراسلة جديدة")}
                        }
                        if (search.isNotBlank() || source.isNotBlank() || priority.isNotBlank() ||
                            statusFilter.isNotBlank() || recipient.isNotBlank()) {
                            TextButton(onClick={query=""; search=""; source=""; priority=""; statusFilter=""; recipient=""; page=1}) {
                                Text("مسح البحث والتصفية")
                            }
                        }
                        if (section!="inbox" || filters) {
                            StaffChoice("حجم الصفحة",pageSize.toString(),listOf(10,25,50).map { it.toString() to "$it مراسلة في الصفحة" }) {
                                pageSize=it.toInt(); page=1
                            }
                        }
                        Row(Modifier.fillMaxWidth(),verticalAlignment=androidx.compose.ui.Alignment.CenterVertically){
                            TextButton(enabled=!busy && page>1,onClick={page--}){Text("السابق")}
                            Text("صفحة $page من $pages",Modifier.weight(1f))
                            TextButton(enabled=!busy && page<pages,onClick={page++}){Text("التالي")}
                        }
                        if(letters.isEmpty())Text("لا توجد مراسلات مطابقة.")
                    }
                }
                items(letters, key = { it.getString("id") }) { row ->
                    val outgoing = section=="outbox"
                    val officeId = row.letterField(if (outgoing) "originalDestinationOfficeId" else "sourceOfficeId")
                    val date = if (section=="inbox") row.letterField("sentAt").ifEmpty { row.letterField("createdAt") }
                        else row.letterField("createdAt")
                    LetterCard(row.letterField("title"), row.letterField("referenceNumber"),
                        officeMap[officeId] ?: officeId, letterDate(date),
                        statuses[row.letterField("status")] ?: row.letterField("status"), row, outgoing) {
                            if (!busy) letter = row.getString("id")
                        }
                    if (canRestore && myOffice in row.officeIds("archivedOffices")) {
                        OutlinedButton(enabled=!busy,onClick={restore=row}) { Text("استعادة") }
                    }
                }
            }
        }else{
            Column(Modifier.verticalScroll(rememberScrollState())) { Text(profile?.optString("displayName").orEmpty(),style=MaterialTheme.typography.headlineMedium)
            Spacer(Modifier.height(12.dp))
            Row(horizontalArrangement=Arrangement.spacedBy(10.dp)){
                boxes.entries.take(2).forEach{(key,label)->GlassButton(label,Modifier.weight(1f),primary=key=="inbox"){query="";search="";page=1;section=key}}
            }
            TextButton(onClick={verifyingLetter=true}) { Text("التحقق الإلكتروني من صحة المراسلات") }
            TextButton(onClick={section="archive"}){Text("أرشيف المكتب")}
            StaffSections(profile!!).forEach { (key,label) -> GlassButton(label,Modifier.fillMaxWidth().padding(vertical=3.dp)){section=key} }; TextButton(onClick={requestPasswordChange()}){Text("تغيير كلمة المرور")} }
        }
        }
        if(letter==null && !compact)Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceEvenly){
            listOf("home" to "الرئيسية","inbox" to "الوارد","outbox" to "الصادر").forEach{(key,label)->
                val active = section == key
                TextButton(modifier=Modifier.weight(1f).semantics { selected = active },
                    colors=ButtonDefaults.textButtonColors(containerColor=if(active) Accent else Color.Transparent,
                        contentColor=if(active) Color(0xff113c3f) else Milk),
                    enabled=!busy,onClick={
                        if (active && section in boxes) scope.launch { listState.scrollToItem(0) }
                        else section=key
                    }) { Text(label) }
            }
        }
    }
}

@Composable internal fun StaffChoice(label:String,value:String,options:List<Pair<String,String>>,select:(String)->Unit){
    var expanded by remember { mutableStateOf(false) }
    Box {
        GlassButton(options.find{it.first==value}?.second?:label,Modifier.fillMaxWidth()){expanded=true}
        DropdownMenu(expanded,{expanded=false},modifier=Modifier.heightIn(max=340.dp)){
            options.forEach{(id,name)->DropdownMenuItem(text={Text(name)},onClick={select(id);expanded=false})}
        }
    }
}

@Composable
private fun PasswordPrompt(
    visible: State<Boolean>, required: Boolean, token: String,
    dismiss: () -> Unit, signedOut: () -> Unit, logout: () -> Unit
) {
    if (!required && !visible.value) return
    var current by remember { mutableStateOf("") }
    var next by remember { mutableStateOf("") }
    var repeat by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()
    val valid = current.length in 1..128 && next.isNotBlank() && next.length in 12..128 &&
        current != next && next == repeat
    val mismatch = repeat.isNotEmpty() && next != repeat
    val masking = PasswordVisualTransformation()
    AlertDialog(
        onDismissRequest = { if (!busy && !required) dismiss() },
        title = { Text("تغيير كلمة المرور") },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(current, { current = it }, enabled = !busy, singleLine = true,
                    label = { Text("كلمة المرور الحالية") }, visualTransformation = masking)
                OutlinedTextField(next, { next = it }, enabled = !busy, singleLine = true,
                    label = { Text("كلمة المرور الجديدة") }, visualTransformation = masking)
                OutlinedTextField(repeat, { repeat = it }, enabled = !busy, singleLine = true,
                    label = { Text("تأكيد كلمة المرور الجديدة") }, visualTransformation = masking, isError = mismatch)
                if (mismatch) Text("كلمتا المرور غير متطابقتين.", color = MaterialTheme.colorScheme.error)
                Text("اختر كلمة مرور جديدة من 12 إلى 128 حرفًا تختلف عن الحالية.")
                if (error.isNotBlank()) Text(error, color = MaterialTheme.colorScheme.error)
            }
        },
        confirmButton = {
            Button(enabled = valid && !busy, onClick = {
                busy = true
                error = ""
                scope.launch {
                    try {
                        staffRequest("/api/auth/password", token, "PUT",
                            JSONObject().put("password", next).put("currentPassword", current))
                        signedOut()
                    } catch (e: CancellationException) {
                        throw e
                    } catch (e: Exception) {
                        if (e is StaffError && e.status == 401) signedOut() else error = staffMessage(e)
                    } finally { busy = false }
                }
            }) { Text("حفظ وتسجيل الدخول مجددًا") }
        },
        dismissButton = {
            TextButton(enabled = !busy, onClick = { if (required) logout() else dismiss() }) {
                Text(if (required) "تسجيل الخروج" else "إلغاء")
            }
        }
    )
}







