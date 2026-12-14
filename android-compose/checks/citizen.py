"""Citizen desk UI checks. Use --prepare only on a fresh isolated CI checkout.

Place alongside extended.py. Build and install the generated debug APK on a
fresh emulator before running without arguments. No production API is used.
"""
import subprocess
import sys
from pathlib import Path

import extended as ui

ui.PACKAGE = "org.abyan.correspondence.compose.citizentest"
ui.KOTLIN = r'''
    CitizenFixture.request(path, token, method, body)
}

private object CitizenFixture {
    private const val base = "/api/citizen/requests"
    private const val detail = "$base/100001"
    private val offices = linkedMapOf("governor_office" to "مكتب تجريبي", "district" to "مديرية تجريبية")
    private val people = linkedMapOf("person1" to "المسؤول الأول", "person2" to "المسؤول الثاني")
    private var active = false
    private var filteredReads = 0
    private val events = JSONArray()
    private fun file(name:String, source:String, visible:Boolean) = JSONObject().put("id",name)
        .put("name",name).put("source",source).put("public",visible).put("mimeType","application/pdf")
    private val row = JSONObject().put("reference","100001").put("kind","suggestion").put("subject","اقتراح تجريبي")
        .put("status","received").put("stage","received").put("category","water")
        .put("revision",1).put("details","نص اقتراح الفحص").put("proposalState","evaluation")
        .put("createdAt","2026-01-05T10:00:00Z").put("files",JSONArray()
            .put(file("citizen.pdf","citizen",false)).put(file("internal.pdf","staff",false))
            .put(file("published.pdf","staff",true)))
    private fun copy() = JSONObject(row.toString())
    private fun trace(message:String) { android.util.Log.i("AbyanCitizen",message) }
    @Synchronized fun request(path:String, token:String, method:String, body:JSONObject?):JSONObject {
        val route = path.substringBefore('?')
        val result = JSONObject()
        val payload = body ?: JSONObject()
        when(route) {
            "/api/offices" -> return result.put("offices",JSONArray(offices.map { (id,name) ->
                JSONObject().put("id",id).put("nameAr",name).put("isActive",true)
                    .put("category",if(id=="district")"directorate" else "office")
            }))
            "/api/public-settings" -> return result
            "/api/auth/login" -> {
                check(!active && method=="POST" && payload.getString("officeId")=="governor_office")
                check(payload.getString("role")=="manager" && payload.getString("password").isNotEmpty())
                active=true
                trace("LOGIN")
                return result.put("token","citizen-fixture")
            }
        }
        check(active && token=="citizen-fixture")
        when(route) {
            "/api/auth/me" -> return result.put("user",JSONObject().put("uid","manager1")
                .put("officeId","governor_office").put("displayName","مدير الفحص")
                .put("role","manager").put("canManageAccounts",true))
            "/api/auth/logout" -> { check(method=="POST"); active=false; trace("LOGOUT"); return result }
            base -> {
                check(method=="GET")
                val args=Uri.parse(path)
                val kind=args.getQueryParameter("kind")
                val status=args.getQueryParameter("status")
                val after=args.getQueryParameter("after")
                check(kind==null || kind=="suggestion")
                check(status==null || status=="received")
                if(after!=null) {
                    check(kind=="suggestion" && status=="received" && after=="cursor02")
                    trace("NEXT_WITH_FILTERS")
                    return result.put("items",JSONArray().put(copy().put("reference","100002").put("subject","الاقتراح الثاني")))
                }
                if(kind!=null && status!=null)trace("FILTERED")
                return result.put("items",JSONArray().put(copy())).put("next","cursor02")
            }
            detail -> {
                check(method=="GET")
                trace("DETAIL " + row.getInt("revision"))
                return result.put("request",copy()).put("events",JSONArray(events.toString()))
            }
            "$detail/assignees" -> {
                check(method=="GET")
                trace("PEOPLE")
                return result.put("users",JSONArray(people.map { (uid,name) ->
                    JSONObject().put("uid",uid).put("displayName",name)
                }))
            }
            "$detail/actions" -> {
                val revision=row.getInt("revision")
                check(method=="POST" && payload.getInt("revision")==revision)
                val text=payload.getString("text")
                when(payload.getString("action")) {
                    "assign" -> {
                        check(revision==1 && text=="Assign16")
                        check(payload.getString("assigneeUid")=="person1" && payload.getString("backupUid")=="person2")
                        row.put("assigneeUid","person1").put("assigneeName",people.getValue("person1"))
                            .put("backupUid","person2").put("backupName",people.getValue("person2"))
                        trace("ASSIGNED")
                    }
                    "proposal" -> {
                        check(revision==2 && text=="Study16" && payload.getString("proposalState")=="study")
                        row.put("proposalState","study").put("proposalUpdate",text)
                        trace("STUDY")
                    }
                    else -> error("Unknown action")
                }
                events.put(JSONObject(payload.toString()).put("actorName","مدير الفحص")
                    .put("officeId","governor_office").put("at","2026-01-05T10:00:00Z"))
                row.put("revision",revision+1)
                return result.put("ok",true)
            }
            "$base/oversight" -> {
                check(method=="GET")
                val args=Uri.parse(path)
                val filtered=args.getQueryParameter("officeId")!=null
                if(filtered) {
                    check(args.getQueryParameter("officeId")=="governor_office")
                    check(args.getQueryParameter("districtId")=="district")
                    filteredReads++
                    trace("OVERSIGHT_FILTERED")
                } else {
                    check(args.getQueryParameter("districtId")==null)
                    trace("OVERSIGHT_ALL")
                }
                return result.put("scope",if(filtered)"تصفية رقم "+filteredReads else "بيانات الفحص")
                    .put("total",if(filtered)2 else 6).put("overdue",1)
                    .put("proposals",JSONArray().put(JSONObject().put("state","study").put("count",1)))
            }
            "/api/admin/citizen-reviewers/messages" -> {
                check(method=="GET")
                trace("SMS_SIMULATED")
                return result.put("counts",JSONObject().put("simulated",1)).put("deliveries",
                    JSONArray().put(JSONObject().put("maskedRecipient","***123").put("at","2026-01-05")
                        .put("message","تجربة محلية دون إرسال")))
            }
            "$base/settings/policy" -> {
                check(method=="GET")
                trace("POLICY")
                return result.put("basis","trial").put("processingDays",3).put("warningHours",24).put("confirmationDays",7)
            }
            else -> throw StaffError(404,"Unknown fixture route")
        }
    }
}
'''


