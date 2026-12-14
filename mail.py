"""Use --prepare ONLY in a disposable, clean Android CI checkout.

The generated APK has no Internet permission. The employee screens use a
stateful in-process fake, never the API or data from a real organization.
"""
import json
import re
import subprocess
import sys
import time
from pathlib import Path
from xml.etree import ElementTree

PACKAGE = "org.abyan.correspondence.compose.flowtest"
KOTLIN = r'''
    FlowFixture.request(path, token, method, body)
}

private object FlowFixture {
    private val offices = linkedMapOf("first" to "مكتب الإنشاء","second" to "مكتب الاستلام","third" to "مكتب الإحالة","governor_office" to "مكتب المحافظ")
    private var saved:JSONObject?=null
    private var failOffices=true
    private var firstInboxAt=0L
    private var restored=false
    private fun trace(event:String){android.util.Log.i("AbyanMail",event)}
    @Synchronized fun request(path:String, token:String, method:String, body:JSONObject?):JSONObject{
        val route=path.substringBefore('?')
        val out=JSONObject()
        val payload=body?:JSONObject()
        when(route){
            "/api/offices" -> {
                if(failOffices){ failOffices=false;throw StaffError(503,"إعادة محاولة تجريبية") }
                return out.put("offices",JSONArray(offices.map{(k,v)-> JSONObject().put("id",k).put("nameAr",v).put("isActive",true)}))
            }
            "/api/public-settings","/api/healthz" -> return out
            "/api/verify/TEST16" -> {trace("VERIFY");return out.put("isValid",false)}
            "/api/auth/login" -> {
                check(method=="POST" && payload.getString("officeId")=="first" && payload.getString("role")=="clerk" && payload.getString("password")=="FixtureOnly42")
                trace("LOGIN")
                return out.put("token","offline")
            }
        }
        check(token=="offline")
        when(route){
            "/api/auth/me" -> return out.put("user",JSONObject().put("uid","first.clerk").put("role","clerk").put("officeId","first").put("displayName","المحرر التجريبي"))
            "/api/auth/logout" -> {trace("LOGOUT");return out}
            "/api/auth/password" -> {
                trace("FORM lengths=" + payload.optString("currentPassword").length + "," + payload.optString("password").length)
                check(method=="PUT" && payload.getString("currentPassword")=="FixtureOnly42" && payload.getString("password")=="FixtureOnly77")
                trace("PASSWORD")
                return out
            }
            "/api/letters/doc/unarchive" -> {check(method=="POST");restored=true;trace("RESTORE");return out}
            "/api/letters/doc/read","/api/letters/doc/followup" -> return out.put("people",JSONArray())
            "/api/letters/doc" -> return out.put("letter",requireNotNull(saved)).put("attachments",JSONArray())
            "/api/letters","/api/inbox" -> {
                if(method=="POST"){
                    val paper=payload.getJSONObject("paperIntake")
                    check(paper.getString("sender")=="Office16" && paper.getString("reference")=="P16" && paper.getString("receivedOn")=="2026-10-12")
                    check(payload.getString("title")=="FieldTest16" && payload.getString("body")=="FixtureBody2026" && payload.getString("destinationOfficeId")=="third")
                    check(!payload.getBoolean("isCircular") && !payload.has("caseTemplate") && payload.getString("priority")=="top_urgent" && payload.getString("confidentiality")=="top_secret" && payload.getString("dueDate")=="2027-01-21")
                    trace("SAVED")
                    saved=JSONObject(payload.toString()).put("id","doc").put("sourceOfficeId","first").put("authorUid","first.clerk").put("originalDestinationOfficeId","third").put("referenceNumber","TEST-016").put("status","draft")
                    return out.put("letter",saved)
                }
                if(route=="/api/inbox"){
                    val now=android.os.SystemClock.elapsedRealtime()
                    if(firstInboxAt==0L)firstInboxAt=now
                    if(now-firstInboxAt<1000L)throw StaffError(503,"تعذر تحميل الوارد التجريبي")
                }
                val u=android.net.Uri.parse(path)
                val box=u.getQueryParameter("box")?:"inbox"
                val pg=u.getQueryParameter("page")!!.toInt()
                val size=u.getQueryParameter("size")!!.toInt()
                trace("LIST "+path)
                val archive=box=="archive"
                val n=if(archive) (if(restored)0 else 1) else 55
                val rows=JSONArray()
                for(i in ((pg-1)*size) until minOf(n,pg*size)){
                    rows.put(JSONObject().put("id",if(archive)"doc" else "row"+i).put("referenceNumber","QA-"+i)
                        .put("title","Mail"+i).put("sourceOfficeId","second").put("originalDestinationOfficeId","third")
                        .put("status","sent").put("archivedOffices",if(archive)JSONArray().put("first") else JSONArray()))
                }
                return out.put("letters",rows).put("total",n).put("page",pg).put("size",size)
            }
        }
        throw StaffError(404,"Unknown test route")
    }
}
'''


