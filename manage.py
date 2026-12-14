"""Run from repository root in a disposable CI checkout. No network permission."""
from pathlib import Path
import json, os, re, sys, time, subprocess
from xml.etree import ElementTree as ET

folder = Path("manage-screens")
def parse(log, job, dest):
    if not job.isdigit(): raise ValueError("Provide the numeric Actions job id")
    records=[]
    for line in log.splitlines():
        m = re.search(r'PASS MANAGE ids=([0-9,]+) test=([a-z0-9_-]+)',line)
        if m:
            records.append(dict(test=m[2],ids=list(map(int,m[1].split(','))),widths=[1080],report='report.json',passed=True))
    if not records: raise ValueError("No executed controls")
    dest.mkdir(exist_ok=True)
    (dest/'report.json').write_text(json.dumps(dict(job=job,display='1080x3000 density 300',events=[l for l in log.splitlines() if 'MANAGE ' in l]),ensure_ascii=False,indent=2),encoding='utf-8')
    (dest/'proof.json').write_text(json.dumps(records,ensure_ascii=False,indent=2),encoding='utf-8')

if sys.argv[1:2]==['--parse']:
    parse(Path(sys.argv[2]).read_text(encoding='utf-8-sig',errors='replace'),sys.argv[3],Path('.'))
    raise SystemExit(0)

