"""Run from the root of a disposable test checkout. No production networking."""
import json, sys, time, subprocess, re
from pathlib import Path
sys.path.insert(0,str(Path("android-compose/checks").resolve()))
import extended as ui
ui.PACKAGE="org.abyan.correspondence.compose.articlestest"
folder=Path("articles-screens")
fixture=r'''
        check(token=="first.manager")
        fun picture(id:String,alt:String)=JSONObject().put("id",id).put("alt",alt)
            .put("base64","iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=")
        fun section(id:String)=JSONObject().put("id",id).put("visible",true)
            .put("text",JSONObject().put("title","Section")).put("items",JSONArray()).put("sourceIds",JSONArray())
        when(route){
            "/api/admin/content/homepage" -> {
                check(method=="GET")
                val hero=section("hero").put("image",picture("demo","Header").put("position","center"))
                return empty.put("header",section("header")).put("footer",section("footer"))
                    .put("sections",JSONArray().put(hero)).put("revision",1)
            }
            "/api/admin/content" -> {
                val demo=JSONObject().put("id","svc").put("title","Service16").put("officeId","first")
                    .put("status","published").put("revision",6).put("category","Category")
                    .put("audience","Citizens").put("description","ServiceBody").put("fees","Free")
                    .put("duration","Today").put("coverage","All").put("steps",JSONArray()).put("requirements",JSONArray())
                return empty.put("services",JSONArray().put(demo)).put("officeProfiles",JSONArray())
            }
            "/api/admin/content/services" -> {
                check(method=="PUT" && payload.getString("id")=="svc" && payload.getInt("revision")==6)
                check(payload.getString("officeId")=="" && payload.getString("status")=="published")
                check(payload.getString("reason")=="QA16")
                trace("SERVICE SAVED")
                return empty
            }
            "/api/admin/bulletins" -> {
                check(method=="GET")
                val draft=JSONObject().put("title","News16").put("kind","news").put("summary","Short16")
                    .put("body",JSONArray().put("Story16")).put("images",JSONArray().put(picture("one","CoverA")).put(picture("two","CoverB")))
                val bad=JSONObject(draft.toString()).put("title","Broken16")
                    .put("images",JSONArray().put(picture("bad","BadImage").put("base64","AQID")))
                return empty.put("entries",JSONArray()
                    .put(JSONObject().put("id","news16").put("revision",4).put("draft",draft).put("published",JSONObject().put("revision",4)))
                    .put(JSONObject().put("id","broken16").put("revision",1).put("draft",bad)))
            }
            "/api/admin/bulletins/news16" -> {
                check(method=="PUT" && payload.getInt("revision")==4)
                val action=payload.getString("action")
                if(action=="withdraw"){
                    check(!payload.has("draft"))
                    trace("WITHDRAWN")
                } else {
                    val draft=payload.getJSONObject("draft")
                    val images=draft.getJSONArray("images")
                    check(draft.getString("title")=="News16")
                    when(action){
                        "draft" -> {
                            check(draft.getString("kind")=="announcement")
                            check(draft.getString("issuer").contains("Office16"))
                            check(images.length()==1 && images.getJSONObject(0).getString("id")=="two")
                            check(images.getJSONObject(0).getString("alt").contains("NewAlt"))
                            trace("DRAFT VERIFIED")
                        }
                        "publish" -> {
                            check(draft.getString("kind")=="news")
                            check(images.length()==2 && images.getJSONObject(0).getString("id")=="two")
                            trace("PUBLISHED")
                        }
                        else -> error("unknown operation")
                    }
                }
                return empty
            }
            else -> throw StaffError(404,"Unknown test route")
        }
    }
}
'''
def prepare():
    marker='        if (route=="/api/letters" && method=="POST")'
    key='.put("canApprove",role=="manager")'
    assert ui.KOTLIN.count(marker)==1 and ui.KOTLIN.count(key)==1
    ui.KOTLIN=ui.KOTLIN.split(marker)[0].replace(key,key+'.put("canManageAccounts",true).put("canPublishBulletins",true)')+fixture
    ui.prepare()
    assert "android.permission.INTERNET" not in Path("android-compose/app/src/main/AndroidManifest.xml").read_text()
    print("OFFLINE ARTICLES PREPARED",ui.PACKAGE,flush=True)

