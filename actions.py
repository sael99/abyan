"""Offline API 30 letter controls. Run --prepare once in a disposable checkout.
Requires android-compose/checks/extended.py. No API target or app credentials.
Parse downloaded job log with: python3 actions.py --parse job.log 12345678901
"""
import json
from pathlib import Path
import re
import subprocess
import sys
import time
from xml.etree import ElementTree

OUT = Path("actions-screens")
STEPS = {
    "RETURN": ([338,348,354,355], "إلغاء الإرجاع ثم إدخال سبب وإرجاع المسودة"),
    "EDIT": ([329,347,348,349,350,351,352,354], "تعديل الموضوع والنص والأولوية والسرية والمهلة والمكتب"),
    "DELETE": ([331,354], "حذف مرفق المسودة بعد تأكيد اسمه"),
    "ASSIGN": ([332,334,354], "اختيار موظف وتأكيد تكليف المتابعة"),
    "UNASSIGN": ([332,333,334,354], "اختيار بدون تكليف وتأكيد الإلغاء"),
    "VERIFY": ([356], "التحقق الإلكتروني من مرجع مراسلة مرسلة"),
    "REQUEST": ([343,348,354], "رفض 3001 حرف وقبول طلب استكمال من 3000 حرف"),
    "RELATED": ([339], "فتح الطلب المرتبط من سجل المعاملة"),
    "RESPONSE": ([343,348,353,354], "رفض 3001 وقبول 3000 والتحقق بعد انقطاع الرد ثم تأكيد المحاولة"),
    "ACK": ([343,354], "تأكيد استلام الرد"),
    "DRAFT": ([342,344,347,348,354], "تحرير مسودة الرد النهائي وتحديد مرفق مشترك"),
    "SHARING": ([341,344,354], "إلغاء تحديد مرفق الرد وحفظ التعديل"),
}
def export(rows, folder, job=None):
    folder.mkdir(exist_ok=True,parents=True)
    evidence=[{"test":STEPS[k][1],"ids":STEPS[k][0],"widths":[576],"report":"report.json","passed":True} for k in rows]
    report={"job":job,"viewport":[1080,2520],"density":300,"steps":rows,"complete":len(rows)==len(STEPS)}
    for filename,data in [("report.json",report),("proof.json",evidence)]:
        (folder/filename).write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding="utf-8")


def parse(log,job):
    assert re.fullmatch(r"\d{10,16}",job)
    rows={}
    for line in Path(log).read_text(encoding="utf-8-sig").splitlines():
        m=re.search(r'PASS ACTIONS16 ([A-Z]+) IDS=([0-9,]+) EVIDENCE=([a-zA-Z0-9_-]+\.png)\s*$',line)
        if not m: continue
        key,ids,png=m.groups()
        assert key in STEPS and [int(x) for x in ids.split(",")]==STEPS[key][0]
        rows[key]={"marker":line,"screenshot":png}
    if not rows: raise SystemExit("No validated markers")
    export(rows,Path(__file__).resolve().parent,int(job))
    print("Validated",len(rows),"steps from job",job)


if __name__=="__main__" and sys.argv[1:2]==["--parse"]:
    parse(*sys.argv[2:])
    raise SystemExit(0)

sys.path.insert(0,str(Path("android-compose/checks").resolve()))
import extended as ui
ui.PACKAGE="org.abyan.correspondence.compose.actiontest"

