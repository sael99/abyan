package org.abyan.correspondence

import android.Manifest
import android.app.NotificationManager
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.runtime.key
import androidx.compose.ui.Alignment
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import kotlinx.coroutines.launch
import androidx.compose.foundation.Image
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import java.io.File
import java.text.DateFormat
import java.util.Date
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

class NewsActivity: ComponentActivity(){
    private var target by mutableStateOf<String?>(null)
    private var notice by mutableStateOf(false)
    private val permission=registerForActivityResult(ActivityResultContracts.RequestPermission()){granted->
        DevicePush.prefs(this).edit().putBoolean("opted",granted).apply()
        if(granted)DevicePush.enqueue(this)
    }
    private fun enable(){
        notice=false;DevicePush.prefs(this).edit().putBoolean("asked",true).apply()
        if(Build.VERSION.SDK_INT>=33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)
            permission.launch(Manifest.permission.POST_NOTIFICATIONS)
        else {DevicePush.prefs(this).edit().putBoolean("opted",true).apply();DevicePush.enqueue(this)}
    }
    override fun onCreate(state:Bundle?){
        super.onCreate(state)
        target=state?.getString("article")?:intent.getStringExtra("article")
        notice=DevicePush.available && !DevicePush.prefs(this).getBoolean("asked",false)
        FeedWorker.schedule(this)
        DevicePush.configure(this)
        setContent { CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl){
            AbyanTheme{ Screen() }
        }}
    }
    private val network = object:android.net.ConnectivityManager.NetworkCallback(){
        override fun onAvailable(network:android.net.Network){ FeedWorker.refresh(applicationContext) }
    }
    override fun onStart(){
        super.onStart()
        requireNotNull(getSystemService(android.net.ConnectivityManager::class.java)).registerDefaultNetworkCallback(network)
    }
    override fun onStop(){
        requireNotNull(getSystemService(android.net.ConnectivityManager::class.java)).unregisterNetworkCallback(network)
        super.onStop()
    }
    override fun onResume(){super.onResume();FeedWorker.refresh(this);if(DevicePush.allowed(this))DevicePush.enqueue(this)}
    override fun onSaveInstanceState(out:Bundle){super.onSaveInstanceState(out);out.putString("article",target)}
    override fun onNewIntent(intent:Intent){super.onNewIntent(intent);setIntent(intent);target=intent.getStringExtra("article");FeedWorker.refresh(this)}
    private fun service(path:String){
        val uri=Uri.parse(ORIGIN+path)
        val screen=if(uri.path=="/correspondence/")StaffActivity::class.java else if(uri.path in setOf("/services/complaints/apply","/services/track"))CitizenActivity::class.java else {
            startActivity(Intent(Intent.ACTION_VIEW, uri))
            return
        }
        startActivity(Intent(this,screen).setData(uri))
    }
    @Composable private fun Screen(){
        val feed by FeedWorker.state.collectAsState()
        val articles = feed.articles
        val updated = feed.updated
        var section by rememberSaveable {mutableStateOf("home")}
        val drawer=rememberDrawerState(DrawerValue.Closed)
        val scope=rememberCoroutineScope()
        val article=articles.find{it.id==target}
        val settings={
            if(!DevicePush.available) android.widget.Toast.makeText(this,"التنبيهات الفورية تتطلب إعداد Firebase لهذه النسخة",android.widget.Toast.LENGTH_LONG).show()
            else if(!DevicePush.prefs(this).getBoolean("opted",false)) enable()
            else startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,packageName))
        }
        val applyPath="/services/complaints/apply"
        val links=listOf("الرئيسية" to "home","الأخبار" to "news","الإعلانات" to "announcement",
            "تقديم طلب أو شكوى" to applyPath,"متابعة طلب" to "/services/track",
            "دليل الخدمات" to "/services","دليل الجهات" to "/offices","المديريات" to "/directorates",
            "تواصل معنا" to "/contact","الخصوصية والمساعدة" to "/privacy",
            "تسجيل الدخول إلى المنصة" to "/correspondence/","إعدادات الإشعارات" to "settings",
            "عن محافظة أبين" to "/about")
        fun open(page:String){
            when(page){
                "home","news","announcement","/services","/offices","/directorates","/contact","/privacy","/about"->{target=null;section=page}
                "settings"->settings()
                else->service(page)
            }
        }
        BackHandler(drawer.isOpen || target!=null || section!="home"){
            if(drawer.isOpen)scope.launch{drawer.close()} else if(target!=null)target=null else section="home"
        }
        CompositionLocalProvider(LocalContentColor provides Milk){
            ModalNavigationDrawer(drawerState=drawer,drawerContent={
                ModalDrawerSheet(modifier=Modifier.widthIn(max=320.dp),drawerContainerColor=Color(0xfa123539),drawerContentColor=Milk){
                    Column(Modifier.fillMaxHeight().verticalScroll(rememberScrollState()).padding(16.dp),verticalArrangement=Arrangement.spacedBy(7.dp)){
                        Text("بوابة أبين الرقمية",style=MaterialTheme.typography.headlineSmall)
                        links.forEach{(label,page)->GlassButton(label,Modifier.fillMaxWidth(),page==section){
                            scope.launch{drawer.close()};open(page)
                        }}
                    }
                }
            }){
                Box(Modifier.fillMaxSize()){
                    Landscape(section=="home" && target==null)
                    Column(Modifier.safeDrawingPadding().fillMaxSize()){
                        Row(Modifier.fillMaxWidth().background(Color(0xd014373a)).padding(horizontal=14.dp,vertical=8.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)){
                            IconButton(onClick={scope.launch{drawer.open()}},modifier=Modifier.semantics{contentDescription="فتح القائمة الجانبية"}){
                                Column(verticalArrangement=Arrangement.spacedBy(4.dp)){repeat(3){Spacer(Modifier.size(21.dp,2.dp).background(Milk))}}
                            }
                            Text("بوابة أبين الرقمية",Modifier.weight(1f),style=MaterialTheme.typography.titleLarge,fontWeight=FontWeight.Bold)
                            GlassButton("دخول الموظفين"){open("/correspondence/")}
                        }
                        key(section,target){
                            if(section.startsWith("/") && target==null) PortalDirectory(section,::open)
                            else LazyColumn(Modifier.fillMaxSize(),contentPadding=PaddingValues(16.dp),verticalArrangement=Arrangement.spacedBy(14.dp)){
                                if(target!=null){
                                    item{GlassButton("العودة إلى الأخبار والإعلانات"){target=null}}
                                    if(article==null)item{GlassPanel{Text("المادة غير متاحة في النسخة المحفوظة.")}}
                                    else item{GlassPanel{
                                        Text(article.title,style=MaterialTheme.typography.headlineSmall);Text(article.published.take(10),color=Accent)
                                        Text(article.summary);strings(article.images).forEach{Picture(it,article.title)}
                                        strings(article.body).forEach{Text(it,style=MaterialTheme.typography.bodyLarge)}
                                    }}
                                }else{
                                    if(section=="home"){
                                        item{GlassPanel{
                                            Text("السلطة المحلية لمحافظة أبين",color=Accent)
                                            Text("أبين أولاً",style=MaterialTheme.typography.displayMedium,fontWeight=FontWeight.Bold)
                                            Text("هيبةٌ تُصان، وتنميةٌ تُبنى.",style=MaterialTheme.typography.titleMedium)
                                            Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                                                GlassButton("إرسال بلاغ",Modifier.weight(1f),true){open("$applyPath?kind=report")}
                                                GlassButton("متابعة بلاغ",Modifier.weight(1f)){open("/services/track")}
                                            }
                                        }}
                                        item{GlassPanel{
                                            Text("الوصول السريع",style=MaterialTheme.typography.titleLarge)
                                            GlassButton("تقديم طلب أو شكوى",Modifier.fillMaxWidth(),true){open(applyPath)}
                                            Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                                                GlassButton("متابعة طلب",Modifier.weight(1f)){open("/services/track")}
                                                GlassButton("تسجيل الدخول",Modifier.weight(1f)){open("/correspondence/")}
                                            }
                                        }}
                                    }
                                    for(kind in if(section=="home")listOf("news","announcement") else listOf(section)){
                                        item{GlassPanel{
                                            Row(verticalAlignment=Alignment.CenterVertically){
                                                Text(if(kind=="news")"آخر أخبار المحافظة" else "الإعلانات والمواعيد المهمة",Modifier.weight(1f),style=MaterialTheme.typography.titleLarge)
                                                if(section=="home")GlassButton("عرض الكل"){open(kind)}
                                            }
                                            Text(updated?.let{"آخر تحديث "+DateFormat.getDateTimeInstance().format(Date(it))}?:"اتصل بالإنترنت مرة لتحميل الأخبار.",style=MaterialTheme.typography.bodySmall)
                                        }}
                                        val rows=articles.filter{it.kind==kind}
                                        if(rows.isEmpty() && updated!=null)item{GlassPanel{Text("لا توجد مواد منشورة في هذا القسم.")}}
                                        items(if(section=="home")rows.take(3) else rows,key={it.id}){a->GlassPanel(click={target=a.id}){
                                            strings(a.images).firstOrNull()?.let{Picture(it,a.title)}
                                            Text(a.title,style=MaterialTheme.typography.titleLarge,fontWeight=FontWeight.Bold)
                                            Text(a.summary);Text(a.published.take(10),color=Accent)
                                        }}
                                    }
                                    if(section=="home")item{GlassPanel{
                                        Text("ما الذي تبحث عنه؟",style=MaterialTheme.typography.titleLarge)
                                        links.filter{it.second in setOf("/services","/offices","/contact","/directorates","/about")}.forEach{(label,path)->GlassButton(label,Modifier.fillMaxWidth()){open(path)}}
                                    }}
                                }
                            }
                        }
                    }
                }
            }
        }
        if(notice)AlertDialog(onDismissRequest={dismissPrompt()},title={Text("إشعارات أبين")},text={Text("هل ترغب في تنبيهك عند نشر أخبار وإعلانات أبين؟")},confirmButton={TextButton(onClick={enable()}){Text("تفعيل التنبيهات")}},dismissButton={TextButton(onClick={dismissPrompt()}){Text("لاحقًا")}})
    }
    private fun dismissPrompt(){notice=false;DevicePush.prefs(this).edit().putBoolean("asked",true).apply()}
    @Composable private fun Picture(name:String,title:String){
        val bitmap by produceState<android.graphics.Bitmap?>(null,name){value=withContext(Dispatchers.IO){BitmapFactory.decodeFile(File(File(filesDir,"news-images"),name).path)}}
        bitmap?.let{Image(it.asImageBitmap(),title,Modifier.fillMaxWidth().height(170.dp),contentScale=ContentScale.Crop)}
    }
}
