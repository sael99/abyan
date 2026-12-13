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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalLayoutDirection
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
    private val network by lazy { getSystemService(ConnectivityManager::class.java) }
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
                MaterialTheme(
                    colorScheme = darkColorScheme(
                        primary = Accent, onPrimary = Color(0xff113c3f),
                        secondary = Accent, background = Color(0xff123539),
                        surface = Color(0xff163a3e), onSurface = Milk,
                        onSurfaceVariant = Color(0xffd0e4e3), outline = Color(0xff89a9ab),
                        surfaceContainer = Color(0xff20474a), surfaceContainerHigh = Color(0xff264e51)
                    ),
                    shapes = Shapes(
                        large = androidx.compose.foundation.shape.RoundedCornerShape(22.dp),
                        extraLarge = androidx.compose.foundation.shape.RoundedCornerShape(22.dp)
                    )
                ) {
                    CompositionLocalProvider(LocalContentColor provides Milk) {
                        Box(Modifier.fillMaxSize()) {
                            Landscape(rotate = false)
                            Column(Modifier.fillMaxSize().safeDrawingPadding().imePadding()) {
                                Text(
                                    "منصة أبين للمراسلات",
                                    Modifier.fillMaxWidth().background(Color(0xd014373a)).padding(horizontal = 18.dp, vertical = 12.dp),
                                    style = MaterialTheme.typography.titleLarge,
                                    fontWeight = androidx.compose.ui.text.font.FontWeight.Bold
                                )
                                GlassPanel(Modifier.padding(12.dp)) {
                                    if (token.isEmpty()) Login()
                                    else if (!online) Text("انقطع الاتصال. سيُعاد التحقق من الجلسة عند عودة الإنترنت.")
                                    else key(token) { Workspace() }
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
        DevicePush.account(this,"staff",JSONObject().put("session",token),true)
        token = ""
    }
    @Composable private fun Login() {
        var email by remember { mutableStateOf("") }
        var password by remember { mutableStateOf("") }
        var office by remember { mutableStateOf("") }
        var role by remember { mutableStateOf("clerk") }
        var byOffice by remember { mutableStateOf(true) }
        var offices by remember { mutableStateOf(emptyList<JSONObject>()) }
        var refresh by remember { mutableIntStateOf(0) }
        var error by remember { mutableStateOf("") }
        var busy by remember { mutableStateOf(false) }
        val scope = rememberCoroutineScope()
        LaunchedEffect(online,refresh) {
            if (online) try { offices=staffRequest("/api/offices").optJSONArray("offices").records();error="" }
            catch(e: CancellationException){throw e} catch(e:Exception){error=staffMessage(e)}
        }
        Column(Modifier.verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(10.dp)) {
            Text("دخول الموظفين",style=MaterialTheme.typography.headlineMedium)
            if(!online) Text("تسجيل الدخول متاح عند الاتصال بالإنترنت.")
            TextButton(onClick={byOffice=!byOffice}){Text(if(byOffice)"الدخول بالبريد الإلكتروني" else "الدخول بالمكتب والصفة")}
            if(byOffice){
                StaffChoice("المكتب",office,offices.map{it.optString("id") to it.optString("nameAr")}){office=it}
                StaffChoice("الصفة",role,listOf("clerk" to "سكرتارية المكتب","manager" to "مدير المكتب")){role=it}
                if(online && offices.isEmpty()) TextButton(onClick={refresh++}){Text("تحديث المكاتب")}
            } else OutlinedTextField(email,{email=it},label={Text("البريد الإلكتروني")},singleLine=true)
            OutlinedTextField(password,{password=it},label={Text("كلمة المرور")},singleLine=true,visualTransformation=PasswordVisualTransformation())
            if(error.isNotBlank()) Text(error)
            Button(enabled=online&&!busy&&password.isNotBlank()&&(if(byOffice)office else email).isNotBlank(),onClick={
                busy=true
                scope.launch {
                    try {
                        val body=JSONObject().put("password",password)
                        if(byOffice)body.put("officeId",office).put("role",role) else body.put("email",email.trim())
                        token=staffRequest("/api/auth/login",method="POST",body=body).getString("token")
                    } catch(e:CancellationException){throw e} catch(e:Exception){error=staffMessage(e)} finally {busy=false}
                }
            }) {Text(if(busy)"جارٍ الدخول…" else "تسجيل الدخول")}
        }
    }

    @Composable private fun ColumnScope.Workspace(){
        var section by remember { mutableStateOf("home") }
        var showSections by remember { mutableStateOf(false) }
        var letter by remember { mutableStateOf(pendingLetter) }
        LaunchedEffect(pendingLetter){pendingLetter?.let{letter=it}}
        var priority by remember { mutableStateOf("") }
        var source by remember { mutableStateOf("") }
        var officeNames by remember { mutableStateOf(emptyList<Pair<String,String>>()) }
        var filters by remember { mutableStateOf(false) }
        var profile by remember { mutableStateOf<JSONObject?>(null) }
        var data by remember { mutableStateOf<JSONObject?>(null) }
        var error by remember { mutableStateOf("") }
        var query by remember { mutableStateOf("") }
        var search by remember { mutableStateOf("") }
        var page by remember { mutableIntStateOf(1) }
        var refresh by remember { mutableIntStateOf(0) }
        var input by remember(section,letter) { mutableStateOf("") }
        var oldPassword by remember { mutableStateOf("") }
        var busy by remember { mutableStateOf(false) }
        var action by remember(letter){mutableStateOf("")}
        val scope=rememberCoroutineScope()
        fun handle(e:Exception){ if(e is CancellationException)throw e; if(e is StaffError && e.status==401)signOut() else error=staffMessage(e) }
        fun back(){ if(letter!=null){letter=null;pendingLetter=null} else section="home" }
        BackHandler(enabled=(letter!=null || section!="home") && profile?.optBoolean("mustChangePassword")!=true){back()}
        LaunchedEffect(section,letter,refresh,search,page,priority,source){
            data=null;error=""
            try {
                val me=staffRequest("/api/auth/me",token).getJSONObject("user")
                if(profile==null && !me.optBoolean("mustChangePassword"))DevicePush.account(this@StaffActivity,"staff",JSONObject().put("session",token),false)
                profile=me
                if(me.optBoolean("mustChangePassword")){section="password";letter=null;return@LaunchedEffect}
                if(officeNames.isEmpty())officeNames=staffRequest("/api/offices",token).optJSONArray("offices").records().map{it.getString("id") to it.optString("nameAr")}
                val id=letter
                data=when{
                    id!=null -> staffRequest("/api/letters/"+part(id),token)
                    section=="inbox" -> staffRequest("/api/inbox?page=$page&size=25&search="+part(search)+"&priority="+part(priority)+"&source="+part(source),token)
                    section in boxes -> staffRequest("/api/letters?box=$section&search="+part(search),token)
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
            if(profile != null && profile?.optBoolean("mustChangePassword") != true) Box {
                TextButton(enabled=!busy,onClick={showSections=true}){Text("الأقسام")}
                DropdownMenu(expanded=showSections,onDismissRequest={showSections=false},modifier=Modifier.heightIn(max=380.dp)){
                    val destinations = mapOf("home" to "الرئيسية") + boxes + StaffSections(profile!!) + ("password" to "تغيير كلمة المرور")
                    destinations.forEach { (key,label) ->
                        DropdownMenuItem(text={Text(label)},onClick={
                            showSections=false;pendingLetter=null;letter=null;section=key;query="";search="";page=1
                        })
                    }
                }
            }
            TextButton(enabled=!busy,onClick={
                mutate("/api/auth/logout","POST",null){signOut()}
            }){Text("تسجيل الخروج")}
        }
        if(error.isNotBlank()){Text(error);TextButton(onClick={refresh++}){Text("إعادة التحميل")}}
        if(profile==null){if(error.isBlank())CircularProgressIndicator();return}
        if(section=="password"){
            OutlinedTextField(oldPassword,{oldPassword=it},label={Text("كلمة المرور الحالية")},visualTransformation=PasswordVisualTransformation())
            OutlinedTextField(input,{input=it},label={Text("كلمة المرور الجديدة")},visualTransformation=PasswordVisualTransformation())
            Button(enabled=!busy&&input.length in 12..128,onClick={mutate("/api/auth/password","PUT",JSONObject().put("password",input).put("currentPassword",oldPassword)){signOut()}}){Text("حفظ وتسجيل الدخول مجددًا")}
            return
        }

        val currentLetter = data?.optJSONObject("letter")

        Column(Modifier.weight(1f).fillMaxWidth()){
        if (data==null || (letter!=null && currentLetter?.optString("id")!=letter)){
            if(error.isBlank()) CircularProgressIndicator()
        }else if(letter!=null){
            val item=requireNotNull(currentLetter)
            Column(Modifier.verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(8.dp)){
                Text(item.optString("title"),style=MaterialTheme.typography.headlineSmall)
                Text(item.optString("referenceNumber"))
                Text(item.optString("body"))
                val status=item.optString("status")
                Text(statuses[status]?:status)
                val me=profile!!
                val own=item.optString("authorUid")==me.optString("uid")
                val source=item.optString("sourceOfficeId")==me.optString("officeId")
                val actions=buildList {
                    if(status=="draft" && own)add("submit" to "إحالة للاعتماد")
                    if(status=="pending" && source && me.optBoolean("canApprove"))add("approve" to "اعتماد المراسلة")
                    if(status=="approved" && source && (own||me.optString("role")=="manager"))add("send" to "إرسال المراسلة")
                }
                actions.forEach{(key,label)->OutlinedButton(enabled=!busy,onClick={action=key}){Text(label)}}
                if(action.isNotEmpty())AlertDialog(onDismissRequest={action=""},title={Text(actions.find{it.first==action}?.second.orEmpty())},text={Text("تأكيد الإجراء على هذه المراسلة؟")},confirmButton={TextButton(onClick={val key=action;action="";mutate("/api/letters/"+part(item.getString("id"))+"/"+key,"POST",JSONObject()){refresh++}}){Text("تأكيد")}},dismissButton={TextButton(onClick={action=""}){Text("إلغاء")}})
                StaffLetterTools(token,me,item,data?.optJSONObject("caseView"),{refresh++},{letter=it},{signOut()})
                data?.optJSONArray("attachments").records().forEach{att->StaffAttachment(token,item.getString("id"),att)}
            }
        }else if(section in StaffSections(profile!!)){ StaffModule(section,token,profile!!,{letter=it},{signOut()}) }else if(section in boxes){
            Text(boxes.getValue(section),style=MaterialTheme.typography.headlineMedium)
            OutlinedTextField(query,{query=it},label={Text("بحث في المراسلات")},singleLine=true,trailingIcon={TextButton(onClick={page=1;search=query.trim()}){Text("بحث")}})
            if(section=="inbox"){
                TextButton(onClick={filters=!filters}){Text("تصفية الوارد")}
                if(filters){
                    StaffChoice("المكتب المصدر",source,listOf("" to "جميع المكاتب")+officeNames){source=it;page=1}
                    StaffChoice("الأولوية",priority,listOf("" to "جميع الأولويات","normal" to "عادية","urgent" to "عاجلة","top_urgent" to "عاجلة جدًا")){priority=it;page=1}
                }
            }
            if(section=="inbox")Row{
                TextButton(enabled=page>1,onClick={page--}){Text("السابق")}
                TextButton(enabled=page*25<(data?.optInt("total")?:0),onClick={page++}){Text("التالي")}
            }
            val letters=data?.optJSONArray("letters").records()
            if(letters.isEmpty())Text("لا توجد مراسلات مطابقة.")
            LazyColumn(verticalArrangement=Arrangement.spacedBy(8.dp)){
                items(letters){row->GlassPanel(click={letter=row.getString("id")}){
                    Column{Text(row.optString("title"),style=MaterialTheme.typography.titleMedium); Text(listOfNotNull(officeNames.find{it.first==row.optString("sourceOfficeId")}?.second,row.optString("sentAt",row.optString("createdAt")).take(10).ifBlank{null}).joinToString(" · "));Text(row.optString("referenceNumber")+" · "+(statuses[row.optString("status")]?:row.optString("status")))}
                }}
            }
        }else{
            Column(Modifier.verticalScroll(rememberScrollState())) { Text(profile?.optString("displayName").orEmpty(),style=MaterialTheme.typography.headlineMedium)
            Spacer(Modifier.height(12.dp))
            Row(horizontalArrangement=Arrangement.spacedBy(10.dp)){
                boxes.entries.take(2).forEach{(key,label)->GlassButton(label,Modifier.weight(1f),primary=key=="inbox"){query="";search="";page=1;section=key}}
            }
            TextButton(onClick={section="archive"}){Text("أرشيف المكتب")}
            StaffSections(profile!!).forEach { (key,label) -> GlassButton(label,Modifier.fillMaxWidth().padding(vertical=3.dp)){section=key} }; TextButton(onClick={section="password"}){Text("تغيير كلمة المرور")} }
        }
        }
        if(letter==null)Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceEvenly){
            listOf("home" to "الرئيسية","inbox" to "الوارد","outbox" to "الصادر").forEach{(key,label)->
                TextButton(enabled=!busy,onClick={page=1;query="";search="";section=key}){Text(label)}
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
