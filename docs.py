"""Run only inside a clean disposable Android checkout and emulator."""
import re
import sys
import time
import subprocess
from pathlib import Path
from xml.etree import ElementTree

sys.path.insert(0,str(Path("android-compose/checks").resolve()))
import extended as ui

ui.PACKAGE = "org.abyan.correspondence.compose.docstest"
ui.KOTLIN = r"""
    DocsFixture.request(path, token, method, body)
}

internal object DocsFixture {
    private const val base = "/api/citizen/requests"
    private val offices = linkedMapOf("governor_office" to "مكتب تجريبي", "district" to "مديرية تجريبية")
    private val people = linkedMapOf("person1" to "المسؤول الأول", "person2" to "المسؤول الثاني")
    private var active = false
    @Volatile var uploaded = false
    private fun item(id:String, title:String) = JSONObject().put("reference",id).put("kind","complaint")
        .put("status","received").put("stage","received").put("revision",1)
        .put("subject",title).put("details","Test"+id).put("createdAt","2026-01-05T10:00:00Z")
    private val first = item("100001","تظلم تجريبي").put("location",JSONObject().put("latitude",0.1).put("longitude",0.2))
    private val proposal = item("100002","مقترح تجريبي").put("kind","suggestion").put("proposalState","evaluation")
    private val hidden = item("100003","شكوى تجريبية").put("location",JSONObject().put("latitude",0.1).put("longitude",0.2)).put("sensitive",true).put("complainedOfficeId","district")
        .put("files",JSONArray().put(JSONObject().put("id","testpdf").put("name","Fixture.pdf")
             .put("source","citizen").put("mimeType","application/pdf")))
    private fun trace(message:String) { android.util.Log.i("AbyanDocs",message) }
    private fun copy(item:JSONObject) = JSONObject(item.toString())
    private fun users() = JSONArray(people.map { (uid,name) ->
        JSONObject().put("uid",uid).put("displayName",name).put("officeId","district")
    })
    @Synchronized fun request(path:String, token:String, method:String, body:JSONObject?):JSONObject {
        val route = path.substringBefore('?')
        val result = JSONObject()
        val payload = body ?: JSONObject()
        when(route) {
            "/api/offices" -> return result.put("offices",JSONArray(offices.map { (id,name) ->
                JSONObject().put("id",id).put("nameAr",name).put("isActive",true)
                    .put("category",if(id=="district")"directorate" else "office")
            }))
            "/api/public-settings" -> return result
            "/api/auth/login" -> {
                check(!active && method=="POST" && payload.getString("officeId")=="governor_office")
                check(payload.getString("role")=="manager" && payload.getString("password").isNotEmpty())
                active=true
                trace("LOGIN")
                return result.put("token","citizen-fixture")
            }
        }
        check(active && token=="citizen-fixture")
        when(route) {
            "/api/auth/me" -> return result.put("user",JSONObject().put("uid","manager1")
                .put("officeId","governor_office").put("displayName","مدير الفحص")
                .put("role","manager").put("canManageAccounts",true))
            "/api/auth/logout" -> { check(method=="POST"); active=false; trace("LOGOUT"); return result }

            base -> return result.put("items",JSONArray().put(copy(hidden)))
            "$base/100003" -> {
                val detail=copy(hidden)
                if(uploaded)detail.getJSONArray("files").put(JSONObject().put("id","img16")
                    .put("name","DocsQA16.png").put("source","staff").put("public",true)
                    .put("mimeType","image/png"))
                return result.put("request",detail)
            }
            else -> throw StaffError(404,"Unknown test route")
        }
    }
}
"""

