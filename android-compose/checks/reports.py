"""Offline reporting regression. Run --prepare once in its own clean CI copy.
Uses the fixture helpers from extended.py. Do not combine source preparations.
"""
import json
from pathlib import Path
import subprocess
import sys
import time
import extended as ui

ui.PACKAGE = "org.abyan.correspondence.compose.reporttest"
folder = Path("reports-screens")
passed = []

CASES = r'''
        check(token == "first.manager")
        when (route) {
            "/api/analytics" -> {
                check(method=="GET")
                reports++
                trace("REPORT " + reports)
                if (reports==2) throw StaffError(503,"تعذر تحميل التقرير التجريبي")
                val stats = JSONObject().put("totalLetters",20).put("completedRate",50)
                    .put("inboxCount",8).put("outboxCount",12).put("urgentCount",3).put("archivedCount",4)
                val stages = JSONArray()
                listOf("draft","pending","approved","sent").forEachIndexed { index, key ->
                    stages.put(JSONObject().put("status",key).put("count",listOf(2,3,5,10)[index]))
                }
                stats.put("statusBreakdown",stages)
                stats.put("officeBreakdown",JSONArray().put(JSONObject().put("officeId","second").put("count",20)))
                return empty.put("analytics",stats)
            }
            "/api/audit-events" -> {
                check(method=="GET")
                audits++
                trace("AUDIT " + audits)
                val events=JSONArray()
                if (audits!=2) events.put(JSONObject().put("id","audit16").put("action","letter_approved")
                    .put("performedByRole","manager").put("performedByName","مدير الاختبار")
                    .put("letterReference","TEST-016").put("timestamp","2025-01-01T21:30:45Z")
                    .put("details","تفاصيل الاعتماد التجريبي"))
                return empty.put("events",events)
            }
            "/api/work-items" -> {
                check(method=="GET")
                val rows=JSONArray()
                for(i in 0..1) rows.put(JSONObject().put("letterId","task"+i).put("action","approve")
                    .put("title",if(i==0)"العمل المتأخر" else "العمل القادم").put("referenceNumber","WK-"+i)
                    .put("deadline",if(i==0)"2020-01-01T12:00:00Z" else "2099-01-01T12:00:00Z"))
                return empty.put("items",rows)
            }
            "/api/case-archive" -> {
                check(method=="GET")
                val query=android.net.Uri.parse(path).getQueryParameter("search").orEmpty()
                fun entry(paper:Boolean):JSONObject {
                    val id=if(paper)"paper" else "plan"
                    return JSONObject().put("id",id).put("title",if(paper)"الملف الورقي" else "ملف الخطة")
                        .put("referenceNumber","FX-"+id)
                        .put("template",if(paper)"paper_intake" else "plan_approval")
                        .put("officeId",if(paper)"second" else "first")
                        .put("confidentiality",if(paper)"normal" else "confidential")
                        .put("closedAt",if(paper)"2024-12-31T20:59:59Z" else "2024-12-31T21:00:00Z")
                        .put("retentionReviewAt",if(paper)"2099-01-01T00:00:00Z" else "2025-02-01T00:00:00Z")
                        .put("documents",JSONArray().put(JSONObject().put("id","doc"+id).put("title","وثيقة "+id)))
                }
                val rows=JSONArray()
                if(query.isBlank()) rows.put(entry(false)).put(entry(true))
                if(query=="needle"){
                    trace("OCR MATCH")
                    rows.put(entry(false).put("ocrMatch",JSONObject().put("documentId","docplan")
                        .put("fileName","example.pdf").put("snippet","needle result")))
                }
                return empty.put("cases",rows)
            }
            "/api/letters/docplan/archive-view" -> {
                check(method=="POST")
                trace("OCR VIEW DENIED")
                throw StaffError(403,"رفض عرض الوثيقة التجريبية")
            }
            else -> throw StaffError(404,"Unknown reporting test route")
        }
    }
}
'''


def prepare():
    marker = '        if (route=="/api/letters" && method=="POST")'
    assert ui.KOTLIN.count(marker) == 1
    base = ui.KOTLIN.split(marker)[0]
    key = 'private var active = ""'
    assert base.count(key) == 1
    ui.KOTLIN = base.replace(key, key+'\n    private var reports = 0\n    private var audits = 0') + CASES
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


