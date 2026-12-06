package org.abyan.correspondence

import android.content.Context
import androidx.work.*
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.io.File
import java.util.concurrent.TimeUnit

internal const val ORIGIN = "https://188.245.14.17"
internal fun connection(path:String) = (URL(ORIGIN + path).openConnection() as HttpURLConnection).apply {
    connectTimeout=10000; readTimeout=20000; instanceFollowRedirects=false
}
internal fun strings(raw:String?):List<String> = JSONArray(raw ?: "[]").let { a -> List(a.length()){a.getString(it)} }
class FeedWorker(ctx:Context, params:WorkerParameters):Worker(ctx,params){
    override fun doWork():Result = synchronized(lock) {
        try {
            val http=connection("/api/public/portal-content")
            val items=try {
                require(http.responseCode==200)
                JSONObject(http.inputStream.bufferedReader().use{it.readText()}).getJSONArray("articles")
            } finally {http.disconnect()}
            val dir=File(applicationContext.filesDir,"news-images").apply{mkdirs()}
            val rows=mutableListOf<FeedDatabase.Article>()
            val keep=mutableSetOf<String>()
            val downloads=mutableListOf<Triple<FeedDatabase.Article,String,String>>()
            var missingImage=false
            for(i in 0 until items.length()){
                if(isStopped)return@synchronized Result.retry()
                val a=items.getJSONObject(i)
                if(a.getString("kind") !in setOf("news","announcement"))continue
                val id=a.getString("id")
                require(valid.matches(id))
                val files=JSONArray()
                val pics=a.optJSONArray("images")?:JSONArray()
                for(k in 0 until pics.length()){
                    val img=pics.getJSONObject(k).getString("id")
                    require(valid.matches(img))
                    val name="${id}_${img}.img"
                    keep.add(name)
                    val file=File(dir,name)
                    if(file.exists())files.put(name)
                }
                val row=FeedDatabase.Article().apply {
                    this.id=id;kind=a.getString("kind");title=a.getString("title");summary=a.optString("summary")
                    body=a.getJSONArray("body").toString();images=files.toString();published=a.optString("publishedAt",a.optString("updatedAt"))
                }
                rows.add(row)
                for(k in 0 until pics.length()){
                    val img=pics.getJSONObject(k).getString("id")
                    val name="${id}_${img}.img"
                    if(!File(dir,name).exists()) downloads.add(Triple(row,img,name))
                }
            }
            // Publish the full text before waiting for images on a slow connection.
            FeedDatabase.get(applicationContext).feed().replace(rows.distinctBy{it.id})
            for((row,img,name) in downloads){
                if(isStopped)return@synchronized Result.retry()
                val pic=connection("/api/public/articles/${row.id}/images/$img?width=960")
                val tmp=File(dir,"$name.part")
                try{
                    require(pic.responseCode==200 && pic.contentType.orEmpty().startsWith("image/"))
                    pic.inputStream.use{input->tmp.outputStream().use{input.copyTo(it)}}
                    require(tmp.length()>0 && tmp.renameTo(File(dir,name)))
                    row.images=JSONArray(row.images).put(name).toString()
                }catch(e:Exception){missingImage=true}finally{tmp.delete();pic.disconnect()}
            }
            FeedDatabase.get(applicationContext).feed().replace(rows.distinctBy{it.id})
            dir.listFiles()?.filter{it.name !in keep}?.forEach{it.delete()}
            if(missingImage) Result.retry() else Result.success()
        }catch(e:Exception){ Result.retry() }
    }
    companion object{
        private val valid=Regex("[a-zA-Z0-9_-]{1,160}")
        private val lock=Any()
        private val online=Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()
        fun refresh(ctx:Context) = WorkManager.getInstance(ctx).enqueueUniqueWork("feed-now",ExistingWorkPolicy.KEEP,OneTimeWorkRequest.Builder(FeedWorker::class.java).setConstraints(online).build())
        fun schedule(ctx:Context){
            WorkManager.getInstance(ctx).enqueueUniquePeriodicWork("feed-periodic",ExistingPeriodicWorkPolicy.KEEP,PeriodicWorkRequest.Builder(FeedWorker::class.java,1,TimeUnit.HOURS).setConstraints(online).build())
            refresh(ctx)
        }
    }
}