sys.path.insert(0,str(Path("android-compose/checks").resolve()))
import extended as ui
ui.PACKAGE="org.abyan.correspondence.compose.managetest"
ui.KOTLIN=r"""
    ManageFixture.request(path,token,method,body)
}

private object ManageFixture {
    private val offices = linkedMapOf("health" to "الصحة التجريبية","governor_office" to "ديوان تجريبي","education" to "التعليم التجريبي")
    private var active=""
    private var policy=JSONObject()
    private var settings=JSONObject()
    private var read=false
    private var notices=0
    private var searches=0
    private var saved:JSONObject?=null
    private val accounts=JSONArray().put(JSONObject().put("uid","first").put("email","first@example.invalid")
        .put("officeId","health").put("displayName","موظف أول").put("role","clerk").put("isActive",true))
    private fun trace(event:String){android.util.Log.i("AbyanManage",event)}
    @Synchronized fun request(path:String,token:String,method:String,body:JSONObject?):JSONObject{
        val route=path.substringBefore('?')
        val data=body?:JSONObject()
        val out=JSONObject()
        val governor=token=="governor_office"
        val directory=JSONArray(offices.map{(id,name)->JSONObject().put("id",id).put("nameAr",name).put("isActive",true).put("kind","office")})
        when(route){
            "/api/offices"->return out.put("offices",directory)
            "/api/public-settings"->return out
            "/api/auth/login"->{
                check(method=="POST" && data.getString("password")=="FixtureOnly42")
                active=data.getString("officeId")
                check(data.getString("role")==if(active=="health") "clerk" else "manager")
                return out.put("token",active)
            }
        }
        check(token.isNotBlank() && token==active)
        when(route){
            "/api/auth/me"->return out.put("user",JSONObject().put("officeId",token).put("uid",token)
                .put("role",if(governor)"manager" else "clerk").put("canManageAccounts",governor)
                .put("isGovernor",governor).put("isActive",true).put("displayName",if(governor)"مدير تجريبي" else "محرر تجريبي"))
            "/api/auth/logout"->{active="";return out}
            "/api/admin/office-directory"->{check(governor);return out.put("offices",directory)}
            "/api/admin/accounts"->{
                check(governor)
                if(method=="PUT"){
                    check(data.getString("displayName")=="QaTest" && data.getString("email")=="qa16@example.invalid")
                    check(data.getString("password")=="FixturePass16" && data.getString("officeId")=="health")
                    check(data.getString("role")=="clerk" && data.getBoolean("isActive") && data.getString("reason")=="NewUser")
                    val item=JSONObject(data.toString());item.remove("password")
                    accounts.put(item.put("uid","qa16"));trace("ACCOUNT")
                }
                return out.put("accounts",JSONArray(accounts.toString()))
            }
            "/api/admin/settings"->{
                check(governor)
                if(method=="PUT"){
                    check(data.getString("loginNotice")=="FixtureLogin" && data.getString("supportContact")=="FixtureSupport" && data.getString("reason")=="Update")
                    settings=JSONObject(data.toString());trace("SETTINGS")
                }
                return JSONObject(settings.toString())
            }
            "/api/archive-retention"->{
                check(governor)
                if(method=="PUT"){
                    val p=data.getJSONObject("policy")
                    check(p.getInt("normal")==12 && p.getInt("confidential")==31 && p.getInt("top_secret")==45)
                    policy=p;trace("POLICY")
                }
                return out.put("policy",JSONObject(policy.toString()))
            }
            "/api/citizen/requests"->return out.put("items",JSONArray())
            "/api/case-archive"->{
                if(path.endsWith("search=Archive16"))trace("SEARCH "+(++searches))
                return out.put("cases",JSONArray())
            }
            "/api/notifications"->{
                trace("NOTICES "+(++notices))
                return out.put("notifications",JSONArray().put(JSONObject().put("id","n16").put("title","تنبيه تجريبي")
                    .put("message","نص تجريبي").put("isRead",read)))
            }
            "/api/notifications/n16/read"->{check(method=="POST");read=true;trace("READ");return out}
            "/api/work-items"->return out.put("items",JSONArray()
                .put(JSONObject().put("letterId","demo").put("title","متابعة تجريبية").put("referenceNumber","S16").put("reviewerOffice","planning").put("deadline","2000-01-01T00:00:00Z"))
                .put(JSONObject().put("letterId","other").put("title","لاحقة").put("referenceNumber","S17").put("deadline","2099-01-01T00:00:00Z")))
            "/api/letters"->{
                check(method=="POST" && token=="health")
                check(data.getString("title")=="Subject16" && data.getString("body")=="PaperBody16")
                check(data.getString("dueDate")=="2099-01-01" && data.getString("destinationOfficeId")=="education")
                val intake=data.getJSONObject("paperIntake")
                check(intake.getString("reference")=="REF16" && intake.getString("sender")=="Sender16" && intake.getString("receivedOn")=="2025-01-01")
                check(!data.getBoolean("isCircular") && data.getString("priority")=="normal" && data.getString("confidentiality")=="normal")
                saved=JSONObject(data.toString()).put("id","paper").put("referenceNumber","P16").put("status","draft")
                    .put("sourceOfficeId","health").put("authorUid","health").put("originalDestinationOfficeId","education")
                trace("PAPER")
                return out.put("letter",saved)
            }
            "/api/letters/paper"->return out.put("letter",requireNotNull(saved)).put("attachments",JSONArray())
            "/api/letters/demo"->{
                trace("OPENWORK")
                return out.put("letter",JSONObject().put("id","demo").put("title","متابعة تجريبية").put("body","WorkBody16")
                    .put("referenceNumber","S16").put("status","sent").put("sourceOfficeId","education")).put("attachments",JSONArray())
            }
            "/api/letters/demo/followup","/api/letters/paper/followup"->return out.put("people",JSONArray())
            "/api/letters/demo/read","/api/letters/paper/read"->return out
        }
        throw StaffError(404,"Unknown isolated test route")
    }
}
"""

def log(line):
    print(line,flush=True)
    with (folder/'events.txt').open('a',encoding='utf-8') as f:f.write(line+'\n')

def passed(name,*ids):
    log('PASS MANAGE ids='+','.join(map(str,ids))+' test='+name)

def shot(name):
    (folder/(name+'.png')).write_bytes(subprocess.check_output(['adb','exec-out','screencap','-p'],timeout=25))

