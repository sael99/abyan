"""Offline-only HomepageEditor regression. Prepare a dedicated disposable checkout."""
import json
from pathlib import Path
import subprocess
import sys
import time

sys.path.insert(0,str(Path("android-compose/checks").resolve()))
import extended as ui

ui.PACKAGE="org.abyan.correspondence.compose.hometest"
folder=Path("home-screens")
passed=[]
CASES=r'''
        check(token=="first.manager" && method=="GET")
        fun item(id:String) = JSONObject().put("id",id).put("title",id).put("description","").put("href","")
        fun section(id:String) = JSONObject().put("id",id).put("visible",true)
            .put("text",JSONObject().put("title",id)).put("items",JSONArray())
        fun card(id:String) = JSONObject().put("id",id).put("title",id).put("description","بطاقة")
            .put("status","published")
        when(route) {
            "/api/admin/content/homepage" -> {
                homeLoads++
                trace("HOME GET "+homeLoads)
                val hero=section("hero").put("text",JSONObject().put("title",""))
                    .put("items",JSONArray().put(item("Alpha16")).put(item("Beta16")))
                val services=section("services").put("sourceIds",JSONArray().put("North16").put("South16"))
                return empty.put("header",section("header")).put("footer",section("footer"))
                    .put("sections",JSONArray().put(services).put(hero))
            }
            "/api/admin/content" -> {
                cardLoads++
                trace("CARDS GET "+cardLoads)
                val now=android.os.SystemClock.elapsedRealtime()
                if (initialCardsAt==0L) initialCardsAt=now
                // Initial composition can start more than one load. Keep the
                // fixture unavailable through that whole startup burst.
                if (now-initialCardsAt<4000L) throw StaffError(503,"فشل تجريبي")
                trace("CARDS RECOVERED")
                return empty.put("services",JSONArray().put(card("North16")).put(card("South16")))
            }
            else -> error("Invalid fixture request")
        }
    }
}
'''


def prepare():
    marker='        if (route=="/api/letters" && method=="POST")'
    assert ui.KOTLIN.count(marker)==1
    base=ui.KOTLIN.split(marker)[0]
    key='.put("canApprove",role=="manager")'
    assert base.count(key)==1 and base.count('private var active = ""')==1
    ui.KOTLIN=base.replace(key,key+'.put("canManageAccounts",true)').replace(
        'private var active = ""','private var active = ""\n    private var homeLoads=0\n    private var cardLoads=0\n    private var initialCardsAt=0L')+CASES
    ui.prepare()
    root=Path("android-compose/app/src/main")
    assert "android.permission.INTERNET" not in (root/"AndroidManifest.xml").read_text(encoding="utf-8")
    # Capture the outbound URI at the Android platform boundary. Never open a browser.
    activity=root/"java/org/abyan/correspondence/StaffActivity.kt"
    code=activity.read_text(encoding="utf-8")
    anchor="CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl)"
    assert code.count(anchor)==1
    code=code.replace(anchor,'''CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl,
                androidx.compose.ui.platform.LocalUriHandler provides object: androidx.compose.ui.platform.UriHandler {
                    override fun openUri(uri: String) {
                        check(uri == "https://fixture.invalid/")
                        android.util.Log.i("AbyanFlow","HOME URI CAPTURED")
                    }
                })''')
    activity.write_text(code,encoding="utf-8")


def ok(marker):
    passed.append(marker)
    folder.mkdir(exist_ok=True)
    (folder/"checks.json").write_text(json.dumps(passed,ensure_ascii=False,indent=2),encoding="utf-8")
    print("PASS",marker,flush=True)


def shot(name):
    folder.mkdir(exist_ok=True)
    (folder/(name+".png")).write_bytes(subprocess.check_output(["adb","exec-out","screencap","-p"],timeout=30))


def event(marker):
    for _ in range(12):
        if marker in ui.adb("logcat","-d","-s","AbyanFlow:I"):
            ok(marker)
            return
        time.sleep(0.5)
    raise AssertionError(marker)


def nodes():
    for _ in range(5):
        time.sleep(.45)
        if "dumped" not in ui.adb("shell","uiautomator","dump","/sdcard/flow.xml").lower():
            continue
        tree=ui.ElementTree.fromstring(ui.adb("shell","cat","/sdcard/flow.xml"))
        result=[n for n in tree.iter("node") if n.get("package")==ui.PACKAGE and ui.bounds(n)[3]-ui.bounds(n)[1]>8]
        if result:
            return result
    raise AssertionError("No visible editor")


