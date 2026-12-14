"""Run only inside a clean disposable Android checkout and emulator."""
import re
import sys
import time
import subprocess
from pathlib import Path
from xml.etree import ElementTree

sys.path.insert(0,str(Path("android-compose/checks").resolve()))
import extended as ui

ui.PACKAGE = "org.abyan.correspondence.compose.desktest"
ui.KOTLIN = r"""
    DeskFixture.request(path, token, method, body)
}

private object DeskFixture {
    private const val base = "/api/citizen/requests"
    private val offices = linkedMapOf("governor_office" to "مكتب تجريبي", "district" to "مديرية تجريبية")
    private val people = linkedMapOf("person1" to "المسؤول الأول", "person2" to "المسؤول الثاني")
    private var active = false
    private var attempts = 0
    private var opens = 0
    private fun item(id:String, title:String) = JSONObject().put("reference",id).put("kind","complaint")
        .put("status","received").put("stage","received").put("revision",1)
        .put("subject",title).put("details","Test"+id).put("createdAt","2026-01-05T10:00:00Z")
    private val first = item("100001","تظلم تجريبي").put("location",JSONObject().put("latitude",0.1).put("longitude",0.2))
    private val proposal = item("100002","مقترح تجريبي").put("kind","suggestion").put("proposalState","evaluation")
    private val hidden = item("100003","شكوى تجريبية").put("sensitive",true).put("complainedOfficeId","district")
        .put("files",JSONArray().put(JSONObject().put("id","testpdf").put("name","Fixture.pdf")
             .put("source","citizen").put("mimeType","application/pdf")))
    private fun trace(message:String) { android.util.Log.i("AbyanDesk",message) }
    private fun copy(item:JSONObject) = JSONObject(item.toString())
    private fun users() = JSONArray(people.map { (uid,name) ->
        JSONObject().put("uid",uid).put("displayName",name).put("officeId","district")
    })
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
            base -> return result.put("items",JSONArray().put(copy(first)).put(copy(proposal)).put(copy(hidden)))
            "$base/100001" -> return result.put("request",copy(first))
            "$base/100002" -> return result.put("request",copy(proposal))
            "$base/100003" -> {
                trace("OPEN "+(++opens))
                val log=JSONObject().put("action","open").put("actorUid","Viewer").put("officeId","district").put("at","FixtureTime")
                return result.put("request",copy(hidden)).put("accessLog",JSONArray().put(log))
            }
            "$base/100003/reveal" -> {
                check(method=="POST" && payload.getString("reason")=="Review16")
                trace("REVEAL")
                return result.put("request",copy(hidden).put("details","Shown16")).put("revealedPhone","000000000")
            }
            "$base/task-owners", "$base/100001/assignees" -> return result.put("users",users())
            "$base/100001/actions", "$base/100002/actions" -> {
                val row=if(route.contains("100001"))first else proposal
                val rev=row.getInt("revision")
                check(method=="POST" && payload.getInt("revision")==rev)
                val text=payload.getString("text")
                when(payload.getString("action")) {
                    "refer" -> {
                        check(row===first && text=="Send16" && payload.getString("officeId")=="district")
                        row.put("assignedOfficeId","district")
                        trace("REFER")
                    }
                    "assign" -> {
                        check(row===first && text=="Assign16" && payload.getString("assigneeUid")=="person1" &&
                            payload.getString("backupUid")=="")
                        row.put("assigneeName","المسؤول الأول")
                        trace("ASSIGN")
                    }
                    "proposal" -> {
                        check(row===proposal && text=="Pilot16" && payload.getString("officeId")=="governor_office" &&
                            payload.getString("proposalState")=="pilot" && payload.getString("ownerUid")=="person1")
                        val date=payload.getString("dueAt")
                        check(java.time.Instant.parse(date).atZone(java.time.ZoneId.systemDefault()).year==2035)
                        row.put("proposalState","pilot").put("proposalUpdate",text).put("proposalTask",
                            JSONObject().put("id","task").put("officeId","governor_office").put("officeName","مكتب تجريبي")
                                .put("ownerUid","person1").put("ownerName","المسؤول الأول").put("status","open")
                                .put("dueAt",date))
                        trace("PILOT")
                    }
                    "task_update" -> {
                        val task=proposal.getJSONObject("proposalTask")
                        val status=payload.getString("taskStatus")
                        check(row===proposal && ((status=="working" && text=="Working16" && task.getString("status")=="open")
                            || (status=="done" && text=="Done16" && task.getString("status")=="working")))
                        task.put("status",status).put("note",text)
                        trace("TASK "+status)
                    }
                    else -> error("unexpected action")
                }
                row.put("revision",rev+1).put("details","Revision"+(rev+1))
                return result.put("ok",true)
            }
            "$base/oversight" -> {
                val args=Uri.parse(path)
                if(args.getQueryParameter("from")!=null) {
                    check(args.getQueryParameter("from")=="2026-01-01" && args.getQueryParameter("to")=="2026-01-31")
                    check(args.getQueryParameter("officeId")==null && args.getQueryParameter("districtId")==null)
                    trace("DATES")
                    return result.put("scope","DatesReady")
                }
                // A section can be mounted twice before the emulator is idle.
                // Keep the unfiltered endpoint unavailable until a date is supplied.
                attempts++
                trace("RETRY "+attempts)
                throw StaffError(503,"RetryAttempt"+attempts)
            }
            "/api/admin/citizen-reviewers" -> {
                if(method=="PUT"){
                    check(payload.getString("reason")=="Reviewers16" && payload.getJSONArray("uids").length()==1 &&
                          payload.getJSONArray("uids").getString(0)=="person1")
                    trace("REVIEWERS")
                    return payload
                }
                return result.put("users",JSONArray().put(users().getJSONObject(0))).put("uids",JSONArray())
            }
            "$base/settings/policy" -> {
                if(method=="PUT"){
                    check(payload.getString("reason")=="Policy16" && payload.getString("basis")=="approved")
                    check(payload.getString("approvalReference")=="Decision16" &&
                          payload.getJSONObject("processingByKind").getInt("complaint")==7)
                    trace("POLICY")
                    return payload
                }
                return result.put("basis","trial").put("processingDays",3).put("warningHours",24).put("confirmationDays",7)
            }
            else -> throw StaffError(404,"Unknown test route")
        }
    }
}
"""

