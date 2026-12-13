"""Run only on the separate synthetic-data emulator build, never against live accounts."""
import json
import re
import subprocess
import sys
import time
from pathlib import Path
from xml.etree import ElementTree

root = Path("android-compose/app/src/main/java/org/abyan/correspondence")
if "--prepare" in sys.argv:
    # CI builds this independent package after the real APK was uploaded.
    api = root / "StaffApi.kt"
    source = api.read_text(encoding="utf-8-sig")
    marker = '    require(path.startsWith("/api/"))'
    assert marker in source
    fixture = {
        "/api/healthz": {"authentication":"postgres","demoMode":False},
        "/api/offices": {"offices":[
            {"id":"office","nameAr":"مكتب تجريبي"},
            {"id":"destination","nameAr":"مكتب الاستلام التجريبي"}
        ]},
        "/api/auth/login": {"token":"fixture"},
        "/api/auth/me": {"user":{"uid":"fixture","officeId":"office","role":"clerk","displayName":"حساب العرض التجريبي"}},
        "/api/letters/example/read": {}, "/api/letters/example/followup": {"people":[]},
        "/api/letters": {"letters":[]},
        "/api/case-archive": {"cases":[
            {"title":"ملف ورقي تجريبي","template":"paper_intake","officeId":"office","confidentiality":"normal"},
            {"title":"ملف إفادة تجريبي","template":"financial_opinion","officeId":"destination","confidentiality":"confidential"}
        ]},
        "/api/inbox": {"total":1,"letters":[{"id":"example","title":"متابعة خطة الخدمات","referenceNumber":"DEMO-01","status":"sent"}]},
        "/api/letters/example": {"letter":{"id":"example","title":"متابعة خطة الخدمات","referenceNumber":"DEMO-01","status":"sent","body":"مراسلة تجريبية لعرض تفاصيل المستند على الهاتف."},"attachments":[]}
    }
    branches = '\n'.join('        "'+k+'" -> JSONObject("""'+json.dumps(v,ensure_ascii=False)+'""")' for k,v in fixture.items())
    api.write_text(source[:source.index(marker)] + '    when(path.substringBefore(\'?\')) {\n'+branches+'\n        else -> throw StaffError(404,"fixture")\n    }\n}\n', encoding="utf-8")
    activity = root / "StaffActivity.kt"
    code = activity.read_text(encoding="utf-8-sig")
    activity.write_text('\n'.join(line for line in code.splitlines() if 'window.setFlags(' not in line), encoding='utf-8')
    sys.exit(0)

def adb(*args):
    return subprocess.check_output(["adb",*args],text=True).strip()

