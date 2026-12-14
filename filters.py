"""Run from repository root in a disposable CI checkout. No network permission."""
from pathlib import Path
import json, os, re, sys, time, subprocess
from xml.etree import ElementTree as ET

folder = Path("filters-screens")
def parse(log, job, dest):
    if not job.isdigit(): raise ValueError("Provide the numeric Actions job id")
    records=[]
    for line in log.splitlines():
        m = re.search(r'PASS FILTERS ids=([0-9,]+) test=([a-z0-9_-]+)',line)
        if m:
            records.append(dict(test=m[2],ids=list(map(int,m[1].split(','))),widths=[1080],report='report.json',passed=True))
    if not records: raise ValueError("No executed controls")
    dest.mkdir(exist_ok=True)
    (dest/'report.json').write_text(json.dumps(dict(job=job,display='1080x3000 density 300',events=[l for l in log.splitlines() if 'FILTERS ' in l]),ensure_ascii=False,indent=2),encoding='utf-8')
    (dest/'proof.json').write_text(json.dumps(records,ensure_ascii=False,indent=2),encoding='utf-8')

if sys.argv[1:2]==['--parse']:
    parse(Path(sys.argv[2]).read_text(encoding='utf-8-sig',errors='replace'),sys.argv[3],Path('.'))
    raise SystemExit(0)

sys.path.insert(0,str(Path("android-compose/checks").resolve()))
import extended as ui
ui.PACKAGE="org.abyan.correspondence.compose.filterstest"
ui.KOTLIN=r"""
    FilterFixture.request(path,token,method,body)
}

private object FilterFixture {
    private var active=""
    private var fetched=0
    private var correction=false
    private var proposal=false
    private val offices=linkedMapOf("governor_office" to "ديوان تجريبي","health" to "الصحة التجريبية")
    private fun trace(e:String){android.util.Log.i("AbyanFilters",e)}
    private fun row(id:String,title:String,kind:String,privacy:String,office:String,closed:String,review:String):JSONObject =
        JSONObject().put("id",id).put("title",title).put("template",kind).put("confidentiality",privacy)
            .put("officeId",office).put("closedAt",closed+"T10:00:00Z").put("retentionReviewAt",review+"T10:00:00Z")
            .put("referenceNumber",id).put("documents",if(id=="main") JSONArray().put(JSONObject().put("id","doc").put("title","وثيقة مرتبطة")) else JSONArray())
    @Synchronized fun request(path:String,token:String,method:String,body:JSONObject?):JSONObject{
        val route=path.substringBefore('?')
        val data=body?:JSONObject()
        val out=JSONObject()
        when(route){
            "/api/offices"->return out.put("offices",JSONArray(offices.map{(id,name)->JSONObject().put("id",id).put("nameAr",name).put("isActive",true)}))
            "/api/public-settings"->return out
            "/api/auth/login"->{
                check(method=="POST" && data.getString("officeId")=="governor_office")
                active=data.getString("role")
                return out.put("token",active)
            }
        }
        check(token.isNotBlank() && token==active)
        when(route){
            "/api/auth/me"->return out.put("user",JSONObject().put("officeId","governor_office").put("uid",token)
                .put("role",token).put("isActive",true).put("displayName",if(token=="manager")"مدير تجريبي" else "محرر تجريبي"))
            "/api/auth/logout"->{active="";return out}
            "/api/archive-retention"->{
                check(token=="manager")
                if(++fetched==1)throw StaffError(503,"إخفاق اختباري")
                trace("RETRY")
                return out.put("policy",JSONObject().put("normal",10))
            }
            "/api/case-archive"->return out.put("cases",JSONArray()
                .put(row("main","ملف المتابعة","financial_opinion","normal","health","2025-02-01","2025-03-01"))
                .put(row("plan","ملف الخطة","plan_approval","confidential","health","2025-03-01","2099-03-01"))
                .put(row("paper","ملف ورقي","paper_intake","normal","governor_office","2024-01-01","2024-02-01"))
                .put(row("follow","ملف التوجيه","implementation_followup","top_secret","governor_office","2024-02-01","2099-02-01")))
            "/api/letters/doc/archive-view","/api/letters/main/archive-view"->{
                check(method=="POST");trace("VIEW "+route.split("/")[3]);return out
            }
            "/api/letters/main","/api/letters/doc"->{
                val id=route.substringAfterLast('/')
                val view=JSONObject().put("status","closed").put("template","financial_opinion").put("referenceNumber","S16")
                    .put("canCorrect",token=="clerk").put("letters",JSONArray())
                if(correction)view.put("corrections",JSONArray().put(JSONObject().put("at","2025-02-03").put("text","Correction16").put("reason","Review16")))
                if(proposal)view.put("retention",JSONObject().put("recommendation",JSONObject().put("uid","clerk")
                    .put("reason","Extend16").put("action","extend").put("days",30)))
                val letter=JSONObject().put("id",id).put("referenceNumber","S16").put("caseId","main")
                    .put("status","sent").put("title","وثيقة اختبار").put("body","Body16"+id)
                    .put("sourceOfficeId","governor_office").put("authorUid","clerk")
                    .put("archivedOffices",JSONArray().put("governor_office"))
                return out.put("letter",letter).put("caseView",view).put("attachments",JSONArray())
            }
            "/api/letters/doc/followup","/api/letters/main/followup"->return out.put("people",JSONArray())
            "/api/letters/doc/read","/api/letters/main/read"->return out
            "/api/letters/doc/archive-governance","/api/letters/main/archive-governance"->{
                check(token=="clerk" && method=="POST")
                when(data.getString("action")){
                    "correct"->{check(data.getString("reason")=="Review16" && data.getString("text")=="Correction16")
                        correction=true;trace("CORRECT")}
                    "recommend"->{check(data.getString("reason")=="Extend16" && data.getString("decision")=="extend" && data.getInt("days")==30)
                        proposal=true;trace("EXTEND")}
                    else->error("unexpected governance action")
                }
                return out
            }
        }
        throw StaffError(404,"Unknown isolated route")
    }
}
"""