# Replace only the byte transport. Android PDF rendering, touch handling,
# coordinates, editing and confirmation are the application's own controls.
TRANSPORT = r"""
    withContext(Dispatchers.IO) {
        check(path.endsWith("/100003/files/testpdf") && token=="citizen-fixture")
        val doc=android.graphics.pdf.PdfDocument()
        try {
            for(n in 1..2) {
                val page=doc.startPage(android.graphics.pdf.PdfDocument.PageInfo.Builder(480,180,n).create())
                val paint=android.graphics.Paint()
                paint.textSize=20f
                page.canvas.drawText("TEST PAGE "+n,15f,25f,paint)
                regions?.filter { it.page==n }?.forEach { region ->
                    val b=region.bounds
                    page.canvas.drawRect(b.left*480,b.top*180,b.right*480,b.bottom*180,paint)
                }
                doc.finishPage(page)
            }
            if(regions!=null) {
                check(regions.size==1 && regions.first().json().getInt("page")==1)
                android.util.Log.i("AbyanDesk","PDF_SAVED")
            } else android.util.Log.i("AbyanDesk","PDF_OPEN")
            java.io.ByteArrayOutputStream().use { out -> doc.writeTo(out);out.toByteArray() }
        }finally{doc.close()}
    }

"""


def prepare():
    ui.prepare()
    file=Path("android-compose/app/src/main/java/org/abyan/correspondence/CitizenRedactionEditor.kt")
    code=file.read_text(encoding="utf-8-sig")
    start=code.index('    withContext(Dispatchers.IO) {',code.index('private suspend fun redactedFile'))
    end=code.index('private fun renderRedacted(',start)
    assert 'connection("$path/redacted")' in code[start:end]
    file.write_text(code[:start]+TRANSPORT+code[end:],encoding="utf-8")


