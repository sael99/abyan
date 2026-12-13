package org.abyan.correspondence

import android.content.Context
import android.os.Bundle
import android.os.CancellationSignal
import android.os.ParcelFileDescriptor
import android.print.*
import android.print.pdf.PrintedPdfDocument
import android.text.Layout
import android.text.StaticLayout
import android.text.TextDirectionHeuristics
import android.text.TextPaint
import org.json.JSONObject
import java.io.FileOutputStream

internal fun printStaffLetter(context: Context, letter: JSONObject, offices: Map<String, String>) {
    val reference = letter.getString("referenceNumber")
    val signature = letter.optJSONObject("digitalSignature")
    val text = listOf("الجمهورية اليمنية · السلطة المحلية لمحافظة أبين",
        offices[letter.optString("sourceOfficeId")].orEmpty(), "الرقم المرجعي: \u2066$reference\u2069",
        letter.optString("createdAt"), letter.optString("title"), letter.optString("body"),
        signature?.optString("signedByName").orEmpty(), signature?.optString("signatureHash").orEmpty()
    ).filter(String::isNotBlank).joinToString("\n\n")
    val adapter = object : PrintDocumentAdapter() {
        lateinit var attributes: PrintAttributes
        lateinit var layout: StaticLayout
        var starts = listOf(0)
        override fun onLayout(old: PrintAttributes?, new: PrintAttributes, signal: CancellationSignal,
                              callback: LayoutResultCallback, extras: Bundle?) {
            if (signal.isCanceled) { callback.onLayoutCancelled(); return }
            attributes = new
            val doc = PrintedPdfDocument(context, new)
            try {
                val area = doc.pageContentRect
                layout = StaticLayout.Builder.obtain(text, 0, text.length, TextPaint(1).apply { textSize = 12f }, area.width())
                    .setAlignment(Layout.Alignment.ALIGN_NORMAL).setTextDirection(TextDirectionHeuristics.RTL).build()
                starts = buildList {
                    add(0)
                    for (line in 1 until layout.lineCount) {
                        if (layout.getLineBottom(line) - last() > area.height()) add(layout.getLineTop(line))
                    }
                }
                callback.onLayoutFinished(PrintDocumentInfo.Builder(reference).setPageCount(starts.size)
                    .setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT).build(), old != new)
            } finally { doc.close() }
        }
        override fun onWrite(ranges: Array<PageRange>, destination: ParcelFileDescriptor,
                             signal: CancellationSignal, callback: WriteResultCallback) {
            val doc = PrintedPdfDocument(context, attributes)
            val written = mutableListOf<PageRange>()
            try {
                for (i in starts.indices) {
                    if (signal.isCanceled) { callback.onWriteCancelled(); return }
                    if (ranges.none { i in it.start..it.end }) continue
                    val page = doc.startPage(i)
                    page.canvas.clipRect(0, 0, layout.width, (starts.getOrNull(i+1) ?: layout.height) - starts[i])
                    page.canvas.translate(0f, -starts[i].toFloat())
                    layout.draw(page.canvas)
                    doc.finishPage(page)
                    written.add(PageRange(i,i))
                }
                FileOutputStream(destination.fileDescriptor).use { doc.writeTo(it) }
                callback.onWriteFinished(written.toTypedArray())
            } catch (e: Exception) { callback.onWriteFailed("تعذّرت طباعة المراسلة") }
            finally { doc.close() }
        }
    }
    context.getSystemService(PrintManager::class.java)?.print(reference, adapter,
        PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build())
}