STATE=r'''
    private var returned=false
    private var edited=false
    private var removed=false
    private var assigned=false
    private var asked=false
    private var attempts=0
    private var rechecked=false
    private var acknowledged=false
    private var selected=true
    private fun file()=JSONObject().put("id","f1").put("fileName","QA16.pdf")
        .put("fileType","application/pdf").put("fileSize",1024)
    private fun letter(id:String):JSONObject {
        val title=when(id) {
            "draft" -> if(edited)"Revised16" else "Before"
            "verify" -> "Verify16"
            "request" -> "Request16"
            "response" -> "Respond16"
            "final" -> "Final16"
            else -> error("unknown letter")
        }
        val state=when(id) {
            "draft" -> if(returned)"draft" else "pending"
            "final" -> "draft"
            else -> "sent"
        }
        return JSONObject().put("id",id).put("title",title).put("body",if(edited && id=="draft")"NewBody16" else "Before")
            .put("status",state).put("referenceNumber","QA-"+id).put("authorUid","first.manager")
            .put("sourceOfficeId","first").put("originalDestinationOfficeId",if(edited && id=="draft")"third" else "second")
            .put("receivedOffices",JSONArray()).put("archivedOffices",JSONArray()).put("priority","normal")
            .put("confidentiality","normal").put("createdAt","2026-01-01T10:00:00Z").apply{
                if(id=="draft" && returned)put("returnNote","FixIt16")
                if(id=="draft" && edited)put("priority","urgent").put("confidentiality","confidential").put("dueDate","2031-02-01")
                if(id=="final")put("caseStep","final_reply")
            }
    }
'''
ROUTES=r'''
        check(token=="first.manager")
        if(route=="/api/letters") return empty.put("total",3).put("letters",JSONArray().put(letter("draft"))
            .put(letter("verify")).put(letter("request")))
        val id=route.removePrefix("/api/letters/").substringBefore('/')
        val base="/api/letters/"+id
        if(route==base && method=="GET"){
            val obj=empty.put("letter",letter(id))
            val files=JSONArray()
            if((id=="draft" && !removed) || (id=="final" && selected))files.put(file())
            obj.put("attachments",files)
            if(id in setOf("request","response","final")){
                val view=JSONObject().put("referenceNumber","Flow16").put("template","plan_approval")
                    .put("status","awaiting_governor")
                obj.put("caseView",view)
                if(id=="request"){
                    view.put("canRequestClarification",!asked)
                    if(asked)view.put("letters",JSONArray().put(JSONObject().put("id","response")
                        .put("step","request").put("referenceNumber","QA-response")))
                }
                if(id=="response"){
                    val q=JSONObject().put("request","Details16").put("requestedAt","2026-01-01T12:00:00Z")
                    if(attempts==1){rechecked=true;trace("CHECK_ONLY")}
                    if(attempts==2)q.put("response","Received16")
                    view.put("clarification",q).put("canRespondToClarification",attempts<2)
                        .put("canAcknowledge",attempts==2 && !acknowledged)
                    if(acknowledged)view.put("draftOptions",JSONArray().put(JSONObject()
                        .put("step","final_reply").put("attachments",JSONArray().put(file()))))
                }
                if(id=="final")view.put("editableSelection",JSONArray().put(file()))
            }
            return obj
        }
        if(route=="$base/read")return empty
        if(route=="$base/followup"){
            val people=JSONArray()
            if(id=="draft")people.put(JSONObject().put("uid","p1").put("displayName","المتابع التجريبي"))
            return empty.put("people",people)
        }
        if(route=="$base/return"){
            check(id=="draft" && method=="POST" && payload.getString("note")=="FixIt16" && !returned)
            returned=true;trace("RETURN_OK");return empty
        }
        if(route==base && method=="PUT"){
            check(id=="draft" && returned && payload.getString("title")=="Revised16" && payload.getString("body")=="NewBody16")
            check(payload.getString("confidentiality")=="confidential" && payload.getString("priority")=="urgent")
            check(payload.getString("destinationOfficeId")=="third" && payload.getString("dueDate")=="2031-02-01")
            edited=true;trace("EDIT_OK");return empty
        }
        if(route=="$base/attachments/f1"){
            check(id=="draft" && method=="DELETE" && !removed)
            removed=true;trace("DELETE_OK");return empty
        }
        if(route=="$base/assignment"){
            check(id=="draft" && method=="PUT")
            val who=payload.getString("uid")
            if(who=="p1"){
                assigned=true;trace("ASSIGN_OK")
                return empty.put("assignment",JSONObject().put("uid","p1").put("displayName","المتابع التجريبي"))
            }
            check(who.isEmpty() && assigned);assigned=false;trace("UNASSIGN_OK");return empty
        }
        if(route=="$base/case-followup"){
            check(method=="POST")
            val text=payload.optString("message")
            when(payload.getString("action")){
                "request" -> {
                    check(id=="request" && !asked && text=="i".repeat(3000))
                    asked=true;trace("REQUEST_OK")
                }
                "respond" -> {
                    check(id=="response" && asked && text=="i".repeat(3000))
                    if(attempts==0){
                        attempts=1;trace("RESPONSE_UNKNOWN")
                        throw StaffError(503,"لم يتأكد الحفظ")
                    }
                    check(attempts==1 && rechecked)
                    attempts=2;trace("RESPONSE_OK")
                }
                "acknowledge" -> {
                    check(id=="response" && attempts==2 && !acknowledged)
                    acknowledged=true;trace("ACK_OK")
                }
                else -> error("unknown case action")
            }
            return empty
        }
        if(route=="$base/case-draft"){
            check(id=="response" && acknowledged && method=="POST")
            check(payload.getString("title")=="Final16" && payload.getString("body")=="Before")
            check(payload.getJSONArray("attachmentIds").getString(0)=="f1")
            trace("DRAFT_OK");return empty.put("letter",letter("final"))
        }
        if(route=="$base/case-attachments"){
            check(id=="final" && method=="PUT" && payload.getJSONArray("attachmentIds").length()==0)
            selected=false;trace("SHARING_OK");return empty
        }
        throw StaffError(404,"Unknown test route")
    }
}
'''