def shot(name):
    folder=Path("desk-screens")
    folder.mkdir(exist_ok=True)
    (folder/(name+".png")).write_bytes(subprocess.check_output(["adb","exec-out","screencap","-p"],timeout=30))


def passed(ids,label,event=None):
    if event:
        assert event in ui.adb("logcat","-d","-s","AbyanDesk:I"),event
    print("PASS DESK "+ids+" | "+label,flush=True)


def choose(current,value):
    ui.click(current,1)
    ui.click(value)


def pick(predicate):
    for _ in range(7):
        try:
            ui.adb("shell","uiautomator","dump","/sdcard/desk.xml")
            root=ElementTree.fromstring(ui.adb("shell","cat","/sdcard/desk.xml"))
            for node in root.iter("node"):
                if node.get("package")==ui.PACKAGE and predicate(node) and ui.bounds(node)[3]-ui.bounds(node)[1]>12:
                    return node
        except (ElementTree.ParseError,subprocess.CalledProcessError):
            pass
        time.sleep(0.5)
    raise AssertionError("Missing gesture or checkbox node")


def governance():
    ui.click("سياسة طلبات المواطنين والرقابة",1)
    retry=lambda:pick(lambda n:n.get("text","").startswith("RetryAttempt")).get("text")
    before=retry()
    ui.click("إعادة التحميل",1)
    after=retry()
    assert int(after[12:])>int(before[12:]),(before,after)
    passed("75","explicit retry after isolated 503","RETRY "+after[12:])
    ui.find("مؤشرات طلبات المواطنين",scroll=-1)
    ui.fill(0,"2026-01-01")
    ui.fill(1,"2026-01-31")
    choose("جميع المكاتب","مكتب تجريبي")
    choose("مكتب تجريبي","جميع المكاتب")
    choose("جميع المديريات","مديرية تجريبية")
    choose("مديرية تجريبية","جميع المديريات")
    ui.click("تطبيق المرشحات",1)
    ui.find("DatesReady",scroll=1)
    passed("76,77,79,81","dates and restoring all offices and districts","DATES")
    shot("01-dates")
    ui.click("مؤشرات طلبات المواطنين",-1)
    ui.click("مراجعو الشكاوى الحساسة")
    ui.find("المسؤول الأول · مديرية تجريبية",scroll=1)
    ui.tap(pick(lambda n:n.get("checkable")=="true" and n.get("checked")=="false"))
    ui.fill(0,"Reviewers16")
    ui.click("حفظ المراجعين",1)
    ui.find("تم حفظ التعديلات.",scroll=-1)
    passed("84,85,86","reviewer checkbox, reason and verified save","REVIEWERS")
    shot("02-reviewers")
    ui.click("مراجعو الشكاوى الحساسة",-1)
    ui.click("سياسة المهل")
    ui.find("مهل خاصة بالأيام. اترك الحقل فارغًا لاستخدام المهلة الافتراضية.",scroll=1)
    ui.fill(3,"7")
    choose("تجريبية","معتمدة")
    choose("معتمدة","تجريبية")
    choose("تجريبية","معتمدة")
    ui.find("حفظ سياسة المهل",scroll=1)
    ui.fill(-2,"Decision16")
    ui.fill(-1,"Policy16")
    ui.click("حفظ سياسة المهل",1)
    ui.find("تم حفظ التعديلات.",scroll=-1)
    passed("87,88,89,90,91,92,93","complaint days, approved and trial choices, reference, reason and save","POLICY")
    ui.click("رجوع")


