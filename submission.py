"""Run only on disposable CI checkout and emulator. No network, Firebase, or live records."""
import os, re, subprocess, sys, time
from pathlib import Path
from xml.etree import ElementTree

PACKAGE = "org.abyan.correspondence.compose.submissiontest"
ADB = os.getenv("ADB","adb")
MOCK = r"""
    private var state = "awaiting_citizen"
    suspend fun json(path:String,body:JSONObject?=null):JSONObject {
        if(path=="options")return JSONObject().put("offices",org.json.JSONArray()
            .put(JSONObject().put("id","office").put("nameAr","جهة الاختبار"))
            .put(JSONObject().put("id","district").put("nameAr","مديرية الاختبار").put("category","directorate")))
            .put("smsMode","simulation")
        val p = requireNotNull(body)
        check(p.getString("phone")=="770000016")
        if(path=="submit"){
            check(p.getString("subject")=="Sample16" && p.getString("details")=="WaterService16")
            check(p.getString("kind")=="suggestion" && p.getString("category")=="water")
            check(p.getString("districtId")=="district" && p.getString("suggestedOfficeId")=="office")
            check(p.getString("submissionKey").isNotBlank() && !p.has("files") && !p.has("redactionTerms"))
            android.util.Log.i("AbyanSubmission","SUBMITTED")
            return JSONObject().put("reference","QA-160016")
        }
        check(p.getString("reference")=="QA-160016")
        when(path){
            "track" -> android.util.Log.i("AbyanSubmission","TRACKED")
            "supplement" -> {
                check(state=="awaiting_citizen" && p.getString("text")=="More16")
                state="answered"
                android.util.Log.i("AbyanSubmission","SUPPLEMENTED")
            }
            "feedback" -> {
                check(state=="answered")
                if(p.getString("action")=="reopen"){
                    check(p.getString("text")=="Issue16")
                    state="processing"
                    android.util.Log.i("AbyanSubmission","REOPENED")
                }else{
                    check(p.getString("action")=="confirm" && p.getInt("rating")==5)
                    state="closed"
                    android.util.Log.i("AbyanSubmission","CONFIRMED")
                }
            }
            else -> error("Unrecognised fixture call")
        }
        val visible = state
        if(visible=="processing")state="answered"
        return JSONObject().put("status",visible).put("proposalState","study")
            .put("supplementRequest","MoreInfo16").put("canConfirm",visible=="answered")
            .put("canReopen",visible=="answered").put("reply",if(visible=="answered")"SyntheticReply16" else "")
    }
"""

def prepare():
    app = Path("android-compose/app")
    root = app / "src/main/java/org/abyan/correspondence"
    if (app / "google-services.json").exists():
        raise RuntimeError("Run only in clean checkout without Firebase")
    replacements = [
        (app / "build.gradle.kts", 'applicationId = "org.abyan.correspondence.compose"', f'applicationId = "{PACKAGE}"'),
        (app / "src/main/AndroidManifest.xml", '<uses-permission android:name="android.permission.INTERNET"/>', ''),
        (app / "src/main/AndroidManifest.xml", 'android:name="${applicationId}.Standard" android:targetActivity=".NewsActivity"',
         'android:name="${applicationId}.Standard" android:targetActivity=".CitizenActivity"'),
    ]
    for file, old, new in replacements:
        contents = file.read_text(encoding="utf-8-sig")
        assert contents.count(old)==1, file
        file.write_text(contents.replace(old,new), encoding="utf-8")
    theme = root / "AbyanTheme.kt"
    text, count = re.subn(r'const val ORIGIN = (?:"[^"]+"|BuildConfig\.API_ORIGIN)', 'const val ORIGIN = "https://fixture.invalid"', theme.read_text(encoding="utf-8-sig"))
    assert count==1
    theme.write_text(text, encoding="utf-8")
    api = root / "CitizenApi.kt"
    text = api.read_text(encoding="utf-8-sig")
    start = text.index("    suspend fun json(")
    end = text.index("    fun fileMeta(",start)
    api.write_text(text[:start]+MOCK+text[end:], encoding="utf-8")
    print("Offline citizen fixture ready",PACKAGE)

