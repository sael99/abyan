package org.abyan.correspondence

import android.content.Context
import android.app.job.JobInfo
import android.app.job.JobScheduler
import android.app.job.JobService
import android.app.job.JobParameters
import android.content.ComponentName
import android.util.AtomicFile
import kotlinx.coroutines.flow.MutableStateFlow
import java.util.concurrent.Executors
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.io.File
import java.util.concurrent.TimeUnit

internal fun strings(raw:String?):List<String> = JSONArray(raw ?: "[]").let { a -> List(a.length()){a.getString(it)} }
internal data class Article(val id:String, val kind:String, val title:String, val summary:String,
    val body:String, var images:String, val published:String)
internal data class Feed(val articles:List<Article> = emptyList(), val updated:Long? = null)

class FeedJob : JobService() {
    override fun onStartJob(params: JobParameters): Boolean {
        FeedWorker.refresh(this) { retry -> jobFinished(params, retry) }
        return true
    }
    override fun onStopJob(params: JobParameters) = true
}

internal object FeedWorker {
    val state = MutableStateFlow(Feed())
    private val executor = Executors.newSingleThreadExecutor()
    private val valid = Regex("[a-zA-Z0-9_-]{1,160}")
    private fun cache(ctx:Context) = AtomicFile(File(ctx.filesDir, "articles.json"))

    fun schedule(ctx:Context) {
        val app = ctx.applicationContext
        executor.execute {
            runCatching {
                val data = JSONObject(cache(app).readFully().decodeToString())
                state.value = Feed(data.getJSONArray("articles").records().map {
                    Article(it.getString("id"), it.getString("kind"), it.getString("title"),
                        it.getString("summary"), it.getString("body"), it.getString("images"), it.getString("published"))
                }, data.getLong("updated"))
            }
        }
        val job = JobInfo.Builder(41,ComponentName(app,FeedJob::class.java))
            .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPeriodic(TimeUnit.HOURS.toMillis(1)).build()
        requireNotNull(app.getSystemService(JobScheduler::class.java)).schedule(job)
    }

    private fun publish(ctx:Context, rows:List<Article>) {
        val feed = Feed(rows.distinctBy { it.id }.sortedByDescending { it.published }.map { it.copy() },System.currentTimeMillis())
        val items = JSONArray()
        feed.articles.forEach {
            items.put(JSONObject().put("id",it.id).put("kind",it.kind).put("title",it.title)
                .put("summary",it.summary).put("body",it.body).put("images",it.images).put("published",it.published))
        }
        val file = cache(ctx)
        val output = file.startWrite()
        try {
            output.write(JSONObject().put("updated",feed.updated).put("articles",items).toString().toByteArray())
            file.finishWrite(output)
        } catch (e:Exception) {
            file.failWrite(output)
            throw e
        }
        state.value = feed
    }

    fun refresh(ctx:Context, done:(Boolean)->Unit = {}) {
        val app = ctx.applicationContext
        executor.execute { done(runCatching { download(app) }.getOrDefault(true)) }
    }
    private fun download(applicationContext:Context):Boolean {
            val http=connection("/api/public/portal-content")
            val items=try {
                require(http.responseCode==200)
                JSONObject(http.inputStream.bufferedReader().use{it.readText()}).getJSONArray("articles")
            } finally {http.disconnect()}
            val dir=File(applicationContext.filesDir,"news-images").apply{mkdirs()}
            val rows=mutableListOf<Article>()
            val keep=mutableSetOf<String>()
            val downloads=mutableListOf<Triple<Article,String,String>>()
            var missingImage=false
            for(i in 0 until items.length()){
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
                val row = Article(id, a.getString("kind"), a.getString("title"), a.optString("summary"),
                    a.getJSONArray("body").toString(), files.toString(), a.optString("publishedAt", a.optString("updatedAt")))
                rows.add(row)
                for(k in 0 until pics.length()){
                    val img=pics.getJSONObject(k).getString("id")
                    val name="${id}_${img}.img"
                    if(!File(dir,name).exists()) downloads.add(Triple(row,img,name))
                }
            }
            // Publish the full text before waiting for images on a slow connection.
            publish(applicationContext, rows)
            for((row,img,name) in downloads){
                val pic=connection("/api/public/articles/${row.id}/images/$img?width=960")
                val tmp=File(dir,"$name.part")
                try{
                    require(pic.responseCode==200 && pic.contentType.orEmpty().startsWith("image/"))
                    pic.inputStream.use{input->tmp.outputStream().use{input.copyTo(it)}}
                    require(tmp.length()>0 && tmp.renameTo(File(dir,name)))
                    row.images=JSONArray(row.images).put(name).toString()
                }catch(e:Exception){missingImage=true}finally{tmp.delete();pic.disconnect()}
            }
            publish(applicationContext, rows)
            dir.listFiles()?.filter{it.name !in keep}?.forEach{it.delete()}
            return missingImage
    }
}
