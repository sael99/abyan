package org.abyan.correspondence

import android.Manifest
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.work.*
import com.google.android.gms.tasks.Tasks
import com.google.firebase.messaging.FirebaseMessaging
import org.json.JSONObject
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

object DevicePush {
    private val serial=Executors.newSingleThreadExecutor()
    fun prefs(c:Context)=c.getSharedPreferences("device-push",Context.MODE_PRIVATE)
    fun allowed(c:Context)=prefs(c).getBoolean("opted",false) && c.getSystemService(NotificationManager::class.java).areNotificationsEnabled()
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
        val token=Tasks.await(FirebaseMessaging.getInstance().token,20,TimeUnit.SECONDS)
        register("public",token,"",JSONObject(),false)
    }
    fun enqueue(c:Context){
        WorkManager.getInstance(c).enqueueUniqueWork("public-push",ExistingWorkPolicy.REPLACE,OneTimeWorkRequest.Builder(PublicPushWorker::class.java)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()).build())
    }
    @JvmStatic fun account(c:Context,channel:String,details:JSONObject,logout:Boolean){
        if(channel !in setOf("staff","operations","citizen"))return
        val prefs=prefs(c)
        val key=if(channel=="citizen")"citizen:"+details.optString("reference") else channel
        if(logout)prefs.edit().remove(key).commit()
        if(!logout&&!allowed(c))return
        val binding=if(logout)"" else prefs.getString(key,null)?:UUID.randomUUID().toString()
        if(!logout)prefs.edit().putString(key,binding).commit()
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
class PublicPushWorker(c:Context,p:WorkerParameters):Worker(c,p){
    override fun doWork()=try{DevicePush.syncPublic(applicationContext);Result.success()}catch(e:Exception){Result.retry()}
}
