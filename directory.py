"""Run --prepare ONLY in a disposable Android CI copy. Then assemble, install the
debug APK and run this script without arguments on a dedicated Android emulator.
Only fixtures change: private endpoints, cached articles, push availability, URI
handler. The production portal source and click handlers remain unchanged.
"""
import json, os, re, subprocess, sys, time
from pathlib import Path
from xml.etree import ElementTree as ET

PKG = "org.abyan.correspondence.compose.directorytest"
P = Path("directory-proof")
WIDTH = int(os.environ.get("DIRECTORY_DP","360"))
assert WIDTH in (360, 768, 1440)
NEWS = dict(zip(range(158,173), [119,127,137,141,147,161,162,167,169,170,178,184,192,201,201]))
PORTAL = dict(zip(range(179,210), [25,33,37,99,103,117,121,122,123,124,126,134,150,157,164,169,175,177,178,178,179,179,181,181,181,181,181,182,182,185,189]))
def prepare():
    app=Path("android-compose/app")
    root=app/"src/main/java/org/abyan/correspondence"
    if list(app.rglob("google-services.json")): raise RuntimeError("Use a disposable clean checkout without Firebase")
    def edit(path,old,new):
        s=path.read_text(encoding="utf-8-sig")
        assert s.count(old)==1, (path.name, old[:48])
        path.write_text(s.replace(old,new), encoding="utf-8")
    edit(app/"build.gradle.kts",'applicationId = "org.abyan.correspondence.compose"',f'applicationId = "{PKG}"')
    edit(app/"build.gradle.kts",'https://188.245.14.17','https://fixture.invalid')
    edit(app/"src/main/AndroidManifest.xml",'<uses-permission android:name="android.permission.INTERNET"/>','')
    edit(app/"src/plain/java/org/abyan/correspondence/DevicePush.kt",'const val available = false','const val available = true')
    theme=root/"AbyanTheme.kt"
    s=theme.read_text(encoding="utf-8-sig")
    start=s.index('    (URL(ORIGIN + path).openConnection()')
    edit(theme,s[start:s.index('\n    }',start)+6],'    throw java.io.IOException("Isolated directory")')
    # No external browser dispatch. Exercise the actual onClick and its error UI.
    edit(root/"NewsActivity.kt",'CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl)', '''CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl,
                androidx.compose.ui.platform.LocalUriHandler provides object: androidx.compose.ui.platform.UriHandler {
                    override fun openUri(uri:String) { throw IllegalStateException("External browser unavailable") }
                })''')
    feed=root/"FeedWorker.kt"
    s=feed.read_text(encoding="utf-8-sig")
    start=s.index('    fun schedule(ctx:Context)')
    edit(feed,s[start:s.index('    private fun publish(',start)],'''    fun schedule(ctx:Context) {
        state.value=Feed(listOf(
            Article("n1","news","خبر تجريبي","ملخص الخبر","[\\"تفاصيل الخبر التجريبي\\"]","[]","2026-01-03"),
            Article("a1","announcement","إعلان تجريبي","ملخص الإعلان","[\\"تفاصيل الإعلان التجريبي\\"]","[]","2026-01-04")
        ),1700000000000L)
    }
''')
    edit(feed,'executor.execute { done(runCatching { download(app) }.getOrDefault(true)) }','done(false)')
    offices=[
        dict(id="central",nameAr="مكتب تجريبي",category="executive",code="A16"),
        dict(id="branch",nameAr="فرع تجريبي",category="executive",kind="branch",districtId="zone",parentOfficeId="central",code="B16"),
        dict(id="gov",nameAr="الديوان التجريبي",category="governor",code="G16"),
        dict(id="zone",nameAr="مديرية تجريبية",category="directorate",code="D16"),
    ]
    content=dict(services=[
        dict(id="issue",officeId="central",title="خدمة نشطة",description="Alpha16",active=True,category="خدمات عامة",requirements=["وثيقة تجريبية"],steps=["أدخل البيانات"],duration="يومان",fees="مجانية",audience="الجميع",coverage="المحافظة"),
        dict(id="draft",officeId="gov",title="خدمة مخططة",description="Beta16",active=False,category="خدمات محلية")],
        officeProfiles=[dict(id="central",description="بيانات تجريبية",address="شارع الاختبار",phone="000000",email="example@fixture.invalid",workingHours="صباحاً")])
    api=root/"StaffApi.kt"
    s=api.read_text(encoding="utf-8-sig")
    edit(api,s[s.index('    require(path.startsWith("/api/"))'):],'''    when (path.substringBefore('?')) {
        "/api/offices" -> JSONObject("""OFFICES""")
        "/api/public/portal-content" -> {
            if (firstDirectoryCall.getAndSet(false)) throw StaffError(503,"offline")
            JSONObject("""CONTENT""")
        }
        "/api/public-settings" -> JSONObject()
        else -> throw StaffError(404,"fixture")
    }
}
private val firstDirectoryCall = java.util.concurrent.atomic.AtomicBoolean(true)
'''.replace("OFFICES",json.dumps(dict(offices=offices),ensure_ascii=False)).replace("CONTENT",json.dumps(content,ensure_ascii=False)))
    for f in (app/"src").rglob("*"):
        if f.suffix in (".kt",".java",".xml"):
            s=f.read_text(encoding='utf-8-sig')
            assert "188.245.14.17" not in s and "openConnection(" not in s, f
    print("PASS directory fixture prepared",PKG)

