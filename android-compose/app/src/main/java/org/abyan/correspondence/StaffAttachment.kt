package org.abyan.correspondence

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.os.ParcelFileDescriptor
import androidx.compose.foundation.Image
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import org.json.JSONObject
import java.io.File
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.launch

@Composable internal fun StaffAttachment(token:String,letter:String,item:JSONObject){
    var open by remember(item){mutableStateOf(false)}
    val name=item.optString("fileName")
    OutlinedButton(onClick={open=true}){Text(name)}
    if(!open)return
    val context = LocalContext.current
    val cache = context.cacheDir
    val scope = rememberCoroutineScope()
    val path = "/api/letters/" + part(letter) + "/attachments/" + part(item.getString("id")) + "/download"
    var saving by remember(item) { mutableStateOf(false) }
    var result by remember(item) { mutableStateOf("") }
    val save = androidx.activity.compose.rememberLauncherForActivityResult(
        androidx.activity.result.contract.ActivityResultContracts.CreateDocument(
            item.optString("fileType").ifBlank { "application/octet-stream" }
        )
    ) { uri ->
        if (uri != null) {
            saving = true
            result = ""
            scope.launch {
                try {
                    withContext(Dispatchers.IO) {
                        val http = connection(path)
                        try {
                            http.useCaches = false
                            http.setRequestProperty("Authorization", "Bearer $token")
                            check(http.responseCode == 200)
                            http.inputStream.use { input ->
                                requireNotNull(context.contentResolver.openOutputStream(uri)).use { output ->
                                    input.copyTo(output)
                                }
                            }
                        } finally { http.disconnect() }
                    }
                    result = "تم حفظ المرفق"
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    result = "تعذّر حفظ المرفق. أعد المحاولة."
                } finally {
                    saving = false
                }
            }
        }
    }
    var bitmap by remember(path) { mutableStateOf<Bitmap?>(null) }
    var page by remember(path) { mutableIntStateOf(0) }
    var count by remember(path) { mutableIntStateOf(1) }
    var error by remember(path) { mutableStateOf("") }
    LaunchedEffect(path, page, token){
        bitmap=null
        error=""
        try{
            val preview=withContext(Dispatchers.IO){
                val http=connection(path)
                http.setRequestProperty("Authorization","Bearer $token")
                http.useCaches=false
                val file=File.createTempFile("staff-preview-",null,cache)
                try{
                    require(http.responseCode==200)
                    http.inputStream.use{src->file.outputStream().use{out->src.copyTo(out)}}
                    if(item.optString("fileType")=="application/pdf"){
                        ParcelFileDescriptor.open(file,ParcelFileDescriptor.MODE_READ_ONLY).use{fd->PdfRenderer(fd).use{renderer->
                            renderer.openPage(page).use{p->
                                val scale=1400f/maxOf(p.width,p.height)
                                val b=Bitmap.createBitmap(maxOf(1,(p.width*scale).toInt()),maxOf(1,(p.height*scale).toInt()),Bitmap.Config.ARGB_8888)
                                b.eraseColor(Color.WHITE);p.render(b,null,null,PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                                b to renderer.pageCount
                            }
                        }}
                    }else{
                        val opts=BitmapFactory.Options().apply{inJustDecodeBounds=true}
                        BitmapFactory.decodeFile(file.path,opts)
                        require(opts.outWidth>0)
                        opts.inJustDecodeBounds=false
                        opts.inSampleSize=1
                        while(maxOf(opts.outWidth,opts.outHeight)/opts.inSampleSize>2000)opts.inSampleSize*=2
                        requireNotNull(BitmapFactory.decodeFile(file.path,opts)) to 1
                    }
                }finally{http.disconnect();file.delete()}
            }
            bitmap=preview.first;count=preview.second
        }catch(e:CancellationException){throw e}catch(e:Exception){error="تعذرت معاينة هذا الملف."}
    }
    AlertDialog(onDismissRequest={if(!saving)open=false},title={Text(name, maxLines=2)},text={Column(Modifier.verticalScroll(rememberScrollState())){
        item.optLong("fileSize").takeIf { it > 0 }?.let { Text(android.text.format.Formatter.formatFileSize(context, it)) }
        if (count > 1) Text("الصفحة ${page + 1} من $count")
        bitmap?.let{Image(it.asImageBitmap(),name,Modifier.fillMaxWidth().heightIn(max=450.dp))}
        if(bitmap==null && error.isBlank())CircularProgressIndicator()
        if(error.isNotBlank()){
            Text(error)
            if (page > 0) TextButton(onClick={page=0}){Text("العودة إلى أول صفحة")}
        }
        if(result.isNotBlank()) Text(result)
        if(count>1)Row{TextButton(enabled=page>0,onClick={page--}){Text("السابق")};TextButton(enabled=page+1<count,onClick={page++}){Text("التالي")}}
    }}, confirmButton = {
        TextButton(enabled = !saving, onClick = { save.launch(name) }) {
            Text(if (saving) "جارٍ الحفظ…" else "حفظ المرفق")
        }
    }, dismissButton = { TextButton(enabled = !saving, onClick = { open = false }) { Text("إغلاق") } })
}
