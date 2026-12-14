"""Offline API 30/35 letter controls. Run --prepare once in a disposable checkout.
Requires android-compose/checks/extended.py. No API target or app credentials.
Parse downloaded job log with: python3 detail.py --parse job.log 12345678901
"""
import json
from pathlib import Path
import re
import subprocess
import sys
import time
from xml.etree import ElementTree

OUT = Path("detail-screens")
STEPS = {
    "HISTORY": ([157], "إظهار بيانات الاعتماد والجهات الإضافية ثم إخفاؤها"),
    "CANCEL": ([119], "فتح إضافة التأشيرة ثم إلغاؤها"),
    "DIRECT": ([119,120,121,122,123], "اختيار الدراسة وتعبئة الإدارة والنص وحفظ التأشيرة"),
    "PDF": ([270,273,272], "فتح مرفق PDF والتنقل بين الصفحتين ذهابا وإيابا"),
    "RECOVER": ([271], "إخفاق تحميل الصفحة الثانية ثم العودة للأولى"),
    "SAVE": ([274], "فتح منتقي حفظ المرفق المحلي"),
    "CLOSE": ([275], "إغلاق نافذة معاينة المرفق"),
    "CASEFILE": ([340], "فتح منتقي حفظ مرفق الاستكمال"),
    "PICK": ([346], "فتح منتقي ملف الاستكمال واختيار ملف PDF محلي"),
    "REMOVE": ([345], "إزالة الملف المختار قبل إرسال الاستكمال"),
    "PRINT": ([357], "فتح معاينة طباعة Android ثم الإلغاء دون إرسال للطابعة"),
}
def export(rows, folder, job=None):
    folder.mkdir(exist_ok=True,parents=True)
    evidence=[{"test":STEPS[k][1],"ids":STEPS[k][0],"widths":[576],"report":"report.json","passed":True} for k in rows]
    report={"job":job,"viewport":[1080,2520],"density":300,"steps":rows,"complete":len(rows)==len(STEPS)}
    for filename,data in [("report.json",report),("proof.json",evidence)]:
        (folder/filename).write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding="utf-8")


def parse(log,job):
    assert re.fullmatch(r"\d{10,16}",job)
    rows={}
    for line in Path(log).read_text(encoding="utf-8-sig").splitlines():
        m=re.search(r'PASS DETAIL16 ([A-Z]+) IDS=([0-9,]+) EVIDENCE=([a-zA-Z0-9_-]+\.png)\s*$',line)
        if not m: continue
        key,ids,png=m.groups()
        assert key in STEPS and [int(x) for x in ids.split(",")]==STEPS[key][0]
        rows[key]={"marker":line,"screenshot":png}
    if not rows: raise SystemExit("No validated markers")
    export(rows,Path(__file__).resolve().parent,int(job))
    print("Validated",len(rows),"steps from job",job)


if __name__=="__main__" and sys.argv[1:2]==["--parse"]:
    parse(*sys.argv[2:])
    raise SystemExit(0)

sys.path.insert(0,str(Path("android-compose/checks").resolve()))
import extended as ui
ui.PACKAGE="org.abyan.correspondence.compose.detailtest"