def nodes():
    for _ in range(5):
        try:
            if "dumped" in ui.adb("shell","uiautomator","dump","/sdcard/manage.xml").lower():
                return [n for n in ET.fromstring(ui.adb("shell","cat","/sdcard/manage.xml")).iter("node") if n.get("package")==ui.PACKAGE]
        except (ET.ParseError,subprocess.CalledProcessError):pass
        time.sleep(0.5)
    raise RuntimeError('No UI tree')

def expect(event):
    for _ in range(20):
        if event in ui.adb("logcat","-d","-s","AbyanManage:I"):
            log("MANAGE validated "+event)
            return
        time.sleep(.35)
    raise AssertionError(event)

def click(label):
    ui.click(label,1)
    log("MANAGE tap "+label)

def choose(before,after):
    click(before);click(after)
    ui.find(after,scroll=1)

def fill(index,value):
    ui.fill(index,value)
    log("MANAGE fill "+str(index)+" "+("hidden" if value=="FixturePass16" else value))

def toggle(label):
    tree=nodes()
    def cy(n):
        _,y,_,b=ui.bounds(n);return (y+b)//2
    target=next(n for n in tree if n.get('text')==label)
    choices=[n for n in tree if n.get("checkable")=="true" or n.get("class")=="android.widget.CheckBox"]
    control=min(choices,key=lambda n:abs(cy(n)-cy(target)))
    assert abs(cy(control)-cy(target))<65 and control.get("enabled")=="true"
    ui.tap(control)
    time.sleep(.65)
    log("MANAGE checkbox "+label)

def back():
    click("رجوع")

def policy():
    click("مدد الاحتفاظ");ui.find("حفظ مدد الاحتفاظ",scroll=1)
    for i,x in enumerate(["12","31","45"]):fill(i,x)
    click("حفظ مدد الاحتفاظ");expect("POLICY");ui.find("تم الحفظ")
    passed("retention",177,178)
    shot("policy");back()

def settings():
    click("الإعدادات التقنية")
    for i,x in enumerate(["FixtureSupport","FixtureLogin","Update"]):fill(i,x)
    click("حفظ");expect("SETTINGS")
    passed("technical-settings",398,399,419,420)
    back()

def offices():
    click("إدارة المكاتب والفروع")
    choose("إضافة سجل جديد","الصحة التجريبية")
    choose("الصحة التجريبية","إضافة سجل جديد")
    passed("new-record",374,375)
    choose("مكتب","فرع");ui.find("المكتب الرئيسي")
    choose("فرع","مكتب")
    passed("office-type",403,404,405)
    toggle("جهة نشطة")
    assert any(n.get("checkable")=="true" and n.get("checked")=="false" for n in nodes())
    passed("inactive-office",400)
    back()

def accounts():
    click("إدارة الحسابات")
    choose("المكتب","الصحة التجريبية")
    choose("موظف مراسلات","مدير");choose("مدير","موظف مراسلات")
    choose("معطّل","نشط")
    passed("account-options",411,412,413,414,416,417)
    for i,x in enumerate(["QaTest","qa16@example.invalid","FixturePass16","NewUser"]):fill(i,x)
    click("حفظ");expect("ACCOUNT")
    passed("account-created",408,409,410,419,420)
    shot("account");back()

def citizen():
    click("طلبات المواطنين")
    choose("كل الأنواع","شكوى");choose("شكوى","كل الأنواع")
    passed("reset-citizen-type",359,360)
    choose("كل الحالات","تم الاستلام");choose("تم الاستلام","كل الحالات")
    passed("reset-citizen-status",361,362)
    back()

def archive():
    click("أرشيف المعاملات الإلكترونية")
    fill(0,"Archive16");expect("SEARCH 1")
    click("بحث");expect("SEARCH 2")
    passed("archive-search",366,367)
    back()