def find(text=None, cls=None, scroll=0):
    nodes = []
    moves = 0
    until=time.monotonic()+45
    while time.monotonic()<until:
        try:
            result = adb("shell","uiautomator","dump","/sdcard/staff.xml")
            if "dumped" not in result.lower():
                time.sleep(1)
                continue
            nodes = list(ElementTree.fromstring(adb("shell","cat","/sdcard/staff.xml")).iter("node"))
        except (subprocess.CalledProcessError, ElementTree.ParseError):
            time.sleep(1)
            continue
        for n in nodes:
            if (text is None or n.get("text")==text) and (cls is None or n.get("class")==cls): return n
        if scroll and moves < 9:
            regions = [tuple(map(int,re.findall(r'\d+',n.get("bounds"))))
                       for n in nodes if n.get("scrollable")=="true"]
            if regions:
                l,t,r,b=max(regions,key=lambda box:box[3]-box[1])
                x=str(l+(r-l)//4)
                hi,lo=str(t+(b-t)*3//4),str(t+(b-t)//4)
                print("scroll",text,l,t,r,b,scroll)
                adb("shell","input","swipe",x,hi if scroll>0 else lo,x,lo if scroll>0 else hi,"500")
                moves += 1
        time.sleep(1)
    print([(n.get("text"),n.get("bounds")) for n in nodes if n.get("text")])
    shot("missing")
    raise RuntimeError(f"Missing UI element: {text} {cls}")

def tap(node):
    x,y,r,b=map(int,re.findall(r'\d+',node.get("bounds")))
    adb("shell","input","tap",str((x+r)//2),str((y+b)//2))

def enter_text(value):
    adb("shell", "input", "text", value)
    time.sleep(1)
    if "mInputShown=true" in adb("shell", "dumpsys", "input_method"):
        adb("shell", "input", "keyevent", "4")
        time.sleep(1)

def shot(name):
    time.sleep(1)
    Path("staff-screens").mkdir(exist_ok=True)
    (Path("staff-screens")/(name+".png")).write_bytes(subprocess.check_output(["adb","exec-out","screencap","-p"]))

adb("shell","settings","put","secure","show_ime_with_hard_keyboard","0")
adb("shell","wm","size","1080x2100")
adb("shell","wm","density","360")
adb("shell","am","start","-n","org.abyan.correspondence.compose/.Standard")
find("دخول الموظفين")
assert adb("shell","wm","size").splitlines()[-1].endswith("1080x2100")
adb("shell","cmd","connectivity","airplane-mode","enable")
adb("shell","svc","wifi","disable")
tap(find("دخول الموظفين"))
find("تسجيل الدخول متاح عند الاتصال بالإنترنت.")
shot("01-login-offline")
adb("shell","cmd","connectivity","airplane-mode","disable")
adb("shell","svc","wifi","enable")
time.sleep(3)
tap(find("الدخول بالبريد الإلكتروني",scroll=1))
find("اختر حساب الموظف",scroll=1)
tap(find("اختر حسابًا من القائمة",scroll=1))
tap(find("مدير — مكتب تجريبي"))
find("office.manager@abyan.example",cls="android.widget.EditText",scroll=1)
shot("01-email-picker")
print("PASS: generated manager address on isolated PostgreSQL login screen")
tap(find("الدخول بالمكتب والصفة",scroll=-1))
tap(find("المكتب",scroll=1))
tap(find("مكتب تجريبي"))
for attempt in range(3):
    time.sleep(1)
    tap(find(cls="android.widget.EditText",scroll=1))
    time.sleep(1)
    enter_text("example123")
    if find(cls="android.widget.EditText").get("text"):
        break
tap(find("تسجيل الدخول إلى المنظومة",scroll=1))
find("حساب العرض التجريبي")
shot("02-dashboard")
tap(find("الوارد"))
find("متابعة خطة الخدمات",scroll=1)
shot("03-inbox")
tap(find("متابعة خطة الخدمات",scroll=1))
find("مراسلة تجريبية لعرض تفاصيل المستند على الهاتف.",scroll=1)
shot("04-letter")

adb("shell","input","keyevent","4")
find("تصفية الوارد",scroll=-1)
find("متابعة خطة الخدمات",scroll=1)
tap(find("الرئيسية"))
find("حساب العرض التجريبي")
tap(find("تحرير مراسلة جديدة"))

# Verify the editor itself, not just the navigation bar shared by every section.
find("مراسلة عامة")
find("مكتب الاستلام التجريبي",scroll=1)
find("الموضوع",scroll=-1)
tap(find(cls="android.widget.EditText"))
enter_text("DemoSubject42")
tap(find("مراسلة عامة",scroll=1))
tap(find("طلب إفادة مالية"))
find("المكتب المستلم · مكتب المحافظ",scroll=1)
find("DemoSubject42", cls="android.widget.EditText",scroll=-1)
shot("05-financial-opinion")

tap(find("طلب إفادة مالية",scroll=1))
tap(find("مراسلة عامة"))
find("مكتب الاستلام التجريبي",scroll=1)
find("DemoSubject42", cls="android.widget.EditText",scroll=-1)
find("تسجيل وارد ورقي",scroll=1)
find("تعميم عام",scroll=1)
tap(find("الصادر"))
find("جميع الحالات",scroll=1)
find("لا توجد مراسلات مطابقة.",scroll=1)
shot("06-outbox")
tap(find("مراسلة جديدة"))
find("مراسلة عامة")
find("مكتب الاستلام التجريبي",scroll=1)
adb("shell","input","keyevent","4")
find("حساب العرض التجريبي")
print("PASS: synthetic staff login, inbox, detail, back, draft template and subject state, outbox, reopen editor")
tap(find("أرشيف المعاملات الإلكترونية",scroll=1))
find("عدد الملفات المؤرشفة · 2",scroll=1)
tap(find("جميع الأنواع",scroll=-1))
tap(find("وارد ورقي"))
find("عدد الملفات المؤرشفة · 1",scroll=1)
find("ملف ورقي تجريبي",scroll=1)
tap(find("جميع الدرجات",scroll=-1))
tap(find("سري"))
find("لا توجد معاملات مغلقة تطابق البحث.",scroll=1)
shot("07-archive-filters")
print("PASS: archive filters by paper intake and confidentiality")
for size, density in [("810x1440","360"), ("1800x2560","360")]:
    adb("shell","wm","size",size)

    time.sleep(2)
    actual=adb("shell","wm","size").splitlines()[-1].split()[-1]
    assert actual==size,(size,actual)
    find("لا توجد معاملات مغلقة تطابق البحث.",scroll=1)
    shot("08-archive-"+size)
    print("PASS: filtered archive visible at",size,density)