def ordered(a,b,marker):
    for _ in range(3):
        current=nodes()
        positions={n.get("text"):ui.bounds(n)[1] for n in current if n.get("text") in (a,b)}
        if a in positions and b in positions and positions[a]<positions[b]:
            ok(marker)
            return
    print([(n.get("text"),n.get("bounds")) for n in current if n.get("text")],flush=True)
    raise AssertionError(marker)


def move(down):
    label="أسفل" if down else "أعلى"
    controls=sorted([n for n in nodes() if n.get("text")==label],key=lambda n:ui.bounds(n)[1])
    assert len(controls)==2, label+" "+str(len(controls))
    ui.tap(controls[0 if down else 1])


def run():
    adb,click=ui.adb,ui.click
    info=adb("shell","dumpsys","package",ui.PACKAGE)
    assert ui.PACKAGE in info and "android.permission.INTERNET" not in info
    ok("ISOLATED HOME PACKAGE")
    adb("shell","settings","put","secure","show_ime_with_hard_keyboard","0")
    adb("shell","wm","size","1080x3800")
    adb("shell","wm","density",280)
    adb("logcat","-c")
    adb("shell","am","start","-n",ui.PACKAGE+"/.Standard")
    ui.login("مكتب الإنشاء",True,"المعتمد التجريبي")
    click("تحرير الصفحة الرئيسية",1)
    retry="فشل تجريبي · إعادة تحميل البطاقات"
    ui.find(retry,scroll=1)
    time.sleep(4.5)
    click(retry)
    event("CARDS RECOVERED")
    click("فتح الصفحة المنشورة",-1)
    event("HOME URI CAPTURED")
    ui.find("إظهار القسم")
    checks=[n for n in nodes() if n.get("checkable")=="true" and n.get("checked")=="true"]
    assert len(checks)==1, "Missing section checkbox"
    ui.tap(checks[0])
    ui.find("ستُحفظ بيانات هذا القسم ولن تظهر للزوار.")
    ok("HERO HIDDEN")
    shot("01-hidden")
    prior=adb("logcat","-d","-s","AbyanFlow:I").count("HOME GET ")
    click("تحميل النسخة المنشورة",-1)
    click("إعادة التحميل")
    ui.find("النسخة المحفوظة")
    ui.find("الافتتاحية")
    assert adb("logcat","-d","-s","AbyanFlow:I").count("HOME GET ")>prior
    ok("HOME RELOAD CONFIRMED")
    click("رفع القسم")
    ui.find("توجد تغييرات غير منشورة")
    ui.fill(0,"Heading16")
    ui.find("Heading16")
    ok("SECTION TEXT EDITED")
    ui.fill(2,"Detail16")
    ui.find("Detail16")
    ok("ITEM TEXT EDITED")
    ordered("Alpha16","Beta16","ITEM INITIAL ORDER")
    move(True)
    ordered("Beta16","Alpha16","ITEM MOVED DOWN")
    shot("02-item-down")
    move(False)
    ordered("Alpha16","Beta16","ITEM MOVED UP")
    click("الافتتاحية",-1)
    click("الخدمات")
    ordered("North16","South16","CARD INITIAL ORDER")
    move(True)
    ordered("South16","North16","CARD MOVED DOWN")
    shot("03-card-down")
    move(False)
    ordered("North16","South16","CARD MOVED UP")
    click("معاينة الأقسام قبل النشر",1)
    click("هاتف",1)
    click("العرض المتاح")
    ui.find("العرض المتاح")
    click("العرض المتاح")
    click("هاتف")
    ui.find("هاتف")
    ok("PHONE CHOSEN")
    ordered("Heading16","North16 · بطاقة","SECTION MOVED UP")
    ui.find("Alpha16 · Detail16",scroll=1)
    ok("EDITED ITEM PREVIEW")
    shot("04-phone")
    click("تسجيل الخروج")
    ui.find("المكتب",scroll=1)
    event("LOGOUT first.manager")
    print("PASS home checks:",len(passed),flush=True)


if __name__=="__main__":
    if sys.argv[1:]==["--prepare"]:
        prepare()
    elif not sys.argv[1:]:
        try:
            run()
        except Exception:
            shot("failure")
            print(ui.adb("logcat","-d","-s","AbyanFlow:I"),flush=True)
            raise
    else:
        raise SystemExit("use --prepare for a disposable source copy or no arguments on installed test build")