def prepare():
    marker='        if (route=="/api/letters" && method=="POST")'
    assert ui.KOTLIN.count(marker)==1
    base=ui.KOTLIN.split(marker)[0]
    key='    private var active = ""'
    auth='        check(token.isNotBlank() && token == active)'
    assert base.count(key)==base.count(auth)==1
    base=base.replace(key,key+STATE).replace(auth,'''
        if(route=="/api/verify/QA-verify" && active=="first.manager"){
            trace("VERIFY_OK");return empty.put("isValid",true)
        }
'''+auth)
    ui.KOTLIN=base+ROUTES
    ui.prepare()
    # Only seed the clipboard on the isolated, synthetic app. Input still uses
    # a real Android paste key, without changing production field validators.
    app=Path("android-compose/app/src/main")
    assert "android.permission.INTERNET" not in (app/"AndroidManifest.xml").read_text(encoding="utf-8")
    activity=app/"java/org/abyan/correspondence/StaffActivity.kt"
    src=activity.read_text(encoding="utf-8")
    key="super.onCreate(state)"
    assert src.count(key)==1
    activity.write_text(src.replace(key,key+'''
        (getSystemService(CLIPBOARD_SERVICE) as android.content.ClipboardManager)
            .setPrimaryClip(android.content.ClipData.newPlainText("fixture", "i".repeat(3001)))
'''),encoding="utf-8")


passed={}
def record(key):
    OUT.mkdir(exist_ok=True)
    name=key.lower()+".png"
    (OUT/name).write_bytes(subprocess.check_output(["adb","exec-out","screencap","-p"],timeout=30))
    ids=','.join(str(i) for i in STEPS[key][0])
    line="PASS ACTIONS16 "+key+" IDS="+ids+" EVIDENCE="+name
    passed[key]={"marker":line,"screenshot":name}
    export(passed,OUT)
    print(line,flush=True)


def trace():
    return ui.adb("logcat","-d","-s","AbyanFlow:I")


def done(key):
    assert "AbyanFlow: "+key+"_OK" in trace(),key
    record(key)


def enter(index,text,replace=False):
    ui.tap(ui.find(field=index))
    time.sleep(.4)
    if replace:
        ui.adb("shell","input","keyevent",123)
        ui.adb("shell","input","keyevent",*([67]*10))
    ui.adb("shell","input","text",text)
    time.sleep(.4)
    if "mInputShown=true" in ui.adb("shell","dumpsys","input_method"):
        ui.adb("shell","input","keyevent",4)


def limit(action):
    ui.find("أدخل نص الاستكمال من 1 إلى 3000 حرف.",scroll=1)
    ui.tap(ui.find(field=0))
    time.sleep(.5)
    ui.adb("shell","input","keyevent",279)
    time.sleep(1)
    node=ui.find(field=0)
    if not node.get("text"):
        # Android images without KEYCODE_PASTE support.
        for n in [250]*12+[1]:
            ui.adb("shell","input","text","i"*n)
    ui.find("3001 / 3000",scroll=1)
    ui.find("أدخل نص الاستكمال من 1 إلى 3000 حرف.",scroll=1)
    ui.find("تأكيد",scroll=1)
    root=ElementTree.fromstring(ui.adb("shell","cat","/sdcard/flow.xml"))
    disabled=any(n.get("enabled")=="false" and any(v.get("text")=="تأكيد" for v in n.iter("node"))
                 for n in root.iter("node") if n.get("package")==ui.PACKAGE)
    assert disabled,"The 3001-character value must block confirmation"
    assert action not in trace()
    ui.adb("shell","input","keyevent",67)
    ui.find("3000 / 3000",scroll=1)


def checkbox():
    label=ui.find("QA16.pdf",scroll=1)
    root=ElementTree.fromstring(ui.adb("shell","cat","/sdcard/flow.xml"))
    boxes=[n for n in root.iter("node") if n.get("package")==ui.PACKAGE and n.get("checkable")=="true"]
    assert len(boxes)==1,len(boxes)
    ui.tap(boxes[0])