def notifications():
    click("التنبيهات");ui.find("تنبيه تجريبي")
    click("تحديث التنبيهات");expect("NOTICES 2")
    passed("refresh-notices",368)
    click("تنبيه تجريبي");expect("READ");ui.find("مقروء")
    passed("open-notice",369)
    back()

def work():
    click("مطلوب مني");ui.find("لاحقة · S17")
    click("بطاقة خدمة طلب الإفادة المالية")
    assert any("مالك الخدمة" in n.get("text","") for n in nodes())
    passed("service-card",365)
    toggle("المتأخرة فقط")
    assert not any(n.get("text")=="لاحقة · S17" for n in nodes())
    ui.find("متابعة تجريبية · S16")
    passed("overdue-only",370)
    click("متابعة تجريبية · S16");expect("OPENWORK");ui.find("WorkBody16")
    passed("open-work",371)
    back();back()

def paper():
    click("تحرير مراسلة جديدة")
    choose("مراسلة عامة","طلب اعتماد خطة")
    ui.find("المكتب المستلم · مكتب المحافظ")
    passed("plan",378,381)
    choose("طلب اعتماد خطة","متابعة تنفيذ توجيه")
    passed("directive",382)
    choose("متابعة تنفيذ توجيه","مراسلة عامة")
    toggle("تعميم عام");ui.find("سيتم تعميمه لكافة الجهات عند الإرسال")
    passed("circular",379,387)
    toggle("تعميم عام")
    choose("ديوان تجريبي","التعليم التجريبي")
    passed("recipient",388)
    choose("عادية","عاجلة");choose("عاجلة","عاجلة جدًا");choose("عاجلة جدًا","عادية")
    passed("priority",389,390,391,392)
    regular="عادي (تداول إداري عام)"
    choose(regular,"سري (مقصور على القيادة)");choose("سري (مقصور على القيادة)","سري للغاية ومكتوم");choose("سري للغاية ومكتوم",regular)
    passed("classification",393,394,395,396)
    toggle("تسجيل وارد ورقي");ui.find("الرقم الورقي")
    passed("paper-intake",383)
    for i,x in enumerate(["Subject16","PaperBody16","Sender16","REF16","2025-01-01","2099-01-01"]):fill(i,x)
    shot("paper")
    click("حفظ مسودة");expect("PAPER")
    passed("paper-saved",376,377,384,385,386,397,420)

def run():
    assert any(ui.adb("shell","getprop",key)=="1" for key in ("ro.kernel.qemu","ro.boot.qemu"))
    info=ui.adb("shell","dumpsys","package",ui.PACKAGE)
    assert ui.PACKAGE in info and "android.permission.INTERNET" not in info
    folder.mkdir(exist_ok=True)
    (folder/'events.txt').write_text('',encoding='utf-8')
    ui.adb("shell","settings","put","secure","show_ime_with_hard_keyboard","0")
    ui.adb("shell","wm","size","1080x3000");ui.adb("shell","wm","density",300)
    ui.adb("logcat","-c")
    failures=[]
    for governor,groups in [(True,[policy,settings,offices,accounts]),(False,[citizen,archive,notifications,work,paper])]:
        restart=True
        for group in groups:
            try:
                if restart:
                    ui.adb("shell","am","force-stop",ui.PACKAGE)
                    ui.adb("shell","am","start","-n",ui.PACKAGE+"/.Standard")
                    if governor:ui.login("ديوان تجريبي",True,"مدير تجريبي")
                    else:ui.login("الصحة التجريبية",False,"محرر تجريبي")
                    restart=False
                group()
            except Exception as exc:
                log("MANAGE failed "+group.__name__+" "+str(exc))
                shot("fail-"+group.__name__)
                failures.append(group.__name__)
                restart=True
    if failures:raise AssertionError(failures)

if __name__=="__main__":
    if sys.argv[1:]==["--prepare"]:ui.prepare()
    elif not sys.argv[1:]:run()
    else:raise SystemExit("use --prepare or --parse logfile jobNumber")