def actions():
    ui.click("طلبات المواطنين",1)
    ui.click("100001 · تظلم تجريبي",1)
    ui.click("فتح الموقع في الخرائط (خدمة خارجية)",1)
    ui.find("فتح الخرائط")
    ui.click("إلغاء")
    ui.find("Test100001",scroll=-1)
    passed("276,278","open map confirmation and cancel before leaving app")
    choose("الإجراء","تعيين المسؤول والبديل")
    choose("المسؤول","المسؤول الأول")
    choose("بدون بديل","المسؤول الثاني")
    choose("المسؤول الثاني","بدون بديل")
    ui.find("تأكيد الإجراء",scroll=1)
    ui.fill(0,"Assign16")
    ui.click("تأكيد الإجراء",1)
    ui.find("Revision2",scroll=-1)
    passed("302","remove backup and submit assignment","ASSIGN")
    choose("الإجراء","إحالة إلى مكتب")
    choose("الجهة المختصة","مديرية تجريبية")
    ui.find("تأكيد الإجراء",scroll=1)
    ui.fill(0,"Send16")
    ui.click("تأكيد الإجراء",1)
    ui.find("الجهة المختصة · مديرية تجريبية",scroll=-1)
    passed("303","choose referral destination and verify saved office","REFER")
    ui.click("العودة إلى الطلبات",-1)
    ui.click("100002 · مقترح تجريبي",1)
    choose("الإجراء","تحديث قرار المقترح")
    choose("القرار","معتمد للتجربة")
    choose("جهة التنفيذ","مكتب تجريبي")
    choose("المسؤول","المسؤول الأول")
    ui.find("تأكيد الإجراء",scroll=1)
    ui.fill(0,"2035-01-31T14:30")
    ui.fill(1,"Pilot16")
    ui.click("تأكيد الإجراء",1)
    ui.find("حالة المقترح · معتمد للتجربة",scroll=-1)
    passed("298,299","pilot office and parsed future local deadline","PILOT")
    for choice,body,status,ids in [("قيد التنفيذ","Working16","working","295,296"),("مكتملة","Done16","done","295,297")]:
        choose("الإجراء","تحديث مهمة التنفيذ")
        choose("حالة المهمة",choice)
        ui.find("تأكيد الإجراء",scroll=1)
        ui.fill(0,body)
        ui.click("تأكيد الإجراء",1)
        ui.find(body,scroll=-1)
        passed(ids,"task status "+status+" and saved evidence","TASK "+status)
    shot("03-task")
    ui.click("العودة إلى الطلبات",-1)


def sensitive():
    ui.click("🔒 مقيّد · 100003 · شكوى تجريبية",1)
    ui.find("Test100003",scroll=1)
    ui.click("تحديث الطلب",-1)
    ui.find("سجل الاطلاع · آخر 1 عملية",scroll=1)
    passed("280","reload sensitive complaint","OPEN 2")
    ui.click("سجل الاطلاع · آخر 1 عملية",1)
    ui.find("فتح الملف · Viewer · مديرية تجريبية · FixtureTime",scroll=1)
    ui.click("إخفاء سجل الاطلاع",-1)
    ui.find("سجل الاطلاع · آخر 1 عملية")
    passed("285","open and collapse audit log")
    ui.fill(0,"Review16")
    ui.click("عرض البيانات الأصلية وتسجيل الاطلاع",1)
    ui.find("رقم مقدم الطلب · 000000000",scroll=1)
    passed("282,283","supply reason and reveal synthetic contact","REVEAL")
    ui.click("إخفاء البيانات الأصلية",1)
    ui.find("Test100003",scroll=-1)
    passed("284","restore masked detail","OPEN 3")
    shot("04-masked")