STATE=r'''
    private val entries=JSONArray()
    private fun letter(id:String)=JSONObject().put("id",id)
        .put("title",if(id=="main")"Letter16" else "Follow16")
        .put("body","Isolated16").put("referenceNumber","QA-"+id)
        .put("status","sent").put("authorUid","first.manager")
        .put("originalDestinationOfficeId","second").put("sourceOfficeId","first")
        .put("priority","urgent").put("confidentiality","normal")
        .put("receivedOffices",JSONArray().put("second").put("third"))
        .put("createdAt","2026-01-01T10:00:00Z").put("sentAt","2026-01-02T10:00:00Z")
        .put("directives",if(id=="main")entries else JSONArray())
        .put("digitalSignature",JSONObject().put("signedByName","Approver16")
            .put("algorithm","SHA-256 / approval-v1").put("signatureHash","ABCD16"))
'''
ROUTES=r'''
        check(token=="first.manager")
        if(route=="/api/letters")return empty.put("total",2).put("letters",JSONArray().put(letter("main")).put(letter("follow")))
        val id=route.removePrefix("/api/letters/").substringBefore('/')
        val base="/api/letters/"+id
        if(route==base && method=="GET"){
            val result=empty.put("letter",letter(id))
            if(id=="main")result.put("attachments",JSONArray().put(JSONObject()
                .put("id","pdf").put("fileName","Preview16.pdf")
                .put("fileType","application/pdf").put("fileSize",localPDF.size)))
            if(id=="follow")result.put("caseView",JSONObject().put("referenceNumber","CASE16")
                .put("template","plan_approval").put("status","awaiting_governor")
                .put("canRespondToClarification",true)
                .put("clarificationHistory",JSONArray().put(JSONObject().put("request","Earlier")
                    .put("response","Previous16").put("attachment",JSONObject()
                        .put("id","reply").put("fileName","Reply16.pdf"))))
                .put("clarification",JSONObject().put("request","NewRequest16")
                    .put("requestedAt","2026-01-03T10:00:00Z")))
            return result
        }
        if(route=="$base/read")return empty
        if(route=="$base/followup")return empty.put("people",JSONArray())
        if(route=="$base/directives"){
            check(method=="POST" && id=="main" && entries.length()==0)
            check(payload.getString("directiveType")=="study" && payload.getString("targetDepartment")=="Desk16")
            check(payload.getString("notes")=="Note16")
            entries.put(JSONObject(payload.toString()).put("authorName","Tester16").put("createdAt","2026-01-04T10:00:00Z"))
            trace("DIRECT_OK")
            return empty
        }
        throw StaffError(404,"Unknown test route")
    }
}
'''
# Substitute the transport only. Android's PdfRenderer, document selectors,
# read/write streams and the letter controls are unmodified.
NETWORK=r'''
internal val localPDF:ByteArray by lazy {
    val bytes=java.io.ByteArrayOutputStream()
    val doc=android.graphics.pdf.PdfDocument()
    try {
        for(i in 1..2){
            val info=android.graphics.pdf.PdfDocument.PageInfo.Builder(360,420,i).create()
            val page=doc.startPage(info)
            val brush=android.graphics.Paint().apply { color=android.graphics.Color.BLACK; textSize=26f }
            page.canvas.drawText("Offline QA Page "+i,30f,90f,brush)
            doc.finishPage(page)
        }
        doc.writeTo(bytes)
    }finally{doc.close()}
    bytes.toByteArray()
}
private val previews=java.util.concurrent.atomic.AtomicInteger()
internal fun connection(path:String):HttpURLConnection {
    val primary=path=="/api/letters/main/attachments/pdf/download"
    check(primary || path=="/api/letters/follow/case-followup/reply/download")
    val attempt=if(primary)previews.incrementAndGet() else 0
    return object:HttpURLConnection(URL(ORIGIN+path)){
        override fun connect(){}
        override fun disconnect(){}
        override fun usingProxy()=false
        override fun getResponseCode():Int {
            check(getRequestProperty("Authorization")=="Bearer first.manager")
            android.util.Log.i("AbyanFlow","LOCAL_PDF "+attempt)
            return if(attempt==4)503 else 200
        }
        override fun getInputStream():java.io.InputStream=localPDF.inputStream()
    }
}
'''


def prepare():
    marker='        if (route=="/api/letters" && method=="POST")'
    assert ui.KOTLIN.count(marker)==1
    base=ui.KOTLIN.split(marker)[0]
    key='    private var active = ""'
    assert base.count(key)==1
    ui.KOTLIN=base.replace(key,key+STATE)+ROUTES
    ui.prepare()
    app=Path("android-compose/app/src/main")
    assert "android.permission.INTERNET" not in (app/"AndroidManifest.xml").read_text(encoding="utf-8")
    root=app/"java/org/abyan/correspondence"
    theme=root/"AbyanTheme.kt"
    src=theme.read_text(encoding="utf-8")
    start=src.index("internal fun connection(")
    end=src.index("private val colors",start)
    theme.write_text(src[:start]+NETWORK+"\n"+src[end:],encoding="utf-8")
    # Seed a test file in the disposable emulator's Downloads collection.
    activity=root/"StaffActivity.kt"
    src=activity.read_text(encoding="utf-8")
    key="super.onCreate(state)"
    assert src.count(key)==1
    activity.write_text(src.replace(key,key+'''
        if (state==null && android.os.Build.VERSION.SDK_INT>=29) {
            val values=android.content.ContentValues().apply{
                put(android.provider.MediaStore.MediaColumns.DISPLAY_NAME,"Local16.pdf")
                put(android.provider.MediaStore.MediaColumns.MIME_TYPE,"application/pdf")
                put(android.provider.MediaStore.MediaColumns.RELATIVE_PATH,"Download/")
                put(android.provider.MediaStore.MediaColumns.IS_PENDING,1)
            }
            val file=requireNotNull(contentResolver.insert(android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI,values))
            requireNotNull(contentResolver.openOutputStream(file)).use{it.write(localPDF)}
            values.clear()
            values.put(android.provider.MediaStore.MediaColumns.IS_PENDING,0)
            contentResolver.update(file,values,null,null)
        }
'''),encoding="utf-8")


