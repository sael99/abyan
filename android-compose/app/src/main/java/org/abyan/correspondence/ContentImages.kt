package org.abyan.correspondence

import android.graphics.BitmapFactory
import android.util.Base64
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.*
import org.json.JSONObject
import java.util.UUID

@Composable internal fun ContentImages(token:String, images:List<JSONObject>, limit:Int, bulletin:String?, busy:Boolean,
                                      uploading:(Boolean)->Unit, change:(List<JSONObject>)->Unit){
    val resolver=LocalContext.current.contentResolver
    val scope=rememberCoroutineScope()
    var error by remember { mutableStateOf("") }
    val types=if(bulletin==null)arrayOf("image/jpeg","image/png","image/webp") else arrayOf("image/jpeg","image/png")
    Text(if(bulletin==null)"JPEG أو PNG أو WebP حتى 5 ميغابايت" else "JPEG أو PNG حتى 768 كيلوبايت لكل صورة · ${images.size}/$limit")
    val pick=rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()){uri->
        if(uri!=null)scope.launch{
            uploading(true)
            try{
                val image=withContext(Dispatchers.IO){
                    val mime=resolver.getType(uri)
                    require(mime in types){"نوع الصورة غير مدعوم"}
                    val max=if(bulletin==null)5*1024*1024 else 768*1024
                    val bytes=java.io.ByteArrayOutputStream()
                    requireNotNull(resolver.openInputStream(uri)).use{input->
                        val buf=ByteArray(16384)
                        while(true){val count=input.read(buf);if(count<0)break;require(bytes.size()+count<=max){"حجم الصورة يتجاوز الحد المسموح"};bytes.write(buf,0,count)}
                    }
                    val raw=bytes.toByteArray()
                    val bounds=BitmapFactory.Options().apply { inJustDecodeBounds=true }
                    BitmapFactory.decodeByteArray(raw,0,raw.size,bounds)
                    require(bounds.outWidth>0 && bounds.outHeight>0 && bounds.outMimeType==mime){"لا تتطابق الصورة مع نوع الملف أو يتعذر قراءتها"}
                    if(bulletin==null)require(bounds.outWidth<=10000 && bounds.outHeight<=10000 && bounds.outWidth.toLong()*bounds.outHeight<=20000000L){"الحد الأقصى 20 مليون بكسل و10000 بكسل لكل بُعد"}
                    val result=JSONObject().put("alt","")
                    if(bulletin!=null)result.put("mimeType",mime).put("base64",Base64.encodeToString(raw,Base64.NO_WRAP))
                    else{
                        val http=connection("/api/admin/content/images")
                        try{
                            val boundary=UUID.randomUUID().toString()
                            http.requestMethod="POST";http.doOutput=true
                            http.setRequestProperty("Authorization","Bearer $token")
                            http.setRequestProperty("Content-Type","multipart/form-data; boundary=$boundary")
                            http.outputStream.use{out->
                                out.write("--$boundary\r\nContent-Disposition: form-data; name=\"image\"; filename=\"image\"\r\nContent-Type: $mime\r\n\r\n".toByteArray())
                                bytes.writeTo(out);out.write("\r\n--$boundary--\r\n".toByteArray())
                            }
                            require(http.responseCode in 200..299){runCatching { http.errorStream?.bufferedReader()?.use { JSONObject(it.readText()).optString("error") } }.getOrNull().orEmpty().ifBlank { "تعذر رفع الصورة" }}
                            result.put("id",JSONObject(http.inputStream.bufferedReader().use{it.readText()}).getString("id"))
                        }finally{http.disconnect()}
                    }
                    if(limit==1)result.put("position","center")
                    result
                }
                change(if(limit==1)listOf(image.put("alt",images.firstOrNull()?.optString("alt").orEmpty()).put("position",images.firstOrNull()?.optString("position","center") ?: "center")) else images+image);error=""
            }catch(e:CancellationException){throw e}catch(e:Exception){error=e.message.orEmpty()}finally{uploading(false)}
        }
    }
    images.forEachIndexed{index,item->
        ContentPicture(token,item,bulletin)
        fun edit(key:String,value:String){change(images.mapIndexed{i,x->if(i==index)JSONObject(x.toString()).put(key,value) else x})}
        OutlinedTextField(item.optString("alt"),{edit("alt",it.take(if(bulletin==null) 300 else 180))},enabled=!busy,label={Text("وصف الصورة")})
        if(limit==1)StaffChoice("موضع قص الصورة",item.optString("position","center"),listOf("center" to "وسط","right" to "يمين","left" to "يسار")){if(!busy)edit("position",it)}
        TextButton(enabled=!busy,onClick={change(images.filterIndexed{i,_->i!=index})}){Text("إزالة الصورة")}
        fun move(to: Int) {
            change(images.toMutableList().apply { add(to, removeAt(index)) })
        }
        if (limit > 1 && images.size > 1) Row {
            TextButton(enabled = !busy && index > 0, onClick = { move(index-1) }) { Text("نقل لأعلى") }
            TextButton(enabled = !busy && index < images.lastIndex, onClick = { move(index+1) }) { Text("نقل لأسفل") }
        }
        if(index>0)TextButton(enabled=!busy,onClick={change(listOf(item)+images.filterIndexed{i,_->i!=index})}){Text("تعيين كغلاف")}
    }
    if(error.isNotBlank())Text(error)
    OutlinedButton(enabled=!busy && (limit==1 || images.size<limit),onClick={pick.launch(types)}){Text(if(limit==1 && images.isNotEmpty())"استبدال الصورة" else "إضافة صورة")}
}