# In-memory HTTP transport. Keep the same request writers, multipart upload,
# response copier, content resolver and Android Storage Access Framework.
TRANSPORT = r"""
private class DocsConnection(private val path:String) : HttpURLConnection(java.net.URL("https://fixture.invalid/")) {
    private val posted=java.io.ByteArrayOutputStream()
    private var verified=false
    override fun connect() {}
    override fun disconnect() {}
    override fun usingProxy()=false
    override fun getOutputStream():java.io.OutputStream=posted
    override fun getResponseCode():Int {
        if(verified)return 200
        check(getRequestProperty("Authorization")=="Bearer citizen-fixture")
        when(path) {
            "requests/100003/files" -> {
                check(requestMethod=="POST" && getRequestProperty("Content-Type").orEmpty().startsWith("multipart/form-data;"))
                val raw=String(posted.toByteArray(),Charsets.ISO_8859_1)
                check(raw.contains("name=\"public\"\r\n\r\ntrue\r\n"))
                check(raw.contains("name=\"file\"; filename=\"DocsQA16.png\"\r\nContent-Type: image/png"))
                val png=android.util.Base64.decode("__PNG__",android.util.Base64.DEFAULT)
                check(raw.contains(String(png,Charsets.ISO_8859_1)))
                DocsFixture.uploaded=true
                android.util.Log.i("AbyanDocs","UPLOAD_PUBLIC_PNG")
            }
            "requests/100003/files/testpdf/original" -> {
                check(requestMethod=="POST" && JSONObject(posted.toString("UTF-8")).getString("reason")=="Review16")
            }
            "requests/100003/files/testpdf/redacted" -> check(requestMethod=="GET")
            else -> error("Unexpected citizen transport")
        }
        verified=true
        return 200
    }
    private val pdf:ByteArray by lazy {
        val doc=android.graphics.pdf.PdfDocument()
        try {
            val page=doc.startPage(android.graphics.pdf.PdfDocument.PageInfo.Builder(360,150,1).create())
            val paint=android.graphics.Paint()
            paint.textSize=22f
            page.canvas.drawText("TEST DOCUMENT",10f,40f,paint)
            if(path.endsWith("/redacted"))page.canvas.drawRect(5f,10f,250f,55f,paint)
            doc.finishPage(page)
            java.io.ByteArrayOutputStream().use{out->doc.writeTo(out);out.toByteArray()}
        }finally{doc.close()}
    }
    override fun getInputStream():java.io.InputStream {
        check(verified)
        return java.io.ByteArrayInputStream(pdf)
    }
    fun verifySave(cr:ContentResolver,uri:Uri,variant:String) {
        check(uri.scheme=="content")
        val bytes=requireNotNull(cr.openInputStream(uri)).use{it.readBytes()}
        check(pdf.contentEquals(bytes) && bytes.size>100)
        android.util.Log.i("AbyanDocs","READBACK_"+variant)
    }
}
"""

MAP = r"""
private fun verifyDocsMap(intent:Intent) {
    val data=requireNotNull(intent.data)
    check(intent.action==Intent.ACTION_VIEW && data.scheme=="https" && data.host=="www.google.com")
    check(data.path=="/maps" && data.getQueryParameter("q")=="0.100000, 0.200000")
    android.util.Log.i("AbyanDocs","INTERCEPT_MAP")
}
"""

import base64,struct,zlib
from extended import adb,click,tap,bounds
PACKAGE=ui.PACKAGE
TITLE="DocsQA16"
FILENAME=TITLE+".png"


def make_png():
    def chunk(name,data):
        return struct.pack(">I",len(data))+name+data+struct.pack(">I",zlib.crc32(name+data))
    scan=b"".join(bytes([0])+bytes([28,96+y,137])*96 for y in range(64))
    return b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",struct.pack(">IIBBBBB",96,64,8,2,0,0,0))+chunk(b"IDAT",zlib.compress(scan))+chunk(b"IEND",b"")


def prepare():
    ui.prepare()
    root=Path("android-compose/app/src/main/java/org/abyan/correspondence")
    file=root/"StaffCitizen.kt"
    code=file.read_text(encoding="utf-8-sig")
    start='context.startActivity(Intent(Intent.ACTION_VIEW,Uri.parse("https://www.google.com/maps?q="'
    assert code.count(start)==1
    code=code.replace(start,start.replace("context.startActivity","verifyDocsMap"))
    file.write_text(code+MAP,encoding="utf-8")
    api=root/"CitizenApi.kt"
    code=api.read_text(encoding="utf-8-sig")
    conn='val c=connection("/api/citizen/$path")'
    assert code.count(conn)==1
    code=code.replace(conn,'val c=DocsConnection(path)')
    saved='out.use{target->c.inputStream.use{it.copyTo(target)}}'
    assert code.index(saved)>code.index('suspend fun staffDownload(')
    code=code.replace(saved,saved+'\n        (c as DocsConnection).verifySave(cr,uri,variant)',1)
    api.write_text(code+TRANSPORT.replace("__PNG__",base64.b64encode(make_png()).decode()),encoding="utf-8")