def log(line):
    print(line,flush=True)
    with (folder/'events.txt').open('a',encoding='utf-8') as f:f.write(line+'\n')

def passed(name,*ids):
    log('PASS FILTERS ids='+','.join(map(str,ids))+' test='+name)

def shot(name):
    (folder/(name+'.png')).write_bytes(subprocess.check_output(['adb','exec-out','screencap','-p'],timeout=25))

def nodes():
    for _ in range(5):
        try:
            if "dumped" in ui.adb("shell","uiautomator","dump","/sdcard/filters.xml").lower():
                return [n for n in ET.fromstring(ui.adb("shell","cat","/sdcard/filters.xml")).iter("node") if n.get("package")==ui.PACKAGE]
        except (ET.ParseError,subprocess.CalledProcessError):pass
        time.sleep(0.5)
    raise RuntimeError('No UI tree')

def expect(event):
    for _ in range(20):
        if event in ui.adb("logcat","-d","-s","AbyanFilters:I"):
            log("FILTERS validated "+event)
            return
        time.sleep(.35)
    raise AssertionError(event)

def click(label):
    ui.click(label,1)
    log("FILTERS tap "+label)

def choose(before,after):
    click(before);click(after)
    ui.find(after,scroll=1)

def fill(index,value):
    ui.fill(index,value)
    log("FILTERS fill "+str(index)+" "+("hidden" if value=="FixturePass16" else value))


def count(n):
    ui.find("عدد الملفات المؤرشفة · "+str(n),scroll=1)

def archive():
    click("أرشيف المعاملات الإلكترونية")
    count(4)

def inline():
    archive()
    click("مدد الاحتفاظ")
    click("إعادة المحاولة")
    expect("RETRY")
    ui.find("حفظ مدد الاحتفاظ",scroll=1)
    click("إخفاء مدد الاحتفاظ")
    count(4)
    passed("retention-open-retry-hide",421,422)

