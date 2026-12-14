"""Offline editor UI. Use --prepare once in a disposable checkout, then run on CI emulator."""
import json
from pathlib import Path
import subprocess
import sys
import time

sys.path.insert(0, str(Path("android-compose/checks").resolve()))
import extended as ui

ui.PACKAGE = "org.abyan.correspondence.compose.editortest"
folder = Path("editor-screens")
passed = []

CASES = r'''
        check(token == "first.manager")
        fun card(id: String, title: String) = JSONObject().put("id",id).put("title",title)
            .put("status","published").put("description","بطاقة تجريبية")
        fun section(id: String, title: String) = JSONObject().put("id",id).put("visible",true)
            .put("text",JSONObject().put("title",title)).put("items",JSONArray())
        fun picture(id:String) = JSONObject().put("id",id).put("alt","صورة "+id)
            .put("base64","iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=")
        when (route) {
            "/api/admin/content/homepage" -> {
                if (method=="PUT") {
                    check(payload.getString("reason")=="Home16")
                    val rows=payload.getJSONArray("sections")
                    check(rows.length()==2 && rows.getJSONObject(1).getString("id")=="hero")
                    val services=rows.getJSONObject(0)
                    check(services.getString("id")=="services")
                    val ids=services.getJSONArray("sourceIds")
                    check(ids.length()==1 && ids.getString(0)=="demo")
                    check(payload.getJSONObject("header").getString("id")=="header")
                    check(payload.getJSONObject("footer").getString("id")=="footer")
                    saved=JSONObject(payload.toString())
                    trace("HOME PUT OK")
                    return empty
                }
                check(method=="GET")
                trace("HOME GET")
                return saved?.let { JSONObject(it.toString()) } ?: empty.put("header",section("header","رأس البوابة"))
                    .put("sections",JSONArray().put(section("hero","مرحبًا")).put(section("services","خدماتنا")))
                    .put("footer",section("footer","نهاية الصفحة"))
            }
            "/api/admin/content" -> {
                check(method=="GET")
                trace("DIRECTORY GET")
                val demo=card("demo","خدمة الاختبار").put("officeId","first").put("revision",7)
                    .put("category","فئة").put("audience","الجميع").put("fees","مجانًا")
                    .put("duration","يوم").put("coverage","المحافظة")
                    .put("requirements",JSONArray().put("هوية")).put("steps",JSONArray().put("تسجيل"))
                return empty.put("services",JSONArray().put(demo))
            }
            "/api/admin/content/services" -> {
                trace("SERVICE REQUEST "+method+" "+payload.toString())
                check(method=="PUT" && payload.getString("id")=="demo" && payload.getInt("revision")==7)
                check(payload.getString("officeId")=="second" && payload.getString("status")=="draft")
                check(payload.getString("reason")=="Directory16" && payload.getJSONArray("steps").getString(0)=="تسجيل")
                trace("SERVICE PUT OK")
                return empty
            }
            "/api/admin/bulletins" -> {
                check(method=="GET")
                trace("NEWS GET")
                val draft=JSONObject().put("title","خبر تجريبي").put("summary","ملخص تجريبي")
                    .put("body",JSONArray().put("الفقرة الأولى")).put("kind","news")
                    .put("images",JSONArray().put(picture("one")).put(picture("two")))
                return empty.put("entries",JSONArray().put(JSONObject().put("id","article")
                    .put("revision",4).put("draft",draft).put("published",JSONObject().put("revision",4))))
            }
            "/api/admin/bulletins/article" -> {
                check(method=="PUT" && payload.getInt("revision")==4)
                when(payload.getString("action")) {
                    "draft" -> {
                        val draft=payload.getJSONObject("draft")
                        check(draft.getString("kind")=="announcement" && draft.getString("title")=="خبر تجريبي")
                        check(draft.has("issuer") && draft.has("deadline"))
                        val images=draft.getJSONArray("images")
                        check(images.length()==2 && images.getJSONObject(0).getString("id")=="two")
                        check(images.getJSONObject(1).getString("id")=="one")
                        trace("DRAFT COVER OK")
                    }
                    "withdraw" -> {
                        check(!payload.has("draft"))
                        trace("WITHDRAW OK")
                    }
                    else -> error("unexpected bulletin action")
                }
                return empty
            }
            else -> throw StaffError(404,"Unknown editor fixture route")
        }
    }
}
'''