def observe():
    try:
        adb("shell","uiautomator","dump","/sdcard/docs.xml")
        return list(ElementTree.fromstring(adb("shell","cat","/sdcard/docs.xml")).iter("node"))
    except (ElementTree.ParseError,subprocess.CalledProcessError):
        return []


def logged(event):
    return event in adb("logcat","-d","-s","AbyanDocs:I")


def shot(name):
    folder=Path("docs-screens")
    folder.mkdir(exist_ok=True)
    (folder/(name+".png")).write_bytes(subprocess.check_output(["adb","exec-out","screencap","-p"],timeout=30))


def passed(ids,label):
    print("PASS DOCS "+ids+" | "+label,flush=True)


def place_image():
    image=Path("docs-screens")/FILENAME
    image.parent.mkdir(exist_ok=True)
    image.write_bytes(make_png())
    dest="/sdcard/Download/"+FILENAME
    adb("push",image,dest)
    adb("shell","am","broadcast","-a","android.intent.action.MEDIA_SCANNER_SCAN_FILE","-d","file://"+dest)
def picker_nodes(screen):
    return [n for n in screen if n.get("package","").lower() in
            {"com.android.documentsui","com.google.android.documentsui"}]

def picker_diagnostics(nodes):
    print("Picker actions", [(n.get("resource-id"),n.get("text"),n.get("content-desc"),n.get("bounds"))
          for n in nodes if n.get("clickable")=="true" or n.get("resource-id","").endswith(":id/title")][:35],flush=True)