def filters():
    archive()
    choose("جميع المكاتب المتاحة","الصحة التجريبية")
    count(2)
    choose("الصحة التجريبية","جميع المكاتب المتاحة")
    count(4)
    passed("office-reset",6,7)
    before="جميع الأنواع"
    for label,ident in [("وارد ورقي",10),("طلب إفادة مالية",11),("طلب اعتماد خطة",12),("متابعة تنفيذ توجيه",13),("جميع الأنواع",9)]:
        choose(before,label)
        count(4 if ident==9 else 1)
        passed("template-"+str(ident),8,ident)
        before=label
    before="جميع الدرجات"
    for label,ident,n in [("عادي",16,2),("سري",17,1),("سري للغاية",18,1),("جميع الدرجات",15,4)]:
        choose(before,label)
        count(n)
        passed("privacy-"+str(ident),14,ident)
        before=label
    fill(1,"2025-01-01")
    count(2)
    passed("closed-after",19)
    tree=nodes()
    row=next(n for n in tree if n.get("checkable")=="true" or n.get("class")=="android.widget.CheckBox")
    l,t,r,b=ui.bounds(row)
    ui.adb("shell","input","tap",r-min(38,(r-l)//2),(t+b)//2)
    log("FILTERS tap checkbox icon")
    count(1)
    passed("review-checkbox",20)
    click("ملفات تستحق مراجعة الاحتفاظ")
    count(2)
    passed("review-row",21)
    click("مسح مرشحات الأرشيف")
    count(4)
    passed("clear",22)
    shot("filters")

def open_file(doc):
    archive()
    click("ملف المتابعة" if doc=="main" else "وثيقة مرتبطة")
    expect("VIEW "+doc)
    ui.find("Body16"+doc)
    passed("open-"+doc,423 if doc=="main" else 424)
    ui.find("الإجراء",scroll=1)

def fields(first,second):
    # The archive action has the last two editable fields in the document pane.
    edits=[n for n in nodes() if n.get('class')=='android.widget.EditText']
    assert len(edits)>=2
    fill(len(edits)-2,first);fill(len(edits)-1,second)

def correct():
    open_file("main")
    choose("الإجراء","تسجيل إصدار تصحيحي")
    ui.find("حفظ الإجراء",scroll=1)
    fields("Correction16","Review16")
    click("حفظ الإجراء")
    expect("CORRECT")
    passed("correction",124,129,130,131)
    ui.find("Correction16",scroll=1)
    shot("correct")

def recommend():
    open_file("doc")
    choose("الإجراء","توصية الاحتفاظ")
    choose("تمديد","إتلاف")
    passed("select-disposal",124,125,127)
    choose("إتلاف","تمديد")
    passed("select-extension",126)
    ui.find("حفظ الإجراء",scroll=1)
    fields("30","Extend16")
    click("حفظ الإجراء")
    expect("EXTEND")
    passed("extend",128,130,131)
    ui.find("تمديد لمدة 30 يوم",scroll=1)
    shot("recommend")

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
    for group in [inline,filters,correct,recommend]:
        try:
            ui.adb("shell","am","force-stop",ui.PACKAGE)
            ui.adb("shell","am","start","-n",ui.PACKAGE+"/.Standard")
            manager=group is inline
            ui.login("ديوان تجريبي",manager,"مدير تجريبي" if manager else "محرر تجريبي")
            group()
        except Exception as exc:
            log("FILTERS failed "+group.__name__+" "+str(exc))
            shot("fail-"+group.__name__)
            failures.append(group.__name__)
    if failures:raise AssertionError(failures)

if __name__=="__main__":
    if sys.argv[1:]==["--prepare"]:ui.prepare()
    elif not sys.argv[1:]:run()
    else:raise SystemExit("use --prepare or --parse logfile jobNumber")