@Composable internal fun ContentPicture(token:String,item:JSONObject,bulletin:String?=null){
    var retry by remember{mutableIntStateOf(0)}
    var error by remember{mutableStateOf("")}
        var bitmap by remember(token,bulletin,item.optString("id"),item.optString("base64")){mutableStateOf<android.graphics.Bitmap?>(null)}
        LaunchedEffect(token,bulletin,retry,item.optString("id"),item.optString("base64")){
            error=""
            try{bitmap=withContext(Dispatchers.IO){
                val bytes=if(item.has("base64"))Base64.decode(item.getString("base64"),Base64.DEFAULT) else{
                    val prefix=if(bulletin==null)"/api/admin/content/images/" else "/api/admin/bulletins/"+part(bulletin)+"/images/"
                    val http=connection(prefix+part(item.getString("id")))
                    try{http.setRequestProperty("Authorization","Bearer $token");http.inputStream.use{it.readBytes()}}finally{http.disconnect()}
                }
                val opts=BitmapFactory.Options().apply{inJustDecodeBounds=true}
                BitmapFactory.decodeByteArray(bytes,0,bytes.size,opts)
                opts.inJustDecodeBounds=false
                while(maxOf(opts.outWidth,opts.outHeight)/opts.inSampleSize.coerceAtLeast(1)>1000)opts.inSampleSize=opts.inSampleSize.coerceAtLeast(1)*2
                requireNotNull(BitmapFactory.decodeByteArray(bytes,0,bytes.size,opts))
            }}catch(e:CancellationException){throw e}catch(e:Exception){error="تعذرت معاينة الصورة"}
        }

    if(error.isNotBlank())TextButton(onClick={retry++}){Text("$error · إعادة المحاولة")}
    else if(bitmap==null)LinearProgressIndicator(Modifier.fillMaxWidth())
    bitmap?.let{
        val alignment=when(item.optString("position")){
            "left"->androidx.compose.ui.AbsoluteAlignment.CenterLeft
            "right"->androidx.compose.ui.AbsoluteAlignment.CenterRight
            else->Alignment.Center
        }
        Image(it.asImageBitmap(),item.optString("alt"),Modifier.fillMaxWidth().height(135.dp),
            alignment=alignment,contentScale=if(item.has("position"))ContentScale.Crop else ContentScale.Fit)
    }
}
