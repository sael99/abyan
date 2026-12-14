package org.abyan.correspondence

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.pdf.PdfRenderer
import android.os.ParcelFileDescriptor
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.SecureFlagPolicy
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import kotlin.math.roundToInt

private data class MaskRegion(val page: Int, val bounds: Rect) {
    fun json() = JSONObject().put("page", page)
        .put("x", bounds.left.toDouble()).put("y", bounds.top.toDouble())
        .put("width", bounds.right.toDouble() - bounds.left.toDouble())
        .put("height", bounds.bottom.toDouble() - bounds.top.toDouble())
}

private suspend fun redactedFile(path: String, token: String, regions: List<MaskRegion>?): ByteArray =
    withContext(Dispatchers.IO) {
        val http = connection("$path/redacted")
        try {
            http.useCaches = false
            http.readTimeout = 120000
            http.setRequestProperty("Authorization", "Bearer $token")
            if (regions != null) {
                val masks = JSONArray()
                regions.forEach { masks.put(it.json()) }
                http.requestMethod = "POST"
                http.doOutput = true
                http.setRequestProperty("Content-Type", "application/json")
                http.outputStream.use { it.write(JSONObject().put("masks", masks).toString().toByteArray()) }
            }
            if (http.responseCode !in 200..299) {
                val raw = http.errorStream?.bufferedReader()?.use { it.readText() }.orEmpty()
                val message = runCatching { JSONObject(raw).getString("error") }.getOrNull()
                throw StaffError(http.responseCode, message ?: "تعذر تحميل النسخة المحجوبة.")
            }
            http.inputStream.use { it.readBytes() }
        } finally {
            http.disconnect()
        }
    }

private fun renderRedacted(bytes: ByteArray, pdf: Boolean, page: Int, cache: File): Pair<Bitmap, Int> {
    if (!pdf) return requireNotNull(BitmapFactory.decodeByteArray(bytes, 0, bytes.size)) {
        "تعذرت قراءة الصورة."
    } to 1
    val tmp = File.createTempFile("redacted-", ".pdf", cache)
    try {
        tmp.writeBytes(bytes)
        ParcelFileDescriptor.open(tmp, ParcelFileDescriptor.MODE_READ_ONLY).use { descriptor ->
            PdfRenderer(descriptor).use { reader ->
                require(reader.pageCount in 1..10 && page in 1..reader.pageCount) { "الصفحة غير متاحة." }
                reader.openPage(page - 1).use { source ->
                    val scale = 1600f / maxOf(source.width, source.height)
                    val bitmap = Bitmap.createBitmap((source.width * scale).roundToInt().coerceAtLeast(1),
                        (source.height * scale).roundToInt().coerceAtLeast(1), Bitmap.Config.ARGB_8888)
                    bitmap.eraseColor(android.graphics.Color.WHITE)
                    source.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                    return bitmap to reader.pageCount
                }
            }
        }
    } finally {
        tmp.delete()
    }
}

