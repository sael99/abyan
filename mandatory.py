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
    private var loginCount = 0
    private var changed = false
    private var session = ""
    private fun trace(event: String) { android.util.Log.i("AbyanForced", event) }
    @Synchronized fun request(path: String, token: String, method: String, body: JSONObject?): JSONObject {
        val route = path.substringBefore('?')
        val out = JSONObject()
        val payload = body ?: JSONObject()
        when (route) {
            "/api/offices" -> return out.put("offices", JSONArray().put(
                JSONObject().put("id","first").put("nameAr","مكتب الإنشاء").put("isActive",true)))
            "/api/public-settings", "/api/healthz" -> return out
            "/api/auth/login" -> {
                check(session.isEmpty() && method == "POST")
                check(payload.getString("officeId") == "first" && payload.getString("role") == "clerk")
                check(payload.getString("password") == (if (changed) "FixtureOnly77" else "FixtureOnly42"))
                loginCount++
                session = "forced-" + loginCount
                trace("LOGIN " + loginCount)
                return out.put("token",session)
            }
        }
        check(token.isNotBlank() && token == session)
        when (route) {
            "/api/auth/me" -> {
                trace("PROFILE " + loginCount + " required=" + !changed)
                return out.put("user",JSONObject().put("uid","first.clerk").put("role","clerk")
                    .put("officeId","first").put("displayName","المحرر التجريبي").put("mustChangePassword",!changed))
            }
            "/api/auth/logout" -> {
                check(method=="POST")
                trace("LOGOUT " + loginCount + " changed=" + changed)
                session = ""
                return out
            }
            "/api/auth/password" -> {
                check(method=="PUT" && loginCount==2 && !changed)
                check(payload.getString("currentPassword")=="FixtureOnly42" && payload.getString("password")=="FixtureOnly77")
                changed=true
                session=""
                trace("PASSWORD_CHANGED")
                return out
            }
        }
        trace("UNEXPECTED_ROUTE")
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
    assert "private fun PasswordPrompt(" in code and "if (!required && !visible.value)" in code, "Expected the password dialog fix"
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
    folder = Path("mandatory-screens")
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


def log():
    return adb("logcat","-d","-s","AbyanForced:I")

def event(key):
    for _ in range(25):
        if key in log():return
        time.sleep(.2)
    raise AssertionError("Missing fixture event "+key)

def passed(test,*ids):
    print("PASS MANDATORY16 "+json.dumps(dict(test=test,ids=list(ids)),ensure_ascii=False),flush=True)

def nodes():
    for _ in range(5):
        try:
            adb("shell","uiautomator","dump","/sdcard/flow.xml")
            root=ElementTree.fromstring(adb("shell","cat","/sdcard/flow.xml"))
            controls=[n for n in root.iter("node") if n.get("package")==PACKAGE]
            if controls:return controls
        except (ElementTree.ParseError,subprocess.CalledProcessError):pass
    raise AssertionError("Missing foreground test window")

def login(attempt):
    click("المكتب",1)
    click("مكتب الإنشاء")
    fill(0,"FixtureOnly77" if attempt==3 else "FixtureOnly42")
    click("تسجيل الدخول إلى المنظومة",1)
    event("PROFILE "+str(attempt)+" required="+("false" if attempt==3 else "true"))

save="حفظ وتسجيل الدخول مجددًا"

def protected():
    find(save,scroll=1)
    current=nodes()
    assert len([n for n in current if n.get("class")=="android.widget.EditText"])==3
    assert not any(n.get("text") in ("إلغاء","الوارد","الصادر","المحرر التجريبي") for n in current)

def run():
    assert adb("shell","getprop","ro.build.version.sdk")=="30"
    info=adb("shell","dumpsys","package",PACKAGE)
    assert PACKAGE in info and "android.permission.INTERNET" not in info
    adb("shell","settings","put","secure","show_ime_with_hard_keyboard","0")
    adb("shell","wm","size","1080x3200")
    adb("shell","wm","density",240)
    adb("logcat","-c")
    adb("shell","am","start","-n",PACKAGE+"/.Standard")
    login(1)
    protected()
    passed("required dialog on login",213,219,220)
    adb("shell","input","keyevent",4)
    time.sleep(.7)
    protected()
    passed("required dialog retained after system back")
    adb("shell","input","tap",20,250)
    time.sleep(.7)
    protected()
    passed("required dialog retained after outside tap")
    shot("required")
    click("تسجيل الخروج")
    event("LOGOUT 1 changed=false")
    find("المكتب",scroll=1)
    assert "PASSWORD_CHANGED" not in log()
    passed("forced dialog logout without update")
    login(2)
    protected()
    passed("second login still requires password update",213,219,220)
    for i,value in enumerate(("FixtureOnly42","FixtureOnly77","FixtureOnly77")):
        fill(i,value)
        lengths=[len(n.get("text","")) for n in nodes() if n.get("class")=="android.widget.EditText"]
        print("Password lengths",lengths,flush=True)
        assert len(lengths)==3 and lengths[i]>0
        passed("required masked field "+str(i+1),227+i)
    click(save,1)
    event("PASSWORD_CHANGED")
    find("المكتب",scroll=1)
    assert log().count("PASSWORD_CHANGED")==1
    passed("save forced change and end session",230)
    login(3)
    find("المحرر التجريبي")
    find("الوارد")
    assert "UNEXPECTED_ROUTE" not in log()
    passed("new sign-in opens normal workspace",213,219,220)
    shot("normal-home")
    click("تسجيل الخروج")
    event("LOGOUT 3 changed=true")
    find("المكتب",scroll=1)
    passed("normal workspace sign out",224)

if __name__=="__main__":
    if sys.argv[1:]==["--prepare"]:
        prepare()
    elif not sys.argv[1:]:
        try:run()
        except Exception:
            print(adb("logcat","-d","-b","crash")[-4000:],flush=True)
            raise
        finally:print(log(),flush=True)
    else:raise SystemExit("use --prepare or no arguments")