if "--prepare" in sys.argv:
    prepare()
    sys.exit(0)

proof,report=[],[]
actions=[]
def adb(*args):
    return subprocess.check_output(["adb",*map(str,args)],timeout=30).decode("utf-8","replace").strip()
def sh(*args):return adb("shell",*args)
def rect(n):return tuple(map(int,re.findall(r"-?\d+",n.get("bounds",""))))
def shot(name):
    (P/(name+".png")).write_bytes(subprocess.check_output(["adb","exec-out","screencap","-p"],timeout=20))
def save():
    for name,obj in [("report",report),("proof",proof)]:
        (P/(name+".json")).write_text(json.dumps(obj,ensure_ascii=False,indent=2),encoding="utf8")
def passed(name, *ids):
    assert all(any(a[0]==i for a in actions) for i in ids),(name,actions)
    proof.append(dict(test=name,ids=list(ids),widths=[WIDTH],report="report.json",passed=True))
    report.append(dict(test=name,actions=actions.copy(),sources={i:("NewsActivity.kt:"+str(NEWS[i]) if i in NEWS else "PortalDirectory.kt:"+str(PORTAL[i])) for i in ids}))
    actions.clear()
    save()
    print("PASS",name,list(ids),flush=True)

_cache=None
def invalidate():
    global _cache
    _cache=None
def nodes():
    global _cache
    if _cache is not None:return _cache
    for _ in range(5):
        try:
            if "dumped" not in sh("uiautomator","dump","/sdcard/dir16.xml").lower():continue
            xml=adb("exec-out","cat","/sdcard/dir16.xml")
            root=ET.fromstring(xml)
            _cache=[n for n in root.iter("node") if n.get("package")==PKG]
            return _cache
        except (ET.ParseError,subprocess.CalledProcessError,subprocess.TimeoutExpired):
            time.sleep(.5)
    raise RuntimeError("No readable UI hierarchy")
def match(n,label):
    texts=[n.get("text",""),n.get("content-desc","")]
    if label=="@edit":return n.get("class")=="android.widget.EditText"
    return any(label==s or label in s.split("\n") for s in texts)
def find(label,direction=0):
    end=time.monotonic()+34
    step=0
    while time.monotonic()<end:
        ns=nodes()
        for n in ns:
            x,y,r,b=rect(n)
            if match(n,label) and r-x>7 and b-y>10 and x>=0 and y>=0 and n.get("enabled")!="false":
                return n
        areas=[rect(n) for n in ns if n.get("scrollable")=="true" and n.get("class")!="android.widget.EditText"]
        if direction and areas and step>=1:
            l,t,r,b=max(areas,key=lambda a:a[3]-a[1])
            x=l+(r-l)//4
            high,low=t+3*(b-t)//4,t+(b-t)//4
            sh("input","swipe",x,high if direction>0 else low,x,low if direction>0 else high,430)
        invalidate()
        step+=1
        time.sleep(.45)
    raise AssertionError((label,[(n.get("text"),n.get("content-desc")) for n in ns if n.get("text") or n.get("content-desc")]))