@Composable
internal fun CitizenRedactionEditor(path: String, token: String, name: String, pdf: Boolean,
                                    expired: () -> Unit, close: () -> Unit) {
    val cache = LocalContext.current.cacheDir
    val scope = rememberCoroutineScope()
    val regions = remember { mutableStateListOf<MaskRegion>() }
    var data by remember { mutableStateOf<ByteArray?>(null) }
    var bitmap by remember { mutableStateOf<Bitmap?>(null) }
    var page by remember { mutableIntStateOf(1) }
    var pages by remember { mutableIntStateOf(if (pdf) 10 else 1) }
    var start by remember { mutableStateOf<Offset?>(null) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var confirm by remember { mutableStateOf(false) }
    var saved by remember { mutableStateOf(false) }
    var editing by remember { mutableIntStateOf(-1) }
    var coords by remember { mutableStateOf(List(4) { "" }) }

    fun load(create: Boolean) {
        if (busy) return
        busy = true
        error = ""
        val submitted = if (create) regions.toList() else null
        scope.launch {
            try {
                data = redactedFile(path, token, submitted)
                saved = create
                page = 1
                bitmap = null
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                if (e is StaffError && e.status == 401) expired()
                else error = e.message ?: "تعذرت معالجة الملف."
            } finally { busy = false }
        }
    }

    LaunchedEffect(data, page) {
        start = null
        bitmap = null
        val bytes = data ?: return@LaunchedEffect
        val index = page
        try {
            val result = withContext(Dispatchers.IO) { renderRedacted(bytes, pdf, index, cache) }
            bitmap = result.first
            pages = result.second
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) { error = e.message ?: "تعذرت معاينة الملف." }
    }

    fun resetEditor() {
        coords = List(4) { "" }
        start = null
        editing = -1
    }
    fun add(rect: Rect) {
        if (rect.width <= 0f || rect.height <= 0f || rect.left < 0f || rect.top < 0f ||
            rect.right > 1f || rect.bottom > 1f || !rect.width.isFinite() || !rect.height.isFinite()) {
            error = "تحقق من حدود المنطقة داخل الصفحة."
            return
        }
        if (editing >= 0) regions[editing] = MaskRegion(page, rect)
        else if (regions.size < 50) regions.add(MaskRegion(page, rect))
        else { error = "الحد الأقصى 50 منطقة حجب."; return }
        resetEditor()
        error = ""
        saved = false
    }

    Dialog(onDismissRequest = { if (!busy) close() },
        properties = DialogProperties(usePlatformDefaultWidth = false, securePolicy = SecureFlagPolicy.SecureOn)) {
        Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.surface) {
            Column(Modifier.safeDrawingPadding().imePadding().verticalScroll(rememberScrollState()).padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(name, style = MaterialTheme.typography.titleLarge)
                Text("تحقّق من الأسماء والأرقام مثل ١٢٣٤ في كل صفحة. قد يفوتها الحجب الآلي. أضف مستطيلاً بتحديد زاويتين متقابلتين على المعاينة، أو أدخل النسب من أعلى يسار الصفحة.")
                TextButton(enabled = !busy, onClick = close) { Text("إغلاق") }
                OutlinedButton(enabled = !busy, onClick = { load(false) }) { Text("معاينة آخر نسخة محفوظة") }
                if (busy) CircularProgressIndicator()
                if (error.isNotBlank()) Text(error, color = MaterialTheme.colorScheme.error)
                if (saved) Text("حُفظت النسخة المحجوبة. راجع الصفحات ثم نزّلها من الطلب.")
                if (pdf) Row {
                    TextButton(enabled = !busy && page > 1, onClick = { resetEditor(); page-- }) { Text("السابقة") }
                    Text("صفحة $page")
                    TextButton(enabled = !busy && page < pages, onClick = { resetEditor(); page++ }) { Text("التالية") }
                }
                bitmap?.let { image ->
                    Box(Modifier.fillMaxWidth().aspectRatio(image.width.toFloat() / image.height)) {
                        Image(image.asImageBitmap(), "معاينة الحجب", Modifier.matchParentSize(), contentScale = ContentScale.FillBounds)
                        Canvas(Modifier.matchParentSize().pointerInput(page, busy, editing) {
                            if (!busy) detectTapGestures { point ->
                                val next = Offset((point.x / size.width).coerceIn(0f,1f), (point.y / size.height).coerceIn(0f,1f))
                                val first = start
                                if (first == null) start = next
                                else {
                                    start = null
                                    add(Rect(minOf(first.x,next.x), minOf(first.y,next.y),
                                        maxOf(first.x,next.x), maxOf(first.y,next.y)))
                                }
                            }
                        }) {
                            regions.filter { it.page == page }.forEach { region ->
                                val b = region.bounds
                                drawRect(Color.Black, Offset(b.left * size.width,b.top * size.height),
                                    androidx.compose.ui.geometry.Size(b.width * size.width,b.height * size.height))
                            }
                            start?.let { drawCircle(Color.Red, 6.dp.toPx(), Offset(it.x * size.width,it.y * size.height)) }
                        }
                    }
                }
                if (start != null) TextButton(onClick = { start = null }) { Text("إلغاء النقطة الأولى") }
                listOf("من اليسار %","من الأعلى %","العرض %","الارتفاع %").forEachIndexed { index, label ->
                    OutlinedTextField(coords[index], { value ->
                        coords = coords.toMutableList().apply { set(index, value) }
                    }, enabled = !busy, singleLine = true, label = { Text(label) })
                }
                OutlinedButton(enabled = !busy, onClick = {
                    val values = coords.mapNotNull { it.trim().toFloatOrNull()?.div(100f) }
                    if (values.size != 4) error = "أدخل النسب الأربع."
                    else add(Rect(values[0],values[1],values[0]+values[2],values[1]+values[3]))
                }) { Text(if (editing < 0) "إضافة منطقة حجب" else "تحديث المنطقة") }
                if (editing >= 0) TextButton(onClick = { resetEditor() }) { Text("إلغاء التعديل") }
                regions.forEachIndexed { index, region ->
                    val b = region.bounds
                    val values = listOf(b.left,b.top,b.width,b.height).map { (it * 100).toString() }
                    Text("صفحة ${region.page} · ${values.joinToString("، ")} %")
                    Row {
                        TextButton(enabled = !busy, onClick = {
                            page = region.page
                            coords = values
                            editing = index
                        }) { Text("تعديل") }
                        TextButton(enabled = !busy, onClick = {
                            regions.removeAt(index)
                            saved = false
                            resetEditor()
                        }) { Text("إزالة المنطقة") }
                    }
                }
                Button(enabled = !busy && editing < 0, onClick = { confirm = true }) {
                    Text("إنشاء ومعاينة نسخة محجوبة · ${regions.size} منطقة")
                }
            }
        }
    }
    if (confirm) AlertDialog(onDismissRequest = { confirm = false },
        text = { Text("تُنشأ نسخة جديدة من الأصل بالحجب الآلي والمناطق المدرجة فقط، وتستبدل النسخة المحجوبة السابقة. هل تريد المتابعة؟") },
        confirmButton = { TextButton(onClick = { confirm = false; load(true) }) { Text("تأكيد") } },
        dismissButton = { TextButton(onClick = { confirm = false }) { Text("إلغاء") } })
}