def shot(name):
    folder = Path("citizen-screens")
    folder.mkdir(exist_ok=True)
    (folder / (name + ".png")).write_bytes(subprocess.check_output(
        ["adb", "exec-out", "screencap", "-p"], timeout=30))


def trace():
    return ui.adb("logcat", "-d", "-s", "AbyanCitizen:I")


def verify(*labels, direction=1):
    for label in labels:
        ui.find(label, scroll=direction)


def choose(current, value):
    ui.click(current, 1)
    ui.click(value)


def desk():
    ui.click("طلبات المواطنين", 1)
    choose("كل الأنواع", "مقترح")
    choose("كل الحالات", "تم الاستلام")
    ui.click("الصفحة التالية", 1)
    verify("100002 · الاقتراح الثاني")
    ui.click("الصفحة الأولى", -1)
    ui.click("100001 · اقتراح تجريبي", 1)
    verify("نص اقتراح الفحص", "الفئة · مياه", "حالة المقترح · قيد التقييم")
    print("PASS list filters, next cursor, first page and detail", flush=True)
    verify("المرفقات وأدلة المعالجة · 3", "citizen.pdf · مرفق المواطن", "تنزيل المرفق",
           "internal.pdf · مرفق داخلي", "published.pdf · دليل متاح للمواطن", "اختيار مرفق للطلب")
    shot("01-file-labels")
    print("PASS three document visibility labels and file controls, no transfer attempted", flush=True)
    choose("الإجراء", "تعيين المسؤول والبديل")
    choose("المسؤول", "المسؤول الأول")
    choose("بدون بديل", "المسؤول الثاني")
    verify("تأكيد الإجراء")
    ui.fill(0, "Assign16")
    ui.click("تأكيد الإجراء", 1)
    verify("المسؤول · المسؤول الأول · البديل · المسؤول الثاني", direction=-1)
    shot("02-assignment")
    print("PASS primary and backup, reason and refreshed assignment", flush=True)
    choose("الإجراء", "تحديث قرار المقترح")
    choose("القرار", "يحتاج دراسة")
    verify("تأكيد الإجراء")
    ui.fill(0, "Study16")
    ui.click("تأكيد الإجراء", 1)
    verify("حالة المقترح · يحتاج دراسة", direction=-1)
    verify("Study16")
    ui.click("سجل المعالجة الداخلي · 2", -1)
    verify("تعيين المسؤول والبديل", "Assign16", "تحديث قرار المقترح", "Study16")
    shot("03-history")
    print("PASS proposal revision, study decision and both event entries", flush=True)
    ui.click("العودة إلى الطلبات", -1)
    verify("100001 · اقتراح تجريبي")
    ui.click("رجوع")