def adb(*args):
    # ANDROID_SERIAL is inherited from the invoking job.
    return subprocess.check_output([ADB,*map(str,args)], text=True, encoding="utf-8", errors="replace", timeout=40).strip()

def bounds(node):
    return tuple(map(int,re.findall(r"-?\d+",node.get("bounds"))))

def observe():
    try:
        if "dumped" not in adb("shell","uiautomator","dump","/sdcard/submission16.xml").lower():
            return []
        return list(ElementTree.fromstring(adb("shell","cat","/sdcard/submission16.xml")).iter("node"))
    except (ElementTree.ParseError, subprocess.CalledProcessError):
        return []

def inspect_screen():
    nodes=observe()
    # Discard editable fields and all password values.
    print("Visible controls",[(n.get("text","")[:55],n.get("bounds")) for n in nodes
        if n.get("package")==PACKAGE and n.get("text") and n.get("password")!="true"
        and n.get("class")!="android.widget.EditText"][:22],flush=True)

def find(text=None, *, scroll=0, field=None, desc=None, timeout=40):
    until=time.monotonic()+timeout
    while time.monotonic()<until:
        nodes=[n for n in observe() if n.get("package")==PACKAGE]
        if field is not None:
            edits=[n for n in nodes if n.get("class")=="android.widget.EditText"]
            if len(edits)>field:
                return edits[field]
        else:
            for n in nodes:
                if desc is not None:
                    if n.get("content-desc")==desc:
                        return n
                elif ((isinstance(text,re.Pattern) and text.fullmatch(n.get("text","")))
                      or n.get("text")==text) and bounds(n)[3]-bounds(n)[1]>8:
                    return n
        regions=[bounds(n) for n in nodes if n.get("scrollable")=="true"]
        if scroll and regions:
            l,t,r,b=max(regions,key=lambda box:box[3]-box[1])
            x=l+(r-l)//5
            hi,lo=t+3*(b-t)//4,t+(b-t)//4
            adb("shell","input","swipe",x,hi if scroll>0 else lo,x,lo if scroll>0 else hi,550)
        time.sleep(0.55)
    raise AssertionError(f"Missing control {text} / {field} / {desc}")

