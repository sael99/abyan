package org.abyan.correspondence

import android.app.NotificationManager
import android.content.Context

import com.google.android.gms.tasks.Tasks
import com.google.firebase.messaging.FirebaseMessaging
import org.json.JSONObject
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

object DevicePush {
    const val available = true
    fun configure(c:Context) {
        val app = c.applicationContext
        val messaging = FirebaseMessaging.getInstance()
        val optedIn = allowed(app)
        if (messaging.isAutoInitEnabled != optedIn) messaging.isAutoInitEnabled = optedIn
        val config = com.google.firebase.remoteconfig.FirebaseRemoteConfig.getInstance()
        LauncherIcon.apply(app, config)
        config.fetchAndActivate().addOnSuccessListener { LauncherIcon.apply(app, config) }
    }
    private val serial=Executors.newSingleThreadExecutor()
    fun prefs(c:Context)=c.getSharedPreferences("device-push",Context.MODE_PRIVATE)
    fun allowed(c:Context)=prefs(c).getBoolean("opted",false) && c.getSystemService(NotificationManager::class.java)?.areNotificationsEnabled() == true
    private fun register(channel:String,token:String,binding:String,details:JSONObject,remove:Boolean){
        val http=connection("/api/push/subscription")
        try{
            http.requestMethod=if(remove)"DELETE" else "POST"
            http.doOutput=true;http.setRequestProperty("Content-Type","application/json")
            val bearer=details.optString("session")
            if(bearer.isNotEmpty())http.setRequestProperty("Authorization","Bearer $bearer")
            val body=JSONObject().put("channel",channel).put("token",token).put("binding",binding)
            for(k in listOf("reference","code","phone"))if(details.has(k))body.put(k,details.getString(k))
            http.outputStream.use{it.write(body.toString().toByteArray())}
            check(http.responseCode==204)
        }finally{http.disconnect()}
    }
    fun syncPublic(c:Context){
        if(!allowed(c))return
        val messaging = FirebaseMessaging.getInstance()
        if (!messaging.isAutoInitEnabled) messaging.isAutoInitEnabled = true
        val token=Tasks.await(messaging.token,20,TimeUnit.SECONDS)
        register("public",token,"",JSONObject(),false)
    }
    fun enqueue(c:Context){
        val app = c.applicationContext
        serial.execute { runCatching { syncPublic(app) } }
    }
    private fun dismiss(c: Context, key: String) {
        val manager = c.getSystemService(NotificationManager::class.java) ?: return
        manager.activeNotifications.filter { it.notification.extras?.getString("abyanAccount") == key }
            .forEach { manager.cancel(it.tag, it.id) }
    }
    @JvmStatic @Synchronized fun account(c:Context,channel:String,details:JSONObject,logout:Boolean){
        if(channel !in setOf("staff","operations","citizen"))return
        val prefs=prefs(c)
        val key=if(channel=="citizen")"citizen:"+details.optString("reference") else channel
        if(logout){
            // A user who never subscribed must not request an FCM token on logout.
            if (!prefs.contains(key)) return
            prefs.edit().remove(key).remove(key+":owner").apply()
            dismiss(c, key)
        }
        if(!logout && channel=="staff"){
            val uid=details.optString("uid")
            if(uid.isBlank() || prefs.getString("staff:owner",null)!=uid){
                prefs.edit().remove("staff").putString("staff:owner",uid).apply()
                dismiss(c,"staff")
            }
        }
        if(!logout&&!allowed(c))return
        val binding=if(logout)"" else prefs.getString(key,null)?:UUID.randomUUID().toString()
        if(!logout)prefs.edit().putString(key,binding).apply()
        serial.execute{
            try{
                val token=Tasks.await(FirebaseMessaging.getInstance().token,20,TimeUnit.SECONDS)
                register(channel,token,binding,details,logout)
            }catch(e:Exception){android.util.Log.w("Abyan","Device subscription pending")}
        }
    }
    @JvmStatic fun accepts(c:Context,kind:String,id:String?,binding:String?):Boolean{
        if(!allowed(c))return false
        val key=when(kind){"letter"->"staff";"operations"->"operations";"citizen"->"citizen:"+id;else->return true}
        return !binding.isNullOrEmpty() && prefs(c).getString(key,null)==binding
    }
}