def run():
    adb, click = ui.adb, ui.click
    info=adb("shell","dumpsys","package",ui.PACKAGE)
    assert ui.PACKAGE in info and "android.permission.INTERNET" not in info
    passed_check("Isolated report package installed without Internet permission")
    adb("shell","settings","put","secure","show_ime_with_hard_keyboard","0")
    adb("shell","wm","size","1080x2480")
    adb("shell","wm","density",300)
    adb("logcat","-c")
    adb("shell","am","start","-n",ui.PACKAGE+"/.Standard")
    ui.login("مكتب الإنشاء",True,"المعتمد التجريبي")
    click("المؤشرات والتقارير",1)
    see("نطاق المكتب · مكتب الإنشاء")
    see("50٪")
    see("مسودة قيد الإعداد · 2 (10٪)")
    see("قيد الاعتماد من المدير · 3 (15٪)")
    see("معتمدة جاهزة للإرسال · 5 (25٪)")
    see("مرسلة رسمياً ومستلمة · 10 (50٪)")
    see("مكتب الاستلام · 20 خطاب")
    shot("01-analytics")
    click("تحديث",-1)
    see("تعذر تحميل التقرير التجريبي",-1)
    see("تُعرض آخر بيانات متاحة. لم ينجح التحديث.")
    shot("02-unavailable")
    click("إعادة المحاولة",-1)
    ui.find("تحديث",scroll=-1)
    see("نطاق المكتب · مكتب الإنشاء")
    click("رجوع")
    click("سجل التدقيق",1)
    see("آخر الأحداث · 1 · بتوقيت عدن")
    see("اعتماد رسمي")
    see("المرجع · TEST-016")
    see("مدير الاختبار · مدير المكتب")
    see("تفاصيل الاعتماد التجريبي")
    shot("03-audit")
    click("تحديث السجل",-1)
    see("لا توجد أحداث مسجلة بعد")
    click("تحديث السجل",-1)
    see("المرجع · TEST-016")
    click("رجوع")
    click("مطلوب مني",1)
    see("2 إجراء · 1 متأخر")
    see("العمل المتأخر · WK-0")
    see("العمل القادم · WK-1")
    shot("04-tasks")
    click("رجوع")
    click("أرشيف المعاملات الإلكترونية",1)
    count="عدد الملفات المؤرشفة · "
    clear="مسح مرشحات الأرشيف"
    see(count+"2")
    shot("05-archive")
    for label, choice, expected in [
        ("جميع المكاتب المتاحة","مكتب الإنشاء","ملف الخطة"),
        ("جميع الأنواع","وارد ورقي","الملف الورقي"),
        ("جميع الدرجات","سري","ملف الخطة")
    ]:
        click(label,-1)
        click(choice)
        ui.find(count+"1",scroll=1)
        ui.find(expected,scroll=1)
        passed_check("Archive selection "+choice+" -> "+expected)
        click(clear,-1)
        ui.find(count+"2",scroll=1)
    click("ملفات تستحق مراجعة الاحتفاظ",-1)
    see(count+"1")
    see("ملف الخطة")
    shot("06-review")
    click(clear,-1)
    ui.find("بحث",scroll=-1)
    ui.fill(1,"2025-01-01")
    ui.find(count+"1",scroll=1)
    ui.find("ملف الخطة",scroll=1)
    passed_check("Aden local midnight includes 21:00 UTC, excludes 20:59:59 UTC")
    shot("07-date")
    click(clear,-1)
    ui.find(count+"2",scroll=1)
    ui.find("بحث",scroll=-1)
    ui.fill(0,"needle")
    see("example.pdf · needle result")
    shot("08-ocr")
    click("ملف الخطة",-1)
    see("رفض عرض الوثيقة التجريبية",-1)
    shot("09-denial")
    click("تسجيل الخروج")
    ui.find("المكتب",scroll=1)
    trace=adb("logcat","-d","-s","AbyanFlow:I")
    for event in ["LOGIN first.manager","REPORT 3","AUDIT 3","OCR MATCH","OCR VIEW DENIED","LOGOUT first.manager"]:
        assert event in trace, event
    passed_check("Authenticated fixture requests, refresh recovery, matched document audit and logout")
    print("PASS reporting checks:",len(passed),flush=True)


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