def tap(node):
    x,y,r,b=bounds(node)
    adb("shell","input","tap",(x+r)//2,(y+b)//2)

def click(text,scroll=0):
    tap(find(text,scroll=scroll))

def fill(index,value):
    for _ in range(3):
        target=find(field=index)
        if target.get("text"):
            assert target.get("password")=="true" or target.get("text")==value
            return
        tap(target)
        time.sleep(0.85)
        adb("shell","input","text",value)
        time.sleep(0.65)
        if "mInputShown=true" in adb("shell","dumpsys","input_method"):
            adb("shell","input","keyevent",4)
        time.sleep(0.65)
    assert find(field=index).get("text")


def expect(*texts):
    until=time.monotonic()+27
    while time.monotonic()<until:
        found={n.get("text") for n in observe() if n.get("package")==PACKAGE}
        if set(texts)<=found:
            print("PASS",*texts,flush=True)
            return
        time.sleep(0.5)
    raise AssertionError("Missing "+repr(set(texts)-found))

def launch():
    adb("shell","am","force-stop",PACKAGE)
    adb("shell","am","start","-n",PACKAGE+"/.Standard")
    expect("تقديم طلب أو شكوى","الموافقة على محاكاة الرسائل النصية فقط")

def run():
    assert "package:" in adb("shell","pm","path",PACKAGE)
    assert "android.permission.INTERNET" not in adb("shell","dumpsys","package",PACKAGE)
    adb("shell","wm","size","1152x2592")
    adb("shell","wm","density","240")
    adb("shell","settings","put","secure","show_ime_with_hard_keyboard","0")
    adb("shell","pm","clear",PACKAGE)
    adb("logcat","-c")
    launch()
    click("مراجعة الطلب")
    expect("أدخل الموضوع والتفاصيل ورقم الجوال.")
    click("إحداثيات الموقع (اختياري)")
    expect("إزالة الموقع","خط العرض","خط الطول","دقة الموقع بالأمتار")
    click("إزالة الموقع")
    click("نوع الطلب · شكوى")
    click("مقترح")
    click("الفئة · عام")
    click("مياه")
    click("المديرية · اختياري")
    click("مديرية الاختبار")
    click("الجهة المقترحة · اختياري")
    click("جهة الاختبار")
    fill(0,"Sample16")
    fill(1,"WaterService16")
    fill(2,"770000016")
    click("حفظ مسودة على الجهاز")
    expect("حُفظت المسودة على هذا الجهاز.")
    launch()
    expect("نوع الطلب · مقترح","الفئة · مياه","المديرية · مديرية الاختبار","الجهة المقترحة · جهة الاختبار","Sample16","WaterService16","770000016")
    click("حذف المسودة")
    expect("حذف المسودة المحفوظة من جهازك؟")
    click("إلغاء")
    click("مراجعة الطلب")
    expect("مراجعة الطلب قبل الإرسال","مقترح · مياه","Sample16","WaterService16","رقم الجوال: 770000016","المديرية · مديرية الاختبار","الجهة المقترحة · جهة الاختبار")
    click("العودة للتعديل")
    expect("تقديم طلب أو شكوى","Sample16")
    click("مراجعة الطلب")
    click("تأكيد وإرسال")
    expect("تم استلام طلبك","رقم المتابعة: QA-160016","تم استلام الطلب وجميع مرفقاته.")
    click("متابعة الطلب")
    expect("متابعة طلب","QA-160016")
    click("عرض حالة الطلب")
    expect("أدخل رقم الطلب وبيانات المتابعة.")
    fill(1,"770000016")
    click("عرض حالة الطلب")
    expect("بانتظار استكمال البيانات","MoreInfo16","حالة المقترح · يحتاج دراسة")
    fill(2,"More16")
    click("إرسال الاستكمال")
    expect("حُدّثت حالة الطلب.","تم الرد — بانتظار تأكيد الحل","رد الجهة: SyntheticReply16")
    fill(2,"Issue16")
    click("إعادة فتح الطلب")
    expect("قيد المعالجة")
    click("عرض حالة الطلب")
    expect("تم الرد — بانتظار تأكيد الحل")
    click("التقييم الاختياري · دون تقييم")
    click("5 من 5")
    expect("التقييم الاختياري · 5 من 5")
    click("تأكيد حل الطلب")
    expect("مغلق","حُدّثت حالة الطلب.")
    click("مسح بيانات المتابعة من الشاشة")
    time.sleep(0.7)
    assert not find(field=0).get("text") and not find(field=1).get("text")
    print("PASS cleared credentials",flush=True)
    click("تقديم طلب")
    click("تقديم طلب آخر")
    expect("تقديم طلب أو شكوى","نوع الطلب · شكوى")
    click("حفظ مسودة على الجهاز")
    expect("حُفظت المسودة على هذا الجهاز.")
    click("حذف المسودة")
    click("حذف")
    expect("حُذفت المسودة.")
    click("متابعة طلب سابق")
    expect("متابعة طلب")
    click("رجوع")
    expect("تقديم طلب أو شكوى")
    logs=adb("logcat","-d","-s","AbyanSubmission:I")
    for marker in ["SUBMITTED","TRACKED","SUPPLEMENTED","REOPENED","CONFIRMED"]:
        assert marker in logs, marker
        print("PASS fixture payload",marker,flush=True)
    print("CITIZEN_SUBMISSION_PASS")

if __name__=="__main__":
    if "--prepare" in sys.argv:
        prepare()
    else:
        try:
            run()
        except Exception:
            inspect_screen()
            raise