passed={}
def record(key):
    OUT.mkdir(exist_ok=True)
    name=key.lower()+".png"
    (OUT/name).write_bytes(subprocess.check_output(["adb","exec-out","screencap","-p"],timeout=30))
    ids=','.join(str(i) for i in STEPS[key][0])
    line="PASS DETAIL16 "+key+" IDS="+ids+" EVIDENCE="+name
    passed[key]={"marker":line,"screenshot":name}
    export(passed,OUT)
    print(line,flush=True)


def trace():
    return ui.adb("logcat","-d","-s","AbyanFlow:I")


def nodes():
    try:
        if "dumped" not in ui.adb("shell","uiautomator","dump","/sdcard/detail16.xml").lower():
            return []
        return list(ElementTree.fromstring(ui.adb("shell","cat","/sdcard/detail16.xml")).iter("node"))
    except (ElementTree.ParseError,subprocess.CalledProcessError):
        return []


def system_window(package):
    for _ in range(7):
        items=nodes()
        if any(package in n.get("package","").lower() for n in items):
            return items
        time.sleep(.5)
    raise AssertionError("Missing system window "+package)


def choose_pdf():
    taps=0
    pause=0
    for step in range(22):
        screen=nodes()
        app=[n for n in screen if n.get("package")==ui.PACKAGE]
        if any(n.get("text")=="Local16.pdf" for n in app):
            return
        items=[n for n in screen if "documentsui" in n.get("package","").lower()]
        if step in (0,2,6,12,20):
            print("Picker",step,[(n.get("resource-id"),n.get("text"),n.get("content-desc")) for n in items if n.get("clickable")=="true"][:18],flush=True)
        target=next((n for n in items if n.get("text","").strip() in ("Local16.pdf","Local16")
                     and n.get("resource-id","").endswith(":id/title")),None)
        if target is None:
            target=next((n for n in items if n.get("text","").strip() in ("Local16.pdf","Local16")
                         and "preview" not in n.get("resource-id","").lower()),None)
        if taps:
            confirm=next((n for n in items if n.get("enabled")=="true" and (
                n.get("resource-id","").split("/")[-1] in ("action_menu_select","action_menu_open","button_select","action_select","action_open","action_menu_confirm","button_open","action_menu_done")
                or any(n.get(k,"").strip().casefold() in ("open","select","choose","done","ok","فتح","اختيار","تحديد","تم","موافق") for k in ("content-desc","text"))
            )),None)
            if confirm is not None:
                print("Confirming DocumentsUI selection",confirm.get("resource-id"),flush=True)
                ui.tap(confirm)
                time.sleep(.8)
                continue
            if items and target is None and "QuickViewActivity" in ui.adb("shell","dumpsys","activity","top").split("ACTIVITY ")[-1][:230]:
                ui.adb("shell","input","keyevent",4)
                pause=0
                continue
        if pause:
            pause-=1
            time.sleep(.5)
            continue
        if target is not None:
            print("Local PDF title",target.get("resource-id"),target.get("bounds"),flush=True)
            if taps%2==0:
                x,y,r,b=ui.bounds(target)
                ui.adb("shell","input","swipe",(x+r)//2,(y+b)//2,(x+r)//2,(y+b)//2,850)
            else:
                ui.tap(target)
            taps+=1
            pause=2
        elif step>=1:
            drawer=next((n for n in items if n.get("content-desc","").casefold() in
                         ("show roots","show navigation drawer","open navigation drawer","عرض الجذور","إظهار الجذور")),None)
            download=next((n for n in items if n.get("resource-id","").endswith(":id/root_downloads")
                           or n.get("text") in ("Downloads","Download","التنزيلات","عمليات التنزيل")),None)
            if download is not None:
                ui.tap(download)
            elif drawer is not None and step in (2,7,15):
                ui.tap(drawer)
        time.sleep(.8)
    raise AssertionError("No verified PDF selection returned to the letter")


def pdf_page(number,attempt):
    ui.find(f"الصفحة {number} من 2",scroll=1)
    for _ in range(7):
        items=nodes()
        if any(n.get("content-desc")=="Preview16.pdf" for n in items) and "LOCAL_PDF "+str(attempt) in trace():
            return
        time.sleep(.5)
    raise AssertionError("Page did not render "+str(number))


def run():
    adb,click,find=ui.adb,ui.click,ui.find
    info=adb("shell","dumpsys","package",ui.PACKAGE)
    assert ui.PACKAGE in info and "android.permission.INTERNET" not in info
    adb("shell","settings","put","secure","show_ime_with_hard_keyboard","0")
    adb("shell","wm","size","1080x2520")
    adb("shell","wm","density",300)
    adb("logcat","-c")
    adb("shell","am","start","-n",ui.PACKAGE+"/.Standard")
    ui.login("مكتب الإنشاء",True,"المعتمد التجريبي")
    click("الصادر")
    click("Letter16",1)
    click("تفاصيل الاستلام والاعتماد",1)
    find("المكاتب المستلمة والمحالة إليها",scroll=1)
    find("الاسم · Approver16",scroll=1)
    find("البصمة · ABCD16",scroll=1)
    click("إخفاء التفاصيل",-1)
    find("تفاصيل الاستلام والاعتماد",scroll=-1)
    record("HISTORY")
    click("إضافة تأشيرة توجيهية",1)
    click("إلغاء",1)
    find("إضافة تأشيرة توجيهية")
    assert "DIRECT_OK" not in trace()
    record("CANCEL")
    click("إضافة تأشيرة توجيهية",1)
    click("للتنفيذ بموجبه",1)
    click("للدراسة وإبداء الرأي")
    ui.fill(0,"Desk16")
    ui.fill(1,"Note16")
    click("حفظ التأشيرة والتوجيه",1)
    find("للدراسة وإبداء الرأي · Desk16",scroll=1)
    find("Note16",scroll=1)
    assert "DIRECT_OK" in trace()
    record("DIRECT")
    click("Preview16.pdf",1)
    pdf_page(1,1)
    click("التالي",1)
    pdf_page(2,2)
    click("السابق",1)
    pdf_page(1,3)
    record("PDF")
    click("التالي",1)
    find("تعذرت معاينة هذا الملف.",scroll=1)
    assert "LOCAL_PDF 4" in trace()
    click("العودة إلى أول صفحة",1)
    pdf_page(1,5)
    record("RECOVER")
    click("حفظ المرفق")
    system_window("documentsui")
    record("SAVE")
    adb("shell","input","keyevent",4)
    find("إغلاق")
    click("إغلاق")
    find("طباعة المراسلة A4",scroll=-1)
    record("CLOSE")
    click("رجوع")
    click("Follow16",1)
    click("Reply16.pdf",1)
    system_window("documentsui")
    record("CASEFILE")
    adb("shell","input","keyevent",4)
    click("استكمال البيانات",1)
    click("إرفاق ملف الاستكمال",1)
    choose_pdf()
    find("Local16.pdf",scroll=1)
    find("إزالة مرفق الاستكمال",scroll=-1)
    record("PICK")
    click("إزالة مرفق الاستكمال")
    find("إرفاق ملف الاستكمال",scroll=1)
    record("REMOVE")
    click("إلغاء",1)
    click("طباعة المراسلة A4",1)
    system_window("printspooler")
    adb("shell","input","keyevent",4)
    find("طباعة المراسلة A4",scroll=1)
    record("PRINT")
    print("DETAIL16 COMPLETE",len(passed),flush=True)


if __name__=="__main__":
    if sys.argv[1:]==["--prepare"]:
        prepare()
    elif not sys.argv[1:]:
        try:
            run()
        except Exception:
            OUT.mkdir(exist_ok=True)
            (OUT/"failure.png").write_bytes(subprocess.check_output(["adb","exec-out","screencap","-p"],timeout=30))
            print(trace(),flush=True)
            raise
    else:
        raise SystemExit("Use --prepare in an isolated checkout, no arguments in emulator, or --parse job.log jobID")



