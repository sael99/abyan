"""Run --prepare only in a clean disposable checkout, then build debug and run on API 30."""
import json,sys,time,subprocess
from pathlib import Path
sys.path.insert(0,str(Path("android-compose/checks").resolve()))
import extended as ui
ui.PACKAGE="org.abyan.correspondence.compose.stafftest"
adb,click,find=ui.adb,ui.click,ui.find
EXTRA=r'''
        check(token=="first.clerk")
        fun item()=JSONObject().put("id","cancel16").put("title","Cancel16").put("body","Body16")
            .put("referenceNumber","QA-016").put("authorUid",token).put("sourceOfficeId","first")
            .put("originalDestinationOfficeId","third").put("status","draft").put("priority","normal")
            .put("receivedOffices",JSONArray()).put("archivedOffices",JSONArray())
        when(route){
            "/api/inbox" -> {
                check(method=="GET")
                val uri=android.net.Uri.parse(path)
                val page=requireNotNull(uri.getQueryParameter("page")).toInt()
                val size=requireNotNull(uri.getQueryParameter("size")).toInt()
                val rows=JSONArray()
                for(i in ((page-1)*size) until minOf(55,page*size)){
                    rows.put(item().put("id","id"+i).put("title","Mail"+i).put("sourceOfficeId","third")
                        .put("status","sent").put("referenceNumber","TEST-"+i))
                }
                trace("INBOX "+path)
                return empty.put("letters",rows).put("total",55).put("page",page).put("size",size)
            }
            "/api/letters" -> {
                check(method=="GET" && "box=outbox" in path)
                return empty.put("letters",JSONArray().put(item())).put("total",1)
            }
            "/api/letters/cancel16" -> {
                trace("OPEN DRAFT")
                return empty.put("letter",item()).put("attachments",JSONArray())
            }
            "/api/letters/cancel16/followup" -> return empty.put("people",JSONArray())
            "/api/letters/cancel16/read" -> return empty
            "/api/letters/cancel16/submit" -> {
                trace("UNEXPECTED SUBMIT")
                error("cancel did not prevent submission")
            }
            else -> throw StaffError(404,"Unknown staff test route")
        }
    }
}
'''
def prepare():
    marker='        if (route=="/api/letters" && method=="POST")'
    assert ui.KOTLIN.count(marker)==1
    ui.KOTLIN=ui.KOTLIN.split(marker)[0]+EXTRA
    ui.prepare()
    assert "android.permission.INTERNET" not in Path("android-compose/app/src/main/AndroidManifest.xml").read_text()
    print("OFFLINE PREPARED",ui.PACKAGE)
def shot(name):
    folder=Path("staff-screens")
    folder.mkdir(exist_ok=True)
    (folder/(name+".png")).write_bytes(subprocess.check_output(["adb","exec-out","screencap","-p"]))
def passed(test,*ids):
    print("PASS STAFF16",json.dumps(dict(test=test,ids=ids),ensure_ascii=False),flush=True)
def trace():
    return adb("logcat","-d","-s","AbyanFlow:I")
def actual(expected,before=0):
    for _ in range(20):
        rows=[s for s in trace().splitlines() if "INBOX /api/inbox?" in s]
        if len(rows)>before and expected in rows[-1]:return
        time.sleep(.3)
    raise AssertionError((expected,trace()[-600:]))
def request_count():
    return trace().count("INBOX /api/inbox?")
def menu(current,option,expect):
    before=request_count()
    click(current,1);click(option)
    actual(expect,before)
    find(option,scroll=1)
def shortcuts():
    for label,title in [("متابعة الطلب","متابعة طلب"),("تقديم طلب مواطن","تقديم طلب أو شكوى")]:
        click(label,1)
        find(title,scroll=1)
        click("رجوع",-1)
        find("دخول الموظفين",scroll=-1)
        passed("Login shortcut "+label,221)