def editor():
    ui.click("تحرير مناطق الحجب ومعاينة النسخة",1)
    ui.click("معاينة آخر نسخة محفوظة",1)
    def image():
        return pick(lambda n:n.get("content-desc")=="معاينة الحجب")
    image()
    passed("287,95","open editor and render two-page local PDF","PDF_OPEN")
    ui.click("التالية")
    ui.find("صفحة 2")
    image()
    ui.click("السابقة")
    ui.find("صفحة 1")
    passed("96,97","PDF next and previous pages")
    def point(dx,dy):
        x,y,r,b=ui.bounds(image())
        ui.adb("shell","input","tap",int(x+(r-x)*dx),int(y+(b-y)*dy))
    point(.15,.25)
    ui.click("إلغاء النقطة الأولى",1)
    point(.15,.25)
    ui.find("إلغاء النقطة الأولى")
    point(.55,.65)
    ui.find("إزالة المنطقة",scroll=1)
    passed("98,99","cancel first touch then add rectangle by two taps")
    ui.click("تعديل",1)
    ui.click("إلغاء التعديل",-1)
    ui.click("إزالة المنطقة",1)
    ui.find("إنشاء ومعاينة نسخة محجوبة · 0 منطقة",scroll=1)
    passed("102,103,104","edit, cancel and remove rectangle")
    ui.find("إضافة منطقة حجب",scroll=-1)
    for i,value in enumerate(["10","20","30","40"]):
        ui.fill(i,value)
    ui.click("إضافة منطقة حجب",1)
    ui.find("إنشاء ومعاينة نسخة محجوبة · 1 منطقة",scroll=1)
    ui.click("تعديل",1)
    ui.click("تحديث المنطقة",-1)
    passed("100,101","four numeric percentages, add and update rectangle")
    create="إنشاء ومعاينة نسخة محجوبة · 1 منطقة"
    ui.click(create,1)
    ui.click("إلغاء")
    ui.click(create,1)
    ui.click("تأكيد")
    ui.find("حُفظت النسخة المحجوبة. راجع الصفحات ثم نزّلها من الطلب.",scroll=-1)
    passed("105,106,107","cancel then confirm and render saved mask on synthetic PDF","PDF_SAVED")
    ui.click("إغلاق",-1)
    ui.find("تحرير مناطق الحجب ومعاينة النسخة",scroll=1)
    passed("94","close editor and resume complaint")


def run():
    info=ui.adb("shell","dumpsys","package",ui.PACKAGE)
    assert ui.PACKAGE in info and "android.permission.INTERNET" not in info
    ui.adb("shell","settings","put","secure","show_ime_with_hard_keyboard","0")
    ui.adb("shell","wm","size","1080x2400")
    ui.adb("shell","wm","density",300)
    ui.adb("logcat","-c")
    ui.adb("shell","am","start","-n",ui.PACKAGE+"/.Standard")
    ui.login("مكتب تجريبي",True,"مدير الفحص")
    failures=[]
    for group in (governance,actions):
        try:
            group()
        except Exception as exc:
            failures.append(group.__name__)
            print("FAILED DESK",group.__name__,repr(exc),flush=True)
            shot("failed-"+group.__name__)
            # Start a new in-memory test session for the independent checks.
            ui.adb("shell","am","force-stop",ui.PACKAGE)
            ui.adb("shell","am","start","-n",ui.PACKAGE+"/.Standard")
            ui.login("مكتب تجريبي",True,"مدير الفحص")
            if group==actions:
                ui.click("طلبات المواطنين",1)
    sensitive()
    editor()
    ui.click("تسجيل الخروج")
    ui.find("المكتب",scroll=1)
    assert not failures,failures


if __name__=="__main__":
    if sys.argv[1:]==["--prepare"]:
        prepare()
    elif not sys.argv[1:]:
        try:
            run()
        except Exception:
            shot("failure")
            print(ui.adb("logcat","-d","-s","AbyanDesk:I"),flush=True)
            raise
    else:
        raise SystemExit("use --prepare for an isolated source copy or no arguments on a disposable emulator")