def run():
    adb,click,find=ui.adb,ui.click,ui.find
    info=adb("shell","dumpsys","package",ui.PACKAGE)
    assert ui.PACKAGE in info and "android.permission.INTERNET" not in info
    adb("shell","settings","put","secure","show_ime_with_hard_keyboard","0")
    adb("shell","wm","size","1080x2520")
    adb("shell","wm","density",300)
    adb("logcat","-c")
    adb("shell","am","start","-n",ui.PACKAGE+"/.Standard")
    ui.login("مكتب الإنشاء",True,"المعتمد التجريبي")
    click("الصادر")
    click("Before",1)
    click("إرجاع المسودة بملاحظة",1)
    find("أدخل سبب إعادة المسودة.")
    click("إلغاء")
    assert "RETURN_OK" not in trace()
    click("إرجاع المسودة بملاحظة",1)
    enter(0,"FixIt16")
    click("تأكيد",1)
    find("ملاحظة الإعادة · FixIt16",scroll=1)
    done("RETURN")
    click("تعديل المسودة",1)
    find(field=2)
    enter(0,"Revised16",True)
    enter(1,"NewBody16",True)
    click("عادية",1)
    click("عاجلة")
    click("عادي",1)
    click("سري")
    enter(2,"2031-02-01")
    click("مكتب الاستلام",1)
    click("مكتب الإحالة")
    click("تأكيد",1)
    find("استحقاق الرد · 2031-02-01",scroll=1)
    done("EDIT")
    click("حذف المرفق · QA16.pdf",1)
    find("حذف المرفق «QA16.pdf» من المسودة؟")
    click("تأكيد",1)
    find("المرفقات · 0 من 3 · PDF أو PNG أو JPEG حتى 5 ميغابايت",scroll=1)
    done("DELETE")
    click("بدون تكليف",1)
    click("المتابع التجريبي")
    click("حفظ التكليف",1)
    click("تأكيد")
    find("تم حفظ التكليف.",scroll=1)
    done("ASSIGN")
    click("المتابع التجريبي",-1)
    click("بدون تكليف")
    click("حفظ التكليف",1)
    click("تأكيد")
    find("أُلغي التكليف.",scroll=1)
    done("UNASSIGN")
    click("رجوع")
    click("Verify16",1)
    click("التحقق الإلكتروني",1)
    find("تم التحقق من الوثيقة",scroll=1)
    done("VERIFY")
    click("رجوع")
    click("Request16",1)
    click("طلب استكمال بيانات",1)
    limit("REQUEST_OK")
    click("تأكيد",1)
    find("الطلب الأصلي · QA-response",scroll=1)
    done("REQUEST")
    click("الطلب الأصلي · QA-response",1)
    find("طلب الاستكمال · Details16",scroll=1)
    record("RELATED")
    click("استكمال البيانات",1)
    find("إرفاق ملف الاستكمال")
    limit("RESPONSE_UNKNOWN")
    click("تأكيد",1)
    click("التحقق من حالة الطلب",1)
    find("ما زال الطلب بانتظار الرد. راجع البيانات ثم اضغط تأكيد لإعادة المحاولة.",scroll=-1)
    assert "CHECK_ONLY" in trace() and "RESPONSE_OK" not in trace()
    click("تأكيد",1)
    find("الرد · Received16",scroll=1)
    done("RESPONSE")
    click("تأكيد استلام الرد",1)
    click("تأكيد")
    find("إعداد الرد النهائي",scroll=1)
    done("ACK")
    click("إعداد الرد النهائي",1)
    checkbox()
    find("اختر مرفقات الإفادات لمشاركتها مع صاحب الطلب · 1 من 3")
    enter(0,"Final16")
    enter(1,"Before")
    click("تأكيد",1)
    find("تعديل المرفقات المشاركة",scroll=1)
    done("DRAFT")
    click("تعديل المرفقات المشاركة",1)
    checkbox()
    find("اختر مرفقات الإفادات لمشاركتها مع صاحب الطلب · 0 من 3")
    click("تأكيد",1)
    find("المعاملة · Flow16",scroll=1)
    done("SHARING")
    print("ACTIONS16 COMPLETE",len(passed),flush=True)


if __name__=="__main__":
    if sys.argv[1:]==["--prepare"]:
        prepare()
    elif not sys.argv[1:]:
        try:
            run()
        except Exception:
            OUT.mkdir(exist_ok=True)
            (OUT/"failure.png").write_bytes(subprocess.check_output(["adb","exec-out","screencap","-p"],timeout=30))
            print(trace(),flush=True)
            raise
    else:
        raise SystemExit("Use --prepare in an isolated checkout, no arguments in emulator, or --parse job.log jobID")