adb=ui.adb
def shot(name):
    folder.mkdir(exist_ok=True)
    (folder/(name+".png")).write_bytes(subprocess.check_output(["adb","exec-out","screencap","-p"]))
def passed(name,*ids):
    print("PASS ARTICLES",name,",".join(map(str,ids)),flush=True)
def get_nodes():
    for _ in range(5):
        try:
            if "dumped" not in adb("shell","uiautomator","dump","/sdcard/flow.xml").lower():continue
            xml=adb("shell","cat","/sdcard/flow.xml")
            root=ui.ElementTree.fromstring(xml)
            return [n for n in root.iter("node") if n.get("package")==ui.PACKAGE and ui.bounds(n)[3]-ui.bounds(n)[1]>8]
        except Exception:
            time.sleep(.6)
    raise RuntimeError("UI dump failed")
def fields():
    return [n for n in get_nodes() if n.get("class")=="android.widget.EditText"]
def visible_edits():
    return [n.get("text","") for n in fields()]
def enter(target,value):
    ui.tap(target);time.sleep(.65)
    adb("shell","input","text",value);time.sleep(.8)
    if "mInputShown=true" in adb("shell","dumpsys","input_method"):adb("shell","input","keyevent",4)
    time.sleep(.5)
    assert any(value in text for text in visible_edits()), (value,visible_edits())
def click(text,direction=1):
    ui.click(text,direction)
def select(text):
    ui.click(text)
def event(text):
    for _ in range(20):
        if text in adb("logcat","-d","-s","AbyanFlow:I"):return
        time.sleep(.4)
    raise AssertionError(text)
def back():
    click("رجوع",-1)
def saved(event_label):
    event(event_label)
    ui.find("تم الحفظ",scroll=-1)
def articles():
    click("الأخبار والإعلانات")
    click("مادة جديدة")
    select("News16 · منشور")
    ui.find("تعيين كغلاف",scroll=1)
    passed("choose-existing",309)
    click("خبر",-1);select("إعلان")
    ui.find("إعلان")
    passed("switch-announcement",311,313)
    edits=fields()
    assert len(edits)==7,visible_edits()
    enter(edits[3],"Office16")
    passed("edit-issuer",314)
    click("نقل لأسفل",1)
    edits=visible_edits()
    assert edits.index("CoverB")<edits.index("CoverA"),edits
    passed("move-down",115)
    moves=[n for n in get_nodes() if n.get("text")=="نقل لأعلى"]
    assert len(moves)==2,len(moves)
    ui.tap(moves[-1])
    edits=visible_edits()
    assert edits.index("CoverA")<edits.index("CoverB"),edits
    passed("move-up",114)
    click("تعيين كغلاف")
    edits=visible_edits()
    assert edits.index("CoverB")<edits.index("CoverA"),edits
    passed("make-cover",116)
    remove=[n for n in get_nodes() if n.get("text")=="إزالة الصورة"]
    assert len(remove)==2
    ui.tap(remove[-1])
    edits=fields()
    assert "CoverA" not in [n.get("text") for n in edits]
    passed("remove-second",113)
    enter(next(n for n in edits if n.get("text")=="CoverB"),"NewAlt")
    passed("change-alt",108)
    click("معاينة قبل الحفظ")
    ui.find("العنوان · News16",scroll=1)
    passed("preview",317)
    shot("01-draft")
    click("إغلاق المعاينة",-1)
    click("حفظ مسودة")
    saved("DRAFT VERIFIED")
    passed("verified-draft",324)
    click("مادة جديدة");select("News16 · منشور")
    click("خبر");select("إعلان")
    click("إعلان");select("خبر")
    ui.find("خبر")
    passed("switch-news",312)
    click("تعيين كغلاف")
    click("نشر")
    saved("PUBLISHED")
    passed("publish-verified",325)
    click("مادة جديدة");select("News16 · منشور")
    click("سحب من النشر")
    ui.find("سحب المادة المنشورة؟")
    passed("withdraw-dialog",326)
    select("إلغاء")
    ui.find("سحب من النشر")
    passed("cancel-withdraw",328)
    click("سحب من النشر");select("سحب")
    saved("WITHDRAWN")
    passed("confirm-withdraw",327)
    click("مادة جديدة");select("Broken16 · مسودة")
    retry="تعذرت معاينة الصورة · إعادة المحاولة"
    click(retry)
    ui.find(retry,scroll=1)
    passed("retry-invalid-bitmap",118)
    click("Broken16 · مسودة",-1);select("مادة جديدة")
    ui.find("مادة جديدة")
    passed("choose-new",310)
    back()
