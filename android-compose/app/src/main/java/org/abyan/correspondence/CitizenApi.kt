package org.abyan.correspondence

import android.content.ContentResolver
import android.net.Uri
import android.provider.OpenableColumns
import org.json.JSONObject
import java.net.HttpURLConnection
import java.util.UUID
import java.io.IOException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

internal object CitizenApi {
    private const val limit = 5 * 1024 * 1024
    private val types = mapOf("application/pdf" to "pdf","image/jpeg" to "jpg","image/png" to "png")

    private fun checked(c:HttpURLConnection) {
        if(c.responseCode !in 200..299){
            val text=c.errorStream?.bufferedReader()?.use{it.readText()}.orEmpty()
            val message=runCatching{JSONObject(text).getString("error")}.getOrDefault("تعذّر إتمام الطلب. حاول مجددًا.")
            if(c.responseCode==401) throw StaffError(401,message)
            throw IllegalArgumentException(message)
        }
    }
    private suspend fun <T> request(path:String,block:(HttpURLConnection)->T):T = withContext(Dispatchers.IO){
        val c=connection("/api/citizen/$path")
        try{block(c)}catch(e:StaffError){throw e}catch(e:IOException){throw IllegalStateException("تعذّر الاتصال بالمنصة. أعد المحاولة عند عودة الإنترنت.",e)}finally{c.disconnect()}
    }
    private fun writeJson(c:HttpURLConnection,body:JSONObject){
        c.requestMethod="POST"; c.doOutput=true; c.setRequestProperty("Content-Type","application/json")
        c.outputStream.use{it.write(body.toString().toByteArray())}
    }
    suspend fun json(path:String,body:JSONObject?=null):JSONObject=request(path){c->
        if(body!=null)writeJson(c,body)
        checked(c)
        JSONObject(c.inputStream.bufferedReader().use{it.readText()})
    }
    fun fileMeta(cr:ContentResolver,uri:Uri):JSONObject{
        require(uri.scheme=="content"){"اختر ملفًا من الجهاز."}
        val mime=cr.getType(uri).orEmpty()
        require(mime in types){"اختر ملف PDF أو JPEG أو PNG."}
        var name="attachment."+types[mime]
        cr.query(uri,arrayOf(OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE),null,null,null)?.use{q->
            if(q.moveToFirst()){name=q.getString(0)?:name;require(q.isNull(1)||q.getLong(1)<=limit){"الحد الأقصى لكل مرفق 5 ميغابايت."}}
        }
        return JSONObject().put("uri",uri.toString()).put("name",name).put("mime",mime)
    }
    suspend fun upload(cr:ContentResolver,file:JSONObject,credentials:JSONObject)=request("files"){c->
        sendFile(c,cr,file,credentials)
        checked(c)
    }
    suspend fun staffUpload(cr:ContentResolver,reference:String,token:String,file:JSONObject,shared:Boolean) =
        request("requests/${part(reference)}/files") { c ->
            c.setRequestProperty("Authorization","Bearer $token")
            sendFile(c,cr,file,JSONObject().put("public",shared.toString()))
            checked(c)
        }

    suspend fun staffDownload(cr:ContentResolver,uri:Uri,reference:String,token:String,id:String,
                              variant:String,reason:String) = request("requests/${part(reference)}/files/${part(id)}/$variant") { c ->
        require(variant in setOf("original","redacted","download"))
        c.setRequestProperty("Authorization","Bearer $token")
        if(variant=="original") writeJson(c,JSONObject().put("reason",reason))
        checked(c)
        val out=cr.openOutputStream(uri)?:error("تعذّر فتح ملف الحفظ.")
        out.use{target->c.inputStream.use{it.copyTo(target)}}
    }
    fun sendFile(c:HttpURLConnection,cr:ContentResolver,file:JSONObject,credentials:JSONObject){
        val boundary=UUID.randomUUID().toString()
        c.requestMethod="POST";c.doOutput=true;c.setChunkedStreamingMode(16384);c.readTimeout=120000
        c.setRequestProperty("Content-Type","multipart/form-data; boundary=$boundary")
        c.outputStream.buffered().use{out->
            fun text(v:String)=out.write(v.toByteArray())
            for(k in credentials.keys())text("--$boundary\r\nContent-Disposition: form-data; name=\"$k\"\r\n\r\n${credentials.getString(k)}\r\n")
            val safeName=file.getString("name").replace(Regex("[\\\\/\"\r\n]"),"_")
            text("--$boundary\r\nContent-Disposition: form-data; name=\"file\"; filename=\"$safeName\"\r\nContent-Type: ${file.getString("mime")}\r\n\r\n")
            val stream=cr.openInputStream(Uri.parse(file.getString("uri")))?:error("تعذّرت قراءة المرفق.")
            stream.use{input->val buf=ByteArray(16384);var size=0;while(true){val n=input.read(buf);if(n<0)break;size+=n;require(size<=limit){"المرفق أكبر من 5 ميغابايت."};out.write(buf,0,n)}}
            text("\r\n--$boundary--\r\n")
        }
    }
    suspend fun download(cr:ContentResolver,uri:Uri,id:String,credentials:JSONObject)=request("files/${Uri.encode(id)}/download"){c->
        writeJson(c,credentials);checked(c)
        val out=cr.openOutputStream(uri)?:error("تعذّر فتح ملف الحفظ.")
        out.use{target->c.inputStream.use{it.copyTo(target)}}
    }
}