def prepare():
    marker = '        if (route=="/api/letters" && method=="POST")'
    assert ui.KOTLIN.count(marker) == 1
    base = ui.KOTLIN.split(marker)[0]
    key = '.put("canApprove",role=="manager")'
    assert base.count(key) == 1
    ui.KOTLIN = base.replace(key, key+'.put("canManageAccounts",true).put("canPublishBulletins",true)') + CASES
    ui.prepare()
    manifest = Path("android-compose/app/src/main/AndroidManifest.xml").read_text(encoding="utf-8")
    assert "android.permission.INTERNET" not in manifest


def shot(name):
    folder.mkdir(exist_ok=True)
    (folder/(name+".png")).write_bytes(subprocess.check_output(["adb","exec-out","screencap","-p"],timeout=30))


def passed_check(label):
    passed.append(label)
    print("PASS",label,flush=True)
    folder.mkdir(exist_ok=True)
    (folder/"checks.json").write_text(json.dumps(passed,ensure_ascii=False,indent=2),encoding="utf-8")


def see(text, direction=1):
    ui.find(text,scroll=direction)
    passed_check(text)


def event(label):
    for _ in range(16):
        trace=ui.adb("logcat","-d","-s","AbyanFlow:I")
        if label in trace:
            passed_check(label)
            return
        time.sleep(0.5)
    raise AssertionError("Missing fixture event "+label)


def fill_reason(value):
    # Compose exposes only the visible subset of the form. Use the last
    # visible editor once the save control is in view, never a fixed index.
    ui.find("حفظ المحتوى",scroll=1)
    for attempt in range(3):
        ui.adb("shell","uiautomator","dump","/sdcard/flow.xml")
        tree=ui.ElementTree.fromstring(ui.adb("shell","cat","/sdcard/flow.xml"))
        fields=[n for n in tree.iter("node") if n.get("package")==ui.PACKAGE and
                n.get("class")=="android.widget.EditText" and ui.bounds(n)[3]-ui.bounds(n)[1]>20]
        assert fields, "Missing reason input"
        target=max(fields,key=lambda n:ui.bounds(n)[1])
        if value in target.get("text",""):
            passed_check("SERVICE REASON ENTERED")
            return
        assert not target.get("text") or "سبب التغيير" in target.get("text"),target.attrib
        ui.tap(target)
        time.sleep(0.7)
        ui.adb("shell","input","text",value)
        time.sleep(0.8)
        if "mInputShown=true" in ui.adb("shell","dumpsys","input_method"):
            ui.adb("shell","input","keyevent",4)
        time.sleep(0.5)
    raise AssertionError("Reason not entered")


def verify_preview_state(failures):
    ui.find("حفظ المحتوى",scroll=1)
    ui.adb("shell","uiautomator","dump","/sdcard/flow.xml")
    root=ui.ElementTree.fromstring(ui.adb("shell","cat","/sdcard/flow.xml"))
    nodes=[n for n in root.iter("node") if n.get("package")==ui.PACKAGE]
    status=any(n.get("text")=="مسودة" for n in nodes)
    reason=any("Directory16" in n.get("text","") and n.get("class")=="android.widget.EditText" for n in nodes)
    print("SERVICE AFTER PREVIEW draft=",status,"reason=",reason,flush=True)
    if status and reason:
        passed_check("SERVICE PREVIEW RETAINED DRAFT AND REASON")
        return
    failures.append("SERVICE PREVIEW LOST STATE")
    print("FAIL",failures[-1],flush=True)
    shot("03b-lost-state")
    if not status:
        ui.click("منشور",1)
        ui.click("مسودة")
    if not reason:
        fill_reason("Directory16")