def prepare():
    app = Path("android-compose/app")
    root = app / "src/main/java/org/abyan/correspondence"
    if (app / "google-services.json").exists():
        raise RuntimeError("Run only in a clean disposable checkout without Firebase credentials")
    replacements = [
        (app / "build.gradle.kts", 'applicationId = "org.abyan.correspondence.compose"', f'applicationId = "{PACKAGE}"'),
        (app / "src/main/AndroidManifest.xml", '<uses-permission android:name="android.permission.INTERNET"/>', ''),
        (app / "src/main/AndroidManifest.xml", 'android:name="${applicationId}.Standard" android:targetActivity=".NewsActivity"',
         'android:name="${applicationId}.Standard" android:targetActivity=".StaffActivity"'),
    ]
    for file, old, new in replacements:
        contents = file.read_text(encoding="utf-8-sig")
        assert contents.count(old) == 1, str(file)
        file.write_text(contents.replace(old,new), encoding="utf-8")
    theme = root / "AbyanTheme.kt"
    text, count = re.subn(r'const val ORIGIN = (?:"[^"]+"|BuildConfig\.API_ORIGIN)', 'const val ORIGIN = "https://fixture.invalid"', theme.read_text(encoding="utf-8-sig"))
    assert count == 1
    theme.write_text(text, encoding="utf-8")
    activity = root / "StaffActivity.kt"
    code = activity.read_text(encoding="utf-8-sig")
    code=code.replace("online = network.activeNetwork != null","online = true")
    activity.write_text("\n".join(line for line in code.splitlines() if 'window.setFlags(' not in line), encoding="utf-8")
    api = root / "StaffApi.kt"
    source = api.read_text(encoding="utf-8-sig")
    marker = '    require(path.startsWith("/api/"))'
    assert marker in source
    api.write_text(source[:source.index(marker)] + KOTLIN, encoding="utf-8")


def adb(*args):
    return subprocess.check_output(["adb",*map(str,args)], text=True, timeout=30).strip()


def bounds(node):
    return tuple(map(int,re.findall(r"\d+",node.get("bounds"))))


def shot(name):
    folder = Path("mail-screens")
    folder.mkdir(exist_ok=True)
    (folder / (name+".png")).write_bytes(subprocess.check_output(["adb","exec-out","screencap","-p"]))


def find(text=None, *, scroll=0, field=None):
    until = time.monotonic() + 20
    nodes = []
    while time.monotonic() < until:
        try:
            if "dumped" not in adb("shell","uiautomator","dump","/sdcard/flow.xml").lower():
                time.sleep(1)
                continue
            tree = ElementTree.fromstring(adb("shell","cat","/sdcard/flow.xml"))
        except (ElementTree.ParseError, subprocess.CalledProcessError):
            time.sleep(1)
            continue
        nodes = [n for n in tree.iter("node") if n.get("package")==PACKAGE]
        if field is not None:
            edits = [n for n in nodes if n.get("class")=="android.widget.EditText"]
            if len(edits)>field:
                return edits[field]
        else:
            for n in nodes:
                if n.get("text")==text and bounds(n)[3]-bounds(n)[1] > 9:
                    return n
        regions = [bounds(n) for n in nodes if n.get("scrollable")=="true"]
        if scroll and regions:
            l,t,r,b=max(regions,key=lambda box:box[3]-box[1])
            x=l+(r-l)//5
            hi,lo=t+3*(b-t)//4,t+(b-t)//4
            adb("shell","input","swipe",x,hi if scroll>0 else lo,x,lo if scroll>0 else hi,550)
        time.sleep(0.7)
    print("UI controls",len(nodes),"EditText lengths",[len(n.get("text","")) for n in nodes if n.get("class")=="android.widget.EditText"],flush=True)
    raise AssertionError(f"Missing control {text} / {field}")