def cancel():
    click("الصادر")
    find("Cancel16")
    passed("Staff home outgoing shortcut",264)
    click("Cancel16",1)
    find("Body16")
    assert "OPEN DRAFT" in trace()
    click("إحالة للاعتماد",1)
    find("تأكيد الإجراء على هذه المراسلة؟")
    shot("dialog")
    click("إلغاء")
    find("إحالة للاعتماد")
    find("Body16")
    assert "UNEXPECTED SUBMIT" not in trace()
    passed("Cancel draft submission, mutation not sent",262,231,233)
    click("رجوع",-1)
    find("Cancel16")
    click("رجوع",-1)
    find("المحرر التجريبي")
    passed("Back to dashboard",223)
def inbox():
    click("الوارد")
    find("تحديث القائمة")
    actual("page=1&size=25")
    passed("Staff home inbox shortcut",264)
    before=request_count()
    click("تحديث القائمة")
    actual("page=1&size=25",before)
    passed("Refresh inbox",236)
    target=ui.find(field=0)
    ui.tap(target);time.sleep(.6)
    adb("shell","input","text","Mail");time.sleep(.7)
    if "mInputShown=true" in adb("shell","dumpsys","input_method"):adb("shell","input","keyevent",4)
    click("بحث")
    actual("search=Mail&")
    passed("Search Mail in inbox",237,238)
    click("تصفية الوارد")
    find("جميع المكاتب")
    passed("Open inbox filters",239)
    menu("جميع المكاتب","مكتب الاستلام","source=second")
    menu("مكتب الاستلام","جميع المكاتب","priority=&source=")
    passed("Source office selection and all offices",240,241)
    current="جميع الأولويات"
    for label,value,idx in [("عادية","normal",244),("عاجلة","urgent",245),("عاجلة جدًا","top_urgent",246),("جميع الأولويات","",243)]:
        menu(current,label,"priority="+value+"&source=")
        passed("Inbox priority "+label,242,idx)
        current=label
    before=request_count()
    click("تطبيق التصفية")
    actual("search=Mail&priority=&source=",before)
    passed("Apply inbox filters",247)
    menu("25 مراسلة في الصفحة","10 مراسلة في الصفحة","page=1&size=10")
    find("صفحة 1 من 6")
    passed("Select page size ten",259)
    click("التالي")
    find("صفحة 2 من 6");actual("page=2&size=10")
    passed("Next inbox page",261)
    click("السابق")
    find("صفحة 1 من 6");actual("page=1&size=10")
    passed("Previous inbox page",260)
    click("مسح البحث والتصفية")
    actual("size=10&search=&priority=&source=")
    passed("Clear search and filters",258)
    shot("inbox")
def start():
    adb("shell","am","start","-n",ui.PACKAGE+"/.Standard")
    find("دخول الموظفين",scroll=-1)
def run():
    info=adb("shell","dumpsys","package",ui.PACKAGE)
    assert ui.PACKAGE in info and "android.permission.INTERNET" not in info
    adb("shell","settings","put","secure","show_ime_with_hard_keyboard","0")
    adb("shell","wm","size","1080x3200");adb("shell","wm","density",240)
    adb("logcat","-c")
    start()
    errors=[]
    for test in (shortcuts,cancel,inbox):
        try:
            if test!=shortcuts:
                if errors:
                    adb("shell","am","force-stop",ui.PACKAGE)
                    adb("shell","pm","clear",ui.PACKAGE)
                    start()
                if test==cancel or errors:ui.login("مكتب الإنشاء",False,"المحرر التجريبي")
            test()
        except Exception as e:
            errors.append(test.__name__)
            print("FAIL test_"+test.__name__,repr(e),flush=True)
            shot(test.__name__+"-failure")
    print(trace(),flush=True)
    assert not errors,errors
if __name__=="__main__":
    if sys.argv[1:]==["--prepare"]:prepare()
    else:run()