def attach_image(label):
    # DocumentsUI supports both direct file activation and selection
    # mode. A preview *icon* exists on most ordinary document rows.
    click(label,1)
    state="browse"
    tapped=1
    sdk=int(adb("shell","getprop","ro.build.version.sdk"))
    restarts=0
    waiting=0
    for attempt in range(38):
        screen=observe()
        app=[n for n in screen if n.get("package")==PACKAGE]
        if any(n.get("text")=="المحدد · "+FILENAME for n in app):
            return
        nodes=picker_nodes(screen)
        if not nodes:
            if app and any(n.get("text")==label for n in app):
                if waiting>=2 and restarts<2:
                    print("Reopening file picker after empty return",flush=True)
                    tap(next(n for n in app if n.get("text")==label))
                    state="browse"
                    restarts+=1
                    waiting=0
                else:
                    waiting+=1
            time.sleep(0.6)
            continue
        targets=[n for n in nodes if n.get("text","").strip() in (FILENAME,TITLE)
                 and n.get("resource-id","").endswith(":id/title")]
        confirm=next((n for n in nodes if n.get("enabled")=="true" and (
            n.get("resource-id","").split("/")[-1] in ("action_menu_select","action_menu_open","button_select","action_select","action_open","action_menu_confirm","button_open","action_menu_done")
            or any(n.get(k,"").strip().casefold() in ("open","select","choose","done","ok","فتح","اختيار","تحديد","تم","موافق") for k in ("content-desc","text"))
        )),None)
        if state=="chosen":
            if waiting==0:
                picker_diagnostics(nodes)
            if confirm is not None:
                print("Confirming DocumentsUI selection",confirm.get("resource-id"),flush=True)
                tap(confirm)
                waiting+=1
                time.sleep(1)
                continue
            # Never dismiss a document list just because an item has a
            # preview button. Back is used only for a verified preview screen.
            if not targets and "QuickViewActivity" in adb("shell","dumpsys","activity","top").split("ACTIVITY ")[-1].splitlines()[0]:
                adb("shell","input","keyevent",4)
                state="browse"
                waiting=0
                continue
            waiting+=1
            if waiting<3:
                time.sleep(0.6)
                continue
            state="browse"
            waiting=0
        list_view=next((node for node in nodes if node.get("resource-id","").endswith(":id/sub_menu_list")),None)
        if targets and list_view is not None and (sdk<=30 or tapped>1):
            tap(list_view)
            time.sleep(0.7)
            continue
        if targets:
            title=targets[0]
            print("Selecting file title",title.get("resource-id"),title.get("bounds"),"long press" if tapped%2==0 else "tap",flush=True)
            if tapped%2==0:
                x,y,r,b=bounds(title)
                adb("shell","input","swipe",(x+r)//2,(y+b)//2,(x+r)//2,(y+b)//2,850)
            else:
                tap(title)
            tapped+=1
            state="chosen"
            waiting=0
            time.sleep(0.9)
            continue
        if attempt in (2,7,15,28):
            picker_diagnostics(nodes)
        if attempt>=1:
            drawer=next((n for n in nodes if n.get("content-desc") in ("Show roots","Open navigation drawer","عرض الجذور","إظهار الجذور")),None)
            downloads=next((n for n in nodes if n.get("resource-id","").endswith(":id/root_downloads")
                            or n.get("text") in ("Downloads","Download","التنزيلات","عمليات التنزيل")),None)
            if downloads is not None:
                tap(downloads)
            elif drawer is not None and attempt in (2,7,15,28):
                tap(drawer)
        time.sleep(0.7)
    picker_diagnostics(nodes)
    raise AssertionError("Synthetic PNG was not attached")


def save_document(label,variant):
    click(label,1)
    for _ in range(20):
        screen=observe()
        if logged("READBACK_"+variant):
            ui.find("حُفظ المرفق على الجهاز.",scroll=1)
            return
        nodes=picker_nodes(screen)
        save=next((n for n in nodes if n.get("enabled")=="true" and (
            n.get("resource-id","").endswith(":id/button1") or n.get("text","").strip().casefold() in ("save","حفظ"))),None)
        if save is not None:
            tap(save)
        elif nodes:
            picker_diagnostics(nodes)
            downloads=next((n for n in nodes if n.get("text") in ("Downloads","التنزيلات")),None)
            if downloads is not None:
                tap(downloads)
        time.sleep(0.7)
    raise AssertionError("PDF save or byte comparison failed "+variant)


def run():
    info=adb("shell","dumpsys","package",PACKAGE)
    assert PACKAGE in info and "android.permission.INTERNET" not in info
    adb("shell","settings","put","secure","show_ime_with_hard_keyboard","0")
    adb("shell","wm","size","1152x2592")
    adb("shell","wm","density",240)
    adb("logcat","-c")
    place_image()
    adb("shell","am","start","-n",PACKAGE+"/.Standard")
    ui.login("مكتب تجريبي",True,"مدير الفحص")
    click("طلبات المواطنين",1)
    click("🔒 مقيّد · 100003 · شكوى تجريبية",1)
    click("فتح الموقع في الخرائط (خدمة خارجية)",1)
    click("فتح الخرائط")
    ui.find("Test100003",scroll=-1)
    assert logged("INTERCEPT_MAP")
    passed("277","map confirm intent validated locally without launching another app")
    ui.find("عرض البيانات الأصلية وتسجيل الاطلاع",scroll=1)
    ui.fill(0,"Review16")
    save_document("تنزيل الأصل مع تسجيل السبب","original")
    passed("286","real system picker original synthetic PDF reason and readback")
    save_document("تنزيل النسخة المحجوبة المحفوظة","redacted")
    passed("288","real system picker masked synthetic PDF readback")
    shot("01-saved")
    pick="اختيار مرفق للطلب"
    attach_image(pick)
    ui.find("المحدد · "+FILENAME,scroll=1)
    passed("289","selected local PNG in system picker")
    click("إلغاء اختيار الملف",1)
    ui.find(pick,scroll=-1)
    assert all(n.get("text")!="المحدد · "+FILENAME for n in observe())
    passed("292","cancelled file selection")
    attach_image(pick)
    ui.find("رفع مرفق داخلي",scroll=1)
    checkbox=next(n for n in observe() if n.get("package")==PACKAGE and n.get("checkable")=="true" and n.get("checked")=="false")
    tap(checkbox)
    ui.find("رفع المرفق وإتاحته للمواطن",scroll=1)
    passed("290","selected public checkbox and checked updated action")
    shot("02-selection")
    click("رفع المرفق وإتاحته للمواطن",1)
    ui.find(FILENAME+" · دليل متاح للمواطن",scroll=1)
    assert logged("UPLOAD_PUBLIC_PNG")
    ui.find("تم رفع المرفق.",scroll=-1)
    print("PASS upload confirmation after refresh",flush=True)
    passed("291","verified PNG bytes, public flag and refreshed file listing")
    shot("03-uploaded")
    click("تسجيل الخروج")
    ui.find("المكتب",scroll=1)


if __name__=="__main__":
    if sys.argv[1:]==["--prepare"]:
        prepare()
    elif not sys.argv[1:]:
        try:
            run()
        except Exception:
            shot("failure")
            print(adb("logcat","-d","-s","AbyanDocs:I"),flush=True)
            raise
    else:
        raise SystemExit("use --prepare for an isolated source copy or no arguments on a disposable emulator")