def run():
    adb, click = ui.adb, ui.click
    info=adb("shell","dumpsys","package",ui.PACKAGE)
    assert ui.PACKAGE in info and "android.permission.INTERNET" not in info
    passed_check("Isolated editor package installed without Internet permission")
    adb("shell","settings","put","secure","show_ime_with_hard_keyboard","0")
    adb("shell","wm","size","1080x3200")
    adb("shell","wm","density",280)
    adb("logcat","-c")
    adb("shell","am","start","-n",ui.PACKAGE+"/.Standard")
    ui.login("مكتب الإنشاء",True,"المعتمد التجريبي")
    click("تحرير الصفحة الرئيسية",1)
    see("النسخة المحفوظة")
    click("إضافة عنصر",1)
    see("عنصر 1")
    click("إزالة العنصر",1)
    click("خفض القسم",-1)
    see("توجد تغييرات غير منشورة",-1)
    click("تحميل النسخة المنشورة",-1)
    see("إلغاء التغييرات غير المحفوظة؟",0)
    click("إلغاء")
    see("توجد تغييرات غير منشورة",-1)
    shot("01-dirty")
    click("الافتتاحية",-1)
    click("الخدمات")
    see("تُعرض أول ثلاث بطاقات منشورة تلقائيًا.")
    click("إضافة بطاقة",1)
    click("خدمة الاختبار · منشور")
    see("إزالة الاختيار")
    click("إزالة الاختيار",1)
    see("تُعرض أول ثلاث بطاقات منشورة تلقائيًا.")
    click("إضافة بطاقة",1)
    click("خدمة الاختبار · منشور")
    click("معاينة الأقسام قبل النشر",1)
    see("معاينة تقريبية للمحتوى قبل النشر")
    click("هاتف",1)
    click("العرض المتاح")
    see("خدمة الاختبار · بطاقة تجريبية")
    shot("02-home-preview")
    click("إغلاق المعاينة",-1)
    ui.fill(1,"Home16")
    click("حفظ ونشر جميع الأقسام",1)
    event("HOME PUT OK")
    see("تم الحفظ",-1)
    click("رجوع")
    failures=[]
    try:
        service(failures)
    except Exception as exc:
        failures.append("SERVICE "+repr(exc))
        print("FAIL",failures[-1],flush=True)
        shot("03c-service-failed")
    click("رجوع")
    news()
    click("تسجيل الخروج")
    ui.find("المكتب",scroll=1)
    event("LOGOUT first.manager")
    trace=adb("logcat","-d","-s","AbyanFlow:I")
    for marker in ["HOME PUT OK","SERVICE PUT OK","DRAFT COVER OK","WITHDRAW OK"]:
        if trace.count(marker)!=1:
            failures.append(marker+" count="+str(trace.count(marker)))
    if failures:
        raise AssertionError(" | ".join(failures))
    passed_check("Each mutation observed once")
    print("PASS editor checks:",len(passed),flush=True)


def service(failures):
    click=ui.click
    click("دليل الخدمات والجهات",1)
    click("اختر عنصرًا",1)
    click("خدمة الاختبار · منشور")
    see("كل عنصر في سطر مستقل")
    click("مكتب الإنشاء",1)
    click("مكتب الاستلام")
    see("مكتب الاستلام")
    click("منشور",1)
    click("مسودة")
    see("مسودة")
    fill_reason("Directory16")
    click("معاينة قبل الحفظ",1)
    see("معاينة محلية — لم تُحفظ بعد")
    see("اسم الخدمة · خدمة الاختبار")
    shot("03-service")
    click("إغلاق المعاينة",-1)
    verify_preview_state(failures)
    see("مسودة",1)
    shot("03b-ready")
    click("حفظ المحتوى",1)
    event("SERVICE PUT OK")
    see("تم الحفظ",-1)


def news():
    click=ui.click
    click("الأخبار والإعلانات",1)
    click("مادة جديدة",1)
    click("خبر تجريبي · منشور")
    click("خبر",1)
    click("إعلان")
    see("إعلان")
    # Empty field labels can be exposed as hint text rather than text depending on API level.
    # The announcement payload is verified in the fixture instead.
    click("تعيين كغلاف",1)
    click("معاينة قبل الحفظ",1)
    see("العنوان · خبر تجريبي")
    shot("04-news")
    click("إغلاق المعاينة",-1)
    click("حفظ مسودة",1)
    event("DRAFT COVER OK")
    see("تم الحفظ",-1)
    click("مادة جديدة",1)
    click("خبر تجريبي · منشور")
    click("سحب من النشر",1)
    see("سحب المادة المنشورة؟",0)
    click("إلغاء")
    click("سحب من النشر",1)
    click("سحب")
    event("WITHDRAW OK")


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
        raise SystemExit("use --prepare for a disposable source copy or no arguments on an installed emulator fixture")
