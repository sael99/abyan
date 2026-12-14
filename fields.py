"""Run only on disposable CI checkout and emulator. No network, Firebase, or live records."""
import os, re, subprocess, sys, time
from pathlib import Path
from xml.etree import ElementTree

PACKAGE = "org.abyan.correspondence.compose.fieldstest"
ADB = os.getenv("ADB","adb")
MOCK = r"""
    private var firstOptions=true
    private var firstTrack=true
    suspend fun json(path:String,body:JSONObject?=null):JSONObject {
        if(path=="options"){
            if(firstOptions){firstOptions=false;error("offline")}
            return JSONObject().put("offices",org.json.JSONArray().put(JSONObject().put("id","one").put("nameAr","جهة تجريبية")))
                .put("smsMode","simulation")
        }
        val p=requireNotNull(body)
        check(p.getString("reference")=="QA161" && p.getString("phone")=="770000016")
        if(path=="feedback"){
            check(p.getString("action")=="confirm" && !p.has("rating"))
            android.util.Log.i("AbyanFields","WITHOUT_RATING")
            return JSONObject().put("status","closed")
        }
        check(path=="track")
        if(firstTrack){
            firstTrack=false
            android.util.Log.i("AbyanFields","TRACK_BUSY")
            kotlinx.coroutines.delay(12500L)
        }
        return JSONObject().put("status","answered").put("canConfirm",true)
            .put("files",org.json.JSONArray().put(JSONObject().put("name","QA161.txt").put("id","fixture161")))
    }
"""
DOWNLOAD = r"""
    suspend fun download(cr:ContentResolver,uri:Uri,id:String,credentials:JSONObject) {
        check(id=="fixture161" && credentials.getString("reference")=="QA161" && credentials.getString("phone")=="770000016")
        val bytes="AbyanSynthetic161".toByteArray()
        checkNotNull(cr.openOutputStream(uri)).use{it.write(bytes)}
        check(checkNotNull(cr.openInputStream(uri)).use{it.readBytes()}.contentEquals(bytes))
        android.util.Log.i("AbyanFields","READBACK_OK")
    }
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
    download = text.index("    suspend fun download(", end)
    api.write_text(text[:start]+MOCK+text[end:download]+DOWNLOAD,encoding="utf-8")
    push=app/"src/plain/java/org/abyan/correspondence/DevicePush.kt"
    text=push.read_text(encoding="utf-8-sig")
    for old,new in [
        ("const val available = false","const val available = true"),
        ("fun allowed(c:Context) = false","fun allowed(c:Context) = true"),
        ("logout:Boolean) = Unit", '''logout:Boolean) {
            if(channel=="citizen" && details.optString("reference")=="QA161") {
                check(prefs(c).getBoolean("mute:QA161",false)==logout)
                android.util.Log.i("AbyanFields",if(logout)"MUTED" else "UNMUTED")
            }
        }''')]:
        assert text.count(old)==1,old
        text=text.replace(old,new)
    push.write_text(text,encoding="utf-8")
    print("Offline fields fixture ready",PACKAGE)

def adb(*args):
    # ANDROID_SERIAL is inherited from the invoking job.
    return subprocess.check_output([ADB,*map(str,args)], text=True, encoding="utf-8", errors="replace", timeout=40).strip()

def bounds(node):
    return tuple(map(int,re.findall(r"-?\d+",node.get("bounds"))))

def observe():
    try:
        if "dumped" not in adb("shell","uiautomator","dump","/sdcard/fields16.xml").lower():
            return []
        return list(ElementTree.fromstring(adb("shell","cat","/sdcard/fields16.xml")).iter("node"))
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

def logged(tag):
    return tag in adb("logcat","-d","-s","AbyanFields:I")

def save_document():
    click("تنزيل QA161.txt")
    for _ in range(18):
        screen=observe()
        if any(n.get("package")==PACKAGE and n.get("text")=="حُفظ المرفق في المكان المحدد." for n in screen):
            assert logged("READBACK_OK")
            print("FIELDS_DOWNLOAD_PASS",flush=True)
            return
        picker=[n for n in screen if n.get("package") in ("com.google.android.documentsui","com.android.documentsui")]
        save=next((n for n in picker if n.get("enabled")=="true" and (
            n.get("resource-id","").endswith(":id/button1") or n.get("text","").strip().casefold() in ("save","حفظ"))),None)
        if save is not None:
            print("Saving synthetic file",save.get("resource-id"),flush=True)
            tap(save)
        elif picker:
            print("Document picker controls",[(n.get("resource-id"),n.get("text")) for n in picker if n.get("clickable")=="true"][:18],flush=True)
            if any(n.get("text") in ("Downloads","التنزيلات") for n in picker):
                tap(next(n for n in picker if n.get("text") in ("Downloads","التنزيلات")))
        time.sleep(0.7)
    raise AssertionError("Document save and readback did not complete")

def run():
    assert "package:" in adb("shell","pm","path",PACKAGE)
    assert "android.permission.INTERNET" not in adb("shell","dumpsys","package",PACKAGE)
    adb("shell","wm","size","1152x2592")
    adb("shell","wm","density","240")
    adb("shell","settings","put","secure","show_ime_with_hard_keyboard","0")
    adb("shell","pm","clear",PACKAGE)
    adb("logcat","-c")
    adb("shell","am","start","-n",PACKAGE+"/.Standard")
    click("إعادة تحميل الجهات عند الاتصال")
    expect("الموافقة على محاكاة الرسائل النصية فقط")
    click("الجهة المقترحة · اختياري")
    click("جهة تجريبية")
    expect("الجهة المقترحة · جهة تجريبية")
    print("FIELDS_RELOAD_PASS",flush=True)
    click("متابعة طلب سابق")
    expect("متابعة طلب")
    fill(0,"QA161")
    fill(1,"770000016")
    click("عرض حالة الطلب")
    for _ in range(25):
        if logged("TRACK_BUSY"):break
        time.sleep(0.25)
    else:
        raise AssertionError("Tracking did not start")
    adb("shell","input","keyevent",4)
    time.sleep(0.7)
    busy=[n for n in observe() if n.get("package")==PACKAGE]
    assert any(n.get("text")=="متابعة طلب" for n in busy)
    assert not any(n.get("text")=="عرض حالة الطلب" for n in busy)
    expect("تم الرد — بانتظار تأكيد الحل")
    print("FIELDS_BUSY_BACK_PASS",flush=True)
    click("إيقاف تنبيهات هذا الطلب")
    expect("أُوقفت تنبيهات هذا الطلب على الجهاز.","استئناف تنبيهات هذا الطلب")
    click("استئناف تنبيهات هذا الطلب")
    expect("طُلب استئناف التنبيهات.","إيقاف تنبيهات هذا الطلب")
    log=adb("logcat","-d","-s","AbyanFields:I")
    assert re.search(r"\bMUTED\b.*\bUNMUTED\b",log,re.S)
    print("FIELDS_MUTE_PASS",flush=True)
    click("التقييم الاختياري · دون تقييم")
    click("4 من 5")
    click("التقييم الاختياري · 4 من 5")
    click("دون تقييم")
    expect("التقييم الاختياري · دون تقييم")
    print("FIELDS_UNRATE_PASS",flush=True)
    save_document()
    click("تأكيد حل الطلب")
    expect("مغلق")
    assert logged("WITHOUT_RATING")
    print("FIELDS_FEEDBACK_PASS",flush=True)
    print("CITIZEN_FIELDS_PASS",flush=True)

if __name__=="__main__":
    if "--prepare" in sys.argv:
        prepare()
    else:
        try:
            run()
        except Exception:
            inspect_screen()
            raise