def tap(label,i=None,d=0):
    n=find(label,d)
    x,y,r,b=rect(n)
    sh("input","tap",(x+r)//2,(y+b)//2)
    invalidate()
    actions.append([i,"tap",label,n.get("bounds")])
    time.sleep(.42)
def expect(label,d=0):
    find(label,d)
    actions.append([None,"visible",label])
def back(i=None):
    sh("input","keyevent",4)
    invalidate()
    actions.append([i,"back"])
    time.sleep(.5)
def count(n):expect("عدد النتائج · "+str(n),1)
def start(clear=False):
    if clear:
        assert "Success" in sh("pm","clear",PKG)
        if int(sh("getprop","ro.build.version.sdk"))>=33:sh("pm","grant",PKG,"android.permission.POST_NOTIFICATIONS")
    sh("am","start","-W","-n",PKG+"/.Standard")
    invalidate()
    time.sleep(1)
def drawer(label):
    tap("فتح القائمة الجانبية",160)
    tap(label,159,1)
    time.sleep(.4)
def child(label,i,expected):
    tap(label,i,1)
    expect(expected,1)
    back()
    expect("دخول الموظفين")
def pick(label,option,i,j=None):
    tap(label,i,-1)
    tap(option,j)
def test():
    assert adb("get-serialno").startswith("emulator-")
    assert "android.permission.INTERNET" not in sh("dumpsys","package",PKG)
    assert PKG in sh("pm","list","packages",PKG)
    sh("settings","put","secure","show_ime_with_hard_keyboard","0")
    pixels,density={360:(900,400),768:(1536,320),1440:(1800,200)}[WIDTH]
    sh("wm","size",str(pixels)+"x"+str(max(2650,pixels+400)))
    sh("wm","density",density)
    start(True)
    tap("لاحقًا",172)
    expect("إرسال بلاغ")
    passed("defer opt-in",172)
    start(True)
    tap("تفعيل التنبيهات",171)
    expect("إرسال بلاغ")
    assert 'name="opted" value="true"' in sh("run-as",PKG,"cat","shared_prefs/device-push.xml")
    passed("opt in with mock push provider",171)
    child("دخول الموظفين",161,"الدخول بالبريد الإلكتروني")
    child("إرسال بلاغ",163,"نوع الطلب · بلاغ خدمي")
    child("متابعة بلاغ",164,"عرض حالة الطلب")
    child("تقديم طلب أو شكوى",165,"نوع الطلب · شكوى")
    child("متابعة طلب",166,"عرض حالة الطلب")
    child("تسجيل الدخول",167,"الدخول بالبريد الإلكتروني")
    passed("home staff, complaints, report and tracking routes",161,163,164,165,166,167)
    tap("عرض الكل",168,1)
    expect("آخر أخبار المحافظة")
    tap("خبر تجريبي",169,1)
    expect("تفاصيل الخبر التجريبي")
    shot("01-news")
    tap("العودة إلى الأخبار والإعلانات",162)
    expect("خبر تجريبي")
    back(158)
    expect("دخول الموظفين")
    passed("news list, detail and return",168,169,162,158)
    drawer("الإعلانات")
    tap("إعلان تجريبي",169)
    expect("تفاصيل الإعلان التجريبي")
    back(158)
    expect("إعلان تجريبي")
    back(158)
    expect("دخول الموظفين")
    passed("drawer announcement and hardware back",160,159,169,158)
    tap("دليل الخدمات",170,1)
    expect("تعذّر تحميل الدليل.")
    tap("إعادة المحاولة",189)
    count(2)
    passed("home directory link and service failure retry",170,189)
    tap("المتاحة فقط",196)
    count(1)
    expect("خدمة نشطة",1)
    tap("عرض جميع الخدمات",196,-1)
    count(2)
    pick("كل الفئات","خدمات محلية",197)
    count(1)
    expect("خدمة مخططة",1)
    pick("خدمات محلية","كل الفئات",197,198)
    count(2)
    pick("كل الجهات","مكتب تجريبي",199)
    count(1)
    pick("مكتب تجريبي","كل الجهات",199,200)
    count(2)
    shot("02-filters")
    passed("services availability, category and office filters",196,197,198,199,200)
    tap("@edit",195,-1)
    sh("input","text","xyz16")
    actions.append([195,"input","xyz16"])
    time.sleep(.6)
    if "mInputShown=true" in sh("dumpsys","input_method"):back()
    expect("لا توجد نتائج مطابقة.",1)
    tap("مسح البحث والتصفية",208,-1)
    count(2)
    passed("search empty state and reset",195,208)
    tap("خدمة مخططة",209,1)
    expect("التقديم غير متاح حالياً",1)
    tap("العودة إلى الدليل",183,-1)
    count(2)
    tap("خدمة نشطة",209,1)
    expect("مجانية")
    expect("• وثيقة تجريبية",1)
    expect("• أدخل البيانات",1)
    shot("03-service")
    child("بدء الطلب",192,"نوع الطلب · شكوى")
    tap("الجهة المسؤولة · مكتب تجريبي",191,-1)
    expect("رمز الجهة · A16")
    expect("شارع الاختبار")
    tap("فرع تجريبي",194,1)
    expect("رمز الجهة · B16")
    tap("المديرية · مديرية تجريبية",190)
    expect("رمز الجهة · D16")
    back(182)
    expect("رمز الجهة · B16")
    tap("المكتب الرئيسي · مكتب تجريبي",190)
    expect("رمز الجهة · A16")
    tap("خدمة نشطة",193,1)
    expect("مجانية")
    tap("العودة إلى الدليل",183,-1)
    count(2)
    tap("الرئيسية",183,-1)
    expect("دخول الموظفين")
    passed("service, responsible office, branch, district and history",209,183,192,191,194,190,182,193)
    drawer("الخصوصية والمساعدة")
    tap("المساعدة والتواصل",184)
    expect("اختر قناة التواصل المناسبة لموضوعك.")
    child("تقديم شكوى أو مقترح",185,"نوع الطلب · شكوى")
    child("متابعة بلاغ أو طلب",186,"عرض حالة الطلب")
    tap("دليل المديريات",188)
    count(1)
    tap("مديرية تجريبية",209)
    expect("رمز الجهة · D16")
    back(182)
    count(1)
    tap("الرئيسية",183)
    passed("privacy, contact, complaint and tracking links, district",184,185,186,188,209,182,183)
    drawer("تواصل معنا")
    tap("دليل الجهات",187)
    count(3)
    for option,n,i in [("ديوان المحافظة","الديوان التجريبي",203),("المكاتب والإدارات","مكتب تجريبي",204),("فروع المكاتب","فرع تجريبي",205)]:
        pick("كل أنواع الجهات",option,201,i)
        count(1)
        expect(n,1)
        pick(option,"كل أنواع الجهات",201,202)
        count(3)
    pick("جميع المديريات","مديرية تجريبية",206)
    count(1)
    expect("فرع تجريبي",1)
    shot("04-district-filter")
    pick("مديرية تجريبية","جميع المديريات",206,207)
    count(3)
    tap("الرئيسية",183,-1)
    passed("office type and district filters",187,201,202,203,204,205,206,207)
    drawer("عن محافظة أبين")
    expect("أبين ومقوماتها")
    tap("المساحة الإدارية · 16,943 كم²",180,1)
    expect("تعذّر فتح المصدر الخارجي.",1)
    tap("تعرّف إلى المديريات",179,-1)
    count(1)
    tap("الرئيسية",183,-1)
    drawer("عن محافظة أبين")
    tap("عرض دليل الخدمات",181,1)
    count(2)
    shot("05-services")
    passed("about, simulated unavailable browser, districts and services",180,179,181)
    print("PASS directory controls",sorted({i for p in proof for i in p["ids"]}),flush=True)
if __name__=="__main__":
    P.mkdir(exist_ok=True)
    try:
        test()
    except Exception as e:
        report.append(dict(test="interrupted",actions=actions,reason=str(e)[:1200]))
        save()
        shot("failure")
        raise