def oversight():
    ui.click("سياسة طلبات المواطنين والرقابة", 1)
    verify("بيانات الفحص", "الإجمالي 6 · المتأخر 1")
    ui.click("جميع المكاتب", -1)
    ui.click("مكتب تجريبي")
    choose("جميع المديريات", "مديرية تجريبية")
    ui.click("تطبيق المرشحات", 1)
    verify("تصفية رقم 1", "الإجمالي 2 · المتأخر 1", "يحتاج دراسة · 1")
    ui.click("تطبيق المرشحات", -1)
    verify("تصفية رقم 2")
    shot("04-oversight")
    ui.click("مسح المرشحات", -1)
    verify("بيانات الفحص", "الإجمالي 6 · المتأخر 1")
    print("PASS oversight by office and directorate, repeat and reset", flush=True)
    ui.click("مؤشرات طلبات المواطنين", -1)
    ui.click("سجل محاكاة الرسائل")
    verify("نجحت المحاكاة · 1", "***123 · 2026-01-05", "تجربة محلية دون إرسال")
    shot("05-simulation")
    ui.click("سجل محاكاة الرسائل", -1)
    ui.click("سياسة المهل")
    verify("مهل خاصة بالأيام. اترك الحقل فارغًا لاستخدام المهلة الافتراضية.", "تجريبية", "حفظ سياسة المهل")
    shot("06-policy")
    print("PASS simulated message display and deadline policy controls", flush=True)


def run():
    info = ui.adb("shell", "dumpsys", "package", ui.PACKAGE)
    assert ui.PACKAGE in info and "android.permission.INTERNET" not in info
    ui.adb("shell", "settings", "put", "secure", "show_ime_with_hard_keyboard", "0")
    ui.adb("shell", "wm", "size", "1080x2400")
    ui.adb("shell", "wm", "density", 320)
    ui.adb("logcat", "-c")
    ui.adb("shell", "am", "start", "-n", ui.PACKAGE + "/.Standard")
    ui.login("مكتب تجريبي", True, "مدير الفحص")
    desk()
    oversight()
    ui.click("تسجيل الخروج")
    verify("المكتب")
    log = trace()
    for event in ("LOGIN", "FILTERED", "NEXT_WITH_FILTERS", "DETAIL 1", "PEOPLE", "ASSIGNED",
                  "DETAIL 2", "STUDY", "DETAIL 3", "SMS_SIMULATED", "POLICY", "LOGOUT"):
        assert event in log, event
    assert log.count("OVERSIGHT_FILTERED") >= 2 and log.count("OVERSIGHT_ALL") >= 2, log
    print("PASS citizen fixture event audit and logout", flush=True)


if __name__ == "__main__":
    if sys.argv[1:] == ["--prepare"]:
        ui.prepare()
    elif not sys.argv[1:]:
        try:
            run()
        except Exception:
            shot("failure")
            print(trace(), flush=True)
            raise
    else:
        raise SystemExit("use --prepare for a clean checkout or no arguments on a disposable emulator")