def directory():
    click("دليل الخدمات والجهات")
    click("الخدمات");select("المكاتب")
    ui.find("المكاتب")
    passed("show-offices",306,308)
    click("المكاتب");select("الخدمات")
    ui.find("الخدمات")
    passed("show-services",307)
    click("اختر عنصرًا");select("Service16 · منشور")
    click("مكتب الإنشاء");select("قيد اعتماد الجهة")
    ui.find("قيد اعتماد الجهة")
    passed("unassign-office",315,316)
    click("منشور");select("مؤرشف");ui.find("مؤرشف")
    passed("archive",319,322)
    click("مؤرشف");select("مسودة");ui.find("مسودة")
    passed("draft-state",320)
    click("مسودة");select("منشور");ui.find("منشور")
    passed("published-state",321)
    ui.find("حفظ المحتوى",scroll=1)
    enter(fields()[-1],"QA16")
    passed("service-reason",318)
    click("حفظ المحتوى")
    saved("SERVICE SAVED")
    passed("service-update",323)
    back()
def crop():
    click("تحرير الصفحة الرئيسية")
    click("وسط");select("يمين");ui.find("يمين")
    passed("crop-right",109,111)
    click("يمين");select("يسار");ui.find("يسار")
    passed("crop-left",112)
    click("يسار");select("وسط");ui.find("وسط")
    passed("crop-center",110)
    shot("02-crop")
    click("استبدال الصورة")
    for _ in range(15):
        focus=adb("shell","dumpsys","window","windows")
        if "documentsui" in focus.lower():
            passed("launch-document-picker",117)
            adb("shell","input","keyevent",4)
            return
        time.sleep(.4)
    raise AssertionError("Document picker not shown")
def run():
    info=adb("shell","dumpsys","package",ui.PACKAGE)
    assert ui.PACKAGE in info and "android.permission.INTERNET" not in info
    adb("shell","settings","put","secure","show_ime_with_hard_keyboard","0")
    adb("shell","wm","size","1080x3600");adb("shell","wm","density",240)
    adb("logcat","-c")
    adb("shell","am","start","-n",ui.PACKAGE+"/.Standard")
    ui.login("مكتب الإنشاء",True,"المعتمد التجريبي")
    errors=[]
    for test in (articles,directory,crop):
        try:
            test()
        except Exception as e:
            errors.append(test.__name__)
            print("FAILED",test.__name__,repr(e),flush=True)
            print([(n.get("text"),n.get("class"),n.get("bounds")) for n in get_nodes() if n.get("password")!="true"],flush=True)
            shot(test.__name__+"-failure")
            if test!=crop:
                adb("shell","am","force-stop",ui.PACKAGE)
                adb("shell","pm","clear",ui.PACKAGE)
                adb("shell","am","start","-n",ui.PACKAGE+"/.Standard")
                ui.login("مكتب الإنشاء",True,"المعتمد التجريبي")
    print(adb("logcat","-d","-s","AbyanFlow:I"),flush=True)
    assert not errors,errors
if __name__=="__main__":
    if sys.argv[1:]==["--prepare"]:prepare()
    else:run()