def tap(node):
    x,y,r,b=bounds(node)
    adb("shell","input","tap",(x+r)//2,(y+b)//2)


def click(text, scroll=0):
    tap(find(text,scroll=scroll))


def fill(index, value):
    for _ in range(3):
        target = find(field=index)
        if target.get("text"):
            return
        tap(target)
        time.sleep(1)
        adb("shell","input","text",value)
        time.sleep(0.8)
        if "mInputShown=true" in adb("shell","dumpsys","input_method"):
            adb("shell","input","keyevent",4)
        time.sleep(0.6)
    assert find(field=index).get("text")


def login(office, manager, name):
    click("المكتب",1)
    click(office)
    if manager:
        click("سكرتارية المكتب",1)
        click("مدير المكتب")
    fill(0,"FixtureOnly42")
    click("تسجيل الدخول إلى المنظومة",1)
    find(name)
    print("PASS login",name, flush=True)


def passed(test,*ids):
    print("PASS MAIL16 "+json.dumps({"test":test,"ids":list(ids)},ensure_ascii=False),flush=True)

def trace(event):
    for _ in range(20):
        if event in adb("logcat","-d","-s","AbyanMail:I"):return
        time.sleep(.25)
    raise AssertionError(event)

def menu(current,option):
    click(current,1)
    click(option,1)
    time.sleep(.5)
    find(option,scroll=1)

def screen():
    for _ in range(4):
        try:
            adb("shell","uiautomator","dump","/sdcard/flow.xml")
            root=ElementTree.fromstring(adb("shell","cat","/sdcard/flow.xml"))
            nodes=[n for n in root.iter('node') if n.get('package')==PACKAGE]
            if nodes:return nodes
        except (ElementTree.ParseError,subprocess.CalledProcessError):pass
    raise AssertionError("UI snapshot missing")

def box(label,enabled=True,do_tap=True):
    nodes=screen()
    title=next(n for n in nodes if n.get('text')==label)
    center=lambda n:(bounds(n)[1]+bounds(n)[3])//2
    checks=[n for n in nodes if n.get('checkable')=='true' or n.get('class')=='android.widget.CheckBox']
    cell=min(checks,key=lambda n:abs(center(n)-center(title)))
    assert abs(center(cell)-center(title))<55, label
    assert (cell.get('enabled')=='true')==enabled, label
    if do_tap:tap(cell)
    time.sleep(.45)

def profile():
    find("المحرر التجريبي",scroll=-1)

def test_login():
    click("تحديث المكاتب",1)
    find("المكتب")
    passed("office directory retry",212)
    click("التحقق الإلكتروني من صحة المراسلات")
    find("الرقم المرجعي")
    fill(0,"TEST16")
    click("تحقق")
    trace("VERIFY")
    find("لم نعثر على مراسلة مرسلة بهذا الرقم المرجعي.")
    click("إغلاق")
    find("المكتب")
    passed("verification dialog lookup and close",210,425,426,427)
    click("الدخول بالبريد الإلكتروني")
    fill(0,"qa16")
    find("qa16")
    click("الدخول بالمكتب والصفة")
    find("المكتب")
    passed("type email and return to office login",211,218)
    menu("سكرتارية المكتب","مدير المكتب")
    menu("مدير المكتب","سكرتارية المكتب")
    login("مكتب الإنشاء",False,"المحرر التجريبي")
    trace("LOGIN")
    passed("office clerk after explicit role choices",213,214,215,216,219,220)
    click("التحقق الإلكتروني من صحة المراسلات")
    click("إغلاق")
    profile()
    passed("staff verification dialog from home",265,427)

def test_inbox():
    click("الوارد")
    click("إعادة التحميل")
    find("بحث في المراسلات")
    passed("open inbox and retry failed list request",264,225)
    before=adb("logcat","-d","-s","AbyanMail:I").count("LIST /api/inbox")
    click("تحديث القائمة")
    find("بحث في المراسلات")
    assert adb("logcat","-d","-s","AbyanMail:I").count("LIST /api/inbox")>before
    passed("refresh inbox",236)
    fill(0,"Mail")
    click("بحث")
    trace("search=Mail")
    passed("inbox search sends query",237,238)
    click("تصفية الوارد")
    find("جميع المكاتب")
    passed("show inbox filter controls",239)
    menu("جميع المكاتب","مكتب الاستلام")
    trace("source=second")
    menu("مكتب الاستلام","جميع المكاتب")
    passed("source filter then all offices",240,241)
    priority_cycle(True)
    click("تطبيق التصفية")
    find("صفحة 1 من 3")
    passed("apply inbox filters",247)
    menu("25 مراسلة في الصفحة","10 مراسلة في الصفحة")
    find("صفحة 1 من 6")
    click("التالي")
    find("صفحة 2 من 6")
    trace("page=2&size=10")
    click("السابق")
    find("صفحة 1 من 6")
    passed("ten per page and forward back",259,260,261)
    click("مسح البحث والتصفية")
    find("بحث في المراسلات")
    trace("size=10&search=&priority=&source=")
    passed("clear search and filter",258)
    shot("inbox")
    click("رجوع")
    profile()
    passed("back to staff home",223)

def priority_cycle(inbox):
    current="جميع الأولويات"
    for label,key,i in [("عادية","normal",244),("عاجلة","urgent",245),("عاجلة جدًا","top_urgent",246),("جميع الأولويات","",243)]:
        menu(current,label)
        current=label
        if key:trace("priority="+key)
        passed(("inbox" if inbox else "outbox")+" priority "+(key or "all"),242 if inbox else 252,i if inbox else i+10)

def test_archive():
    click("أرشيف المكتب")
    find("استعادة",scroll=1)
    passed("archive shortcut",266)
    click("استعادة",1)
    click("إلغاء")
    find("استعادة")
    passed("restore dialog cancel",263,235)
    click("استعادة")
    click("تأكيد")
    trace("RESTORE")
    find("لا توجد مراسلات مطابقة.",scroll=1)
    passed("confirm restore and verify removal",263,234)
    adb("shell","input","keyevent",4)
    profile()
    passed("system back from archive",222)

def test_outbox():
    click("الرئيسية")
    click("الصادر")
    find("جميع الجهات")
    passed("workspace screen picker to outbox",226)
    menu("جميع الجهات","مكتب الإحالة")
    trace("recipient=third")
    menu("مكتب الإحالة","جميع الجهات")
    passed("recipient filter then all",248,249)
    menu("جميع الحالات","قيد الاعتماد")
    trace("status=pending")
    menu("قيد الاعتماد","جميع الحالات")
    passed("status then all statuses",250,251)
    priority_cycle(False)
    shot("outbox")
    click("مراسلة جديدة",1)
    find("الموضوع")
    passed("compose from outbox",257)

def test_new():
    fill(0,"FieldTest16")
    fill(1,"FixtureBody2026")
    find("FieldTest16")
    find("FixtureBody2026")
    passed("type subject and body",376,377)
    current="مراسلة عامة"
    for label,ident in [("طلب إفادة مالية",380),("طلب اعتماد خطة",381),("متابعة تنفيذ توجيه",382),("مراسلة عامة",379)]:
        menu(current,label)
        current=label
        if ident!=379:
            find("المكتب المستلم · مكتب المحافظ")
            box("تعميم عام",enabled=False,do_tap=False)
        passed("template "+str(ident),378,ident)
    menu("مكتب الاستلام","مكتب الإحالة")
    passed("select receiving office",388)
    box("تعميم عام")
    find("سيتم تعميمه لكافة الجهات عند الإرسال")
    passed("switch to circular distribution",387)
    box("تسجيل وارد ورقي")
    find("الجهة الورقية المرسلة")
    box("تعميم عام",enabled=False,do_tap=False)
    passed("paper intake disables circular",383)
    fill(2,"Office16")
    fill(3,"P16")
    fill(4,"2026-10-12")
    for first,items,control in [("عادية",[("عاجلة",391),("عادية",390),("عاجلة جدًا",392)],389),("عادي (تداول إداري عام)",[("سري (مقصور على القيادة)",395),("عادي (تداول إداري عام)",394),("سري للغاية ومكتوم",396)],393)]:
        for label,ident in items:
            menu(first,label)
            passed("draft option "+str(ident),control,ident)
            first=label
    fill(5,"2027-01-21")
    shot("paper")
    click("حفظ مسودة",1)
    trace("SAVED")
    find("FixtureBody2026")
    find("أرفق النسخة الممسوحة قبل الإحالة للاعتماد.",scroll=1)
    assert not any(n.get("text")=="إحالة للاعتماد" for n in screen())
    passed("paper fields and date saved; missing scan blocks submit",384,385,386,397,420)
    shot("saved")
    click("رجوع")
    find("الموضوع")
    click("رجوع")
    profile()

def test_password():
    click("تغيير كلمة المرور",1)
    find("حفظ وتسجيل الدخول مجددًا",scroll=1)
    find(field=2)
    passed("open password dialog",268)
    click("إلغاء")
    find("تسجيل الخروج")
    print("PASS CANCEL OPTIONAL",flush=True)
    click("تغيير كلمة المرور",1)
    find(field=2)
    for i,value in enumerate(("FixtureOnly42","FixtureOnly77","FixtureOnly77")):
        fill(i,value)
        lengths=[len(n.get("text","")) for n in screen() if n.get("class")=="android.widget.EditText"]
        print("Password field lengths",lengths,flush=True)
        assert len(lengths)==3 and lengths[i]>0, "Empty field "+str(i)
        passed("entered masked field "+str(i+1),227+i)
    click("حفظ وتسجيل الدخول مجددًا",1)
    trace("PASSWORD")
    find("المكتب",scroll=1)
    passed("synthetic password form and sign-out",230)

def run():
    assert adb("shell","getprop","ro.build.version.sdk")=="30"
    info=adb("shell","dumpsys","package",PACKAGE)
    assert PACKAGE in info and "android.permission.INTERNET" not in info
    adb("shell","settings","put","secure","show_ime_with_hard_keyboard","0")
    adb("shell","wm","size","1080x3200")
    adb("shell","wm","density",240)
    adb("logcat","-c")
    adb("shell","am","start","-n",PACKAGE+"/.Standard")
    click("تحديث المكاتب",1)
    login("مكتب الإنشاء",False,"المحرر التجريبي")
    trace("LOGIN")
    failed=[]
    for test in (test_password,):
        try:test()
        except Exception as exc:
            print("FAIL",test.__name__,repr(exc),flush=True)
            print(adb("logcat","-d","-b","crash")[-4000:],flush=True)
            failed.append(test.__name__)
            shot("failure-"+test.__name__)
            if test==test_password:break
            for _ in range(4):
                nodes=screen()
                if any(n.get("text")=="المحرر التجريبي" for n in nodes):break
                adb("shell","input","keyevent",4)
                time.sleep(.6)
            if test==test_outbox:
                click("تحرير مراسلة جديدة",1)
    if failed:raise AssertionError(failed)

if __name__=="__main__":
    if sys.argv[1:]==["--prepare"]:
        prepare()
    elif not sys.argv[1:]:
        try:run()
        finally:print(adb("logcat","-d","-s","AbyanMail:I"),flush=True)
    else:raise SystemExit("use --prepare or no arguments")
