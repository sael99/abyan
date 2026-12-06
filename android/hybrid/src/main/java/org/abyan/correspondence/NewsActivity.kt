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
import androidx.compose.foundation.Image
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.livedata.observeAsState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import com.google.firebase.remoteconfig.FirebaseRemoteConfig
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
        notice=!DevicePush.prefs(this).getBoolean("asked",false)
        FeedWorker.schedule(this)
        runCatching { val rc=FirebaseRemoteConfig.getInstance(); LauncherIcon.apply(this,rc);rc.fetchAndActivate().addOnSuccessListener{LauncherIcon.apply(this,rc)} }
        setContent { CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl){
            MaterialTheme(colorScheme=lightColorScheme(primary=Color(0xff07594c),surface=Color(0xfff9faf7))){ Screen() }
        }}
    }
    private val network = object:android.net.ConnectivityManager.NetworkCallback(){
        override fun onAvailable(network:android.net.Network){ FeedWorker.refresh(applicationContext) }
    }
    override fun onStart(){
        super.onStart()
        getSystemService(android.net.ConnectivityManager::class.java).registerDefaultNetworkCallback(network)
    }
    override fun onStop(){
        getSystemService(android.net.ConnectivityManager::class.java).unregisterNetworkCallback(network)
        super.onStop()
    }
    override fun onResume(){super.onResume();FeedWorker.refresh(this);if(DevicePush.allowed(this))DevicePush.enqueue(this)}
    override fun onSaveInstanceState(out:Bundle){super.onSaveInstanceState(out);out.putString("article",target)}
    override fun onNewIntent(intent:Intent){super.onNewIntent(intent);setIntent(intent);target=intent.getStringExtra("article");FeedWorker.refresh(this)}
    private fun service(path:String){startActivity(Intent(this,PortalActivity::class.java).setData(Uri.parse(ORIGIN+path)))}
    @Composable private fun Screen(){
        val dao=remember {FeedDatabase.get(this).feed()}
        val articles by remember{dao.articles()}.observeAsState(emptyList())
        val updated by remember{dao.updated()}.observeAsState()
        var section by rememberSaveable {mutableStateOf("news")}
        var services by remember {mutableStateOf(false)}
        val article=articles.find{it.id==target}
        BackHandler(target!=null){target=null}
        Surface(Modifier.fillMaxSize()){
            LazyColumn(Modifier.safeDrawingPadding().fillMaxSize(),contentPadding=PaddingValues(18.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
                item {Text("بوابة أبين",style=MaterialTheme.typography.headlineMedium,color=MaterialTheme.colorScheme.primary)}
                if(target!=null){
                    item{TextButton(onClick={target=null}){Text("العودة إلى الأخبار والإعلانات")}}
                    if(article==null)item{Text("المادة غير متاحة في النسخة المحفوظة.")} else{
                        item{Text(article.title,style=MaterialTheme.typography.headlineSmall);Text(article.published.take(10));Text(article.summary)}
                        items(strings(article.images)){Picture(it,article.title)}
                        items(strings(article.body)){Text(it,style=MaterialTheme.typography.bodyLarge)}
                    }
                }else{
                    item{Row{TextButton(onClick={section="news"}){Text("الأخبار")};TextButton(onClick={section="announcement"}){Text("الإعلانات")};TextButton(onClick={services=true}){Text("الخدمات")}}}
                    item{Text(if(section=="news")"أخبار المحافظة" else "الإعلانات",style=MaterialTheme.typography.titleLarge)
                        Text(updated?.let{"آخر تحديث "+DateFormat.getDateTimeInstance().format(Date(it))}?:"اتصل بالإنترنت مرة لتحميل الأخبار.",style=MaterialTheme.typography.bodySmall)}
                    if(updated!=null && articles.none{it.kind==section})item{Text("لا توجد مواد منشورة في هذا القسم.")}
                    items(articles.filter{it.kind==section},key={it.id}){a->Card(Modifier.fillMaxWidth().clickable{target=a.id}){
                        Column(Modifier.padding(14.dp),verticalArrangement=Arrangement.spacedBy(6.dp)){
                            strings(a.images).firstOrNull()?.let{Picture(it,a.title)}
                            Text(a.title,style=MaterialTheme.typography.titleMedium);Text(a.summary);Text(a.published.take(10),style=MaterialTheme.typography.bodySmall)
                        }
                    }}
                }
            }
        }
        if(notice)AlertDialog(onDismissRequest={dismissPrompt()},title={Text("إشعارات أبين")},text={Text("هل ترغب في تنبيهك عند نشر أخبار وإعلانات أبين؟")},confirmButton={TextButton(onClick={enable()}){Text("تفعيل التنبيهات")}},dismissButton={TextButton(onClick={dismissPrompt()}){Text("لاحقًا")}})
        if(services)AlertDialog(onDismissRequest={services=false},title={Text("الخدمات")},text={Column{
            listOf("متابعة طلب" to "/services/track","المراسلات الحكومية" to "/correspondence/","غرف العمليات" to "/operations/","بوابة الخدمات" to "/services").forEach{(label,path)->TextButton(onClick={services=false;service(path)}){Text(label)}}
            TextButton(onClick={services=false;if(!DevicePush.prefs(this@NewsActivity).getBoolean("opted",false))enable() else startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,packageName))}){Text("إعدادات الإشعارات")}
        }},confirmButton={TextButton(onClick={services=false}){Text("إغلاق")}})
    }
    private fun dismissPrompt(){notice=false;DevicePush.prefs(this).edit().putBoolean("asked",true).apply()}
    @Composable private fun Picture(name:String,title:String){
        val bitmap by produceState<android.graphics.Bitmap?>(null,name){value=withContext(Dispatchers.IO){BitmapFactory.decodeFile(File(File(filesDir,"news-images"),name).path)}}
        bitmap?.let{Image(it.asImageBitmap(),title,Modifier.fillMaxWidth().height(170.dp),contentScale=ContentScale.Crop)}
    }
}
