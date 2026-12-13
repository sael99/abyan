"""Use --prepare ONLY in a disposable, clean Android CI checkout.

The generated APK has no Internet permission. The employee screens use a
stateful in-process fake, never the API or data from a real organization.
"""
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
    private val offices = linkedMapOf("first" to "مكتب الإنشاء", "second" to "مكتب الاستلام", "third" to "مكتب الإحالة")
    private val actors = mapOf("first.clerk" to "المحرر التجريبي", "first.manager" to "المعتمد التجريبي",
        "second.manager" to "المستلم التجريبي", "third.clerk" to "المحال إليه التجريبي")
    private var active = ""
    private var saved: JSONObject? = null
    private val received = linkedSetOf<String>()
    private val archived = linkedSetOf<String>()
    private fun trace(event: String) { android.util.Log.i("AbyanFlow", event) }
    @Synchronized fun request(path: String, token: String, method: String, body: JSONObject?): JSONObject {
        val route = path.substringBefore('?')
        val empty = JSONObject()
        val payload = body ?: empty
        when (route) {
            "/api/offices" -> return empty.put("offices", JSONArray(offices.map { (id,name) ->
                JSONObject().put("id",id).put("nameAr",name).put("isActive",true)
            }))
            "/api/public-settings" -> return empty
            "/api/auth/login" -> {
                val account = payload.getString("officeId") + "." + payload.getString("role")
                check(method=="POST" && account in actors && active.isEmpty() && payload.getString("password").isNotEmpty())
                active = account
                trace("LOGIN " + account)
                return empty.put("token", account)
            }
        }
        check(token.isNotBlank() && token == active)
        val office = token.substringBefore('.')
        val role = token.substringAfter('.')
        when (route) {
            "/api/auth/logout" -> { check(method=="POST"); trace("LOGOUT " + token); active = ""; return empty }
            "/api/auth/me" -> return empty.put("user", JSONObject().put("uid",token).put("officeId",office)
                .put("displayName",actors.getValue(token)).put("role",role).put("canApprove",role=="manager"))
        }
        if (route=="/api/letters" && method=="POST") {
            check(saved==null && token=="first.clerk" && payload.getString("title")=="FieldTest14" &&
                payload.getString("body")=="FixtureBody2026" && payload.getString("destinationOfficeId")=="second" &&
                !payload.getBoolean("isCircular"))
            saved = JSONObject(payload.toString()).put("id","demo14").put("sourceOfficeId",office)
                .put("authorUid",token).put("originalDestinationOfficeId","second").put("status","draft")
                .put("referenceNumber","TEST-014")
            trace("SAVED first.clerk")
            return empty.put("letter",JSONObject(requireNotNull(saved).toString()))
        }
        val item = requireNotNull(saved)
        fun copy() = JSONObject(item.toString()).put("receivedOffices", JSONArray(received.toList()))
            .put("archivedOffices",JSONArray(archived.toList()))
        val canView = office=="first" || office in received
        val status = item.getString("status")
        val base = "/api/letters/demo14"
        check(canView)
        when(route) {
            "/api/inbox", "/api/letters" -> {
                val show = when {
                    route=="/api/inbox" -> office in received && office !in archived
                    "box=outbox" in path -> office=="first"
                    "box=archive" in path -> office in archived
                    else -> false
                }
                return empty.put("letters",if(show) JSONArray().put(copy()) else JSONArray()).put("total",if(show) 1 else 0)
            }
            base -> {
                check(method=="GET")
                trace("OPEN " + token + " " + status)
                return empty.put("letter",copy()).put("attachments",JSONArray())
            }
            "$base/read" -> return empty
            "$base/followup" -> return empty.put("people",JSONArray())
        }
        check(method=="POST")
        when (route) {
            "$base/submit" -> {
                check(status=="draft" && token=="first.clerk")
                item.put("status","pending")
                trace("SUBMITTED first.clerk")
            }
            "$base/approve" -> {
                check(status=="pending" && token=="first.manager")
                item.put("status","approved")
                trace("APPROVED first.manager")
            }
            "$base/send" -> {
                check(status=="approved" && token=="first.manager" && received.isEmpty())
                item.put("status","sent")
                received.add(item.getString("originalDestinationOfficeId"))
                trace("SENT first.manager")
            }
            "$base/forward" -> {
                check(status=="sent" && token=="second.manager" && payload.getString("targetOfficeId")=="third")
                check(received.add("third"))
                trace("FORWARDED second.manager")
            }
            "$base/archive" -> {
                check(office in received && archived.add(office))
                trace("ARCHIVED " + token)
            }
            "$base/unarchive" -> {
                check(office in received && archived.remove(office))
                trace("RESTORED " + token)
            }
            else -> throw StaffError(404,"Unknown test route")
        }
        return empty.put("letter",copy())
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
    folder = Path("extended-screens")
    folder.mkdir(exist_ok=True)
    (folder / (name+".png")).write_bytes(subprocess.check_output(["adb","exec-out","screencap","-p"]))


def find(text=None, *, scroll=0, field=None):
    until = time.monotonic() + 42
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
    print([(n.get("text"),n.get("bounds")) for n in nodes if n.get("text") and n.get("password")!="true"],flush=True)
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


def transition(label):
    click(label,1)
    click("تأكيد")
    time.sleep(0.7)


def open_letter(section):
    click(section)
    click("FieldTest14",1)
    find("FixtureBody2026")
    find("TEST-014")


def run():
    info=adb("shell","dumpsys","package",PACKAGE)
    assert PACKAGE in info and "android.permission.INTERNET" not in info
    adb("shell","settings","put","secure","show_ime_with_hard_keyboard","0")
    adb("shell","wm","size","1080x2100")
    adb("shell","wm","density",360)
    adb("logcat","-c")
    adb("shell","am","start","-n",PACKAGE+"/.Standard")
    login("مكتب الإنشاء",False,"المحرر التجريبي")
    click("تحرير مراسلة جديدة",1)
    find("الموضوع")
    find("نص المراسلة")
    find("مكتب الاستلام",scroll=1)
    find("الموضوع",scroll=-1)
    fill(0,"FieldTest14")
    fill(1,"FixtureBody2026")
    click("حفظ مسودة",1)
    find("مسودة")
    find("FixtureBody2026")
    shot("01-draft")
    transition("إحالة للاعتماد")
    find("قيد الاعتماد",scroll=-1)
    print("PASS saved a draft and submitted for approval",flush=True)
    click("تسجيل الخروج")
    login("مكتب الإنشاء",True,"المعتمد التجريبي")
    open_letter("الصادر")
    transition("اعتماد المراسلة")
    find("معتمدة",scroll=-1)
    shot("02-approved")
    transition("إرسال المراسلة")
    find("مرسلة",scroll=-1)
    print("PASS separate manager account approved and sent the same draft",flush=True)
    click("تسجيل الخروج")
    login("مكتب الاستلام",True,"المستلم التجريبي")
    open_letter("الوارد")
    shot("03-received")
    click("اختر مكتب الإحالة",1)
    click("مكتب الإحالة")
    transition("إحالة")
    find("لا توجد مكاتب إضافية متاحة للإحالة.",scroll=1)
    print("PASS received at second office and forwarded to third",flush=True)
    click("تسجيل الخروج")
    login("مكتب الإحالة",False,"المحال إليه التجريبي")
    open_letter("الوارد")
    transition("أرشفة المراسلة")
    find("استعادة من الأرشيف",scroll=1)
    shot("04-archived")
    transition("استعادة من الأرشيف")
    find("أرشفة المراسلة",scroll=1)
    click("تسجيل الخروج")
    find("المكتب",scroll=1)
    trace=adb("logcat","-d","-s","AbyanFlow:I")
    for event in ("SAVED first.clerk","SUBMITTED first.clerk","OPEN first.manager pending",
                  "APPROVED first.manager","SENT first.manager","OPEN second.manager sent",
                  "FORWARDED second.manager","OPEN third.clerk sent","ARCHIVED third.clerk",
                  "RESTORED third.clerk","LOGOUT third.clerk"):
        assert event in trace, event
    print("PASS four synthetic users and three offices, receipt, archiving and restoration in the offline test double")


if __name__=="__main__":
    if sys.argv[1:]==["--prepare"]:
        prepare()
    elif not sys.argv[1:]:
        try:
            run()
        except Exception:
            shot("failure")
            print(adb("logcat","-d","-s","AbyanFlow:I"),flush=True)
            raise
    else:
        raise SystemExit("use --prepare for a disposable source copy or no arguments on an installed emulator fixture")
