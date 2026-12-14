"""Run only on a fresh isolated QA emulator. Local API through adb reverse."""
import json, os, re, struct, subprocess, sys, tempfile, time, urllib.request, zlib
from pathlib import Path
from xml.etree import ElementTree

PACKAGE = os.getenv("QA_PACKAGE","org.abyan.correspondence.compose.acceptance")
ADB = os.getenv("ADB","adb")
API = "http://127.0.0.1:"+str(int(os.getenv("QA_PORT","39160")))
TITLE = os.getenv("QA_TITLE","AbyanQA16"+str(time.time_ns())[-7:])
BODY = "AbyanAcceptanceBody16"
ATTACH = os.getenv("QA_ATTACH","1")=="1"
FILENAME = TITLE + ".png"
PASSWORD = os.getenv("QA_PASSWORD","Test1600qa")
NOTICE = os.getenv("QA_NOTICE","Isolated QA 16")
OFFICES = {}
REFERENCE = None
assert re.fullmatch(r"[a-zA-Z0-9]+",TITLE) and re.fullmatch(r"[A-Za-z0-9]+",PASSWORD)

def get(path):
    with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(API+path,timeout=10) as r:
        return json.load(r)

def adb(*args):
    # ANDROID_SERIAL is inherited from the invoking job.
    return subprocess.check_output([ADB,*map(str,args)], text=True, encoding="utf-8", errors="replace", timeout=40).strip()

def bounds(node):
    return tuple(map(int,re.findall(r"-?\d+",node.get("bounds"))))

def observe():
    try:
        if "dumped" not in adb("shell","uiautomator","dump","/sdcard/qa16.xml").lower():
            return []
        return list(ElementTree.fromstring(adb("shell","cat","/sdcard/qa16.xml")).iter("node"))
    except (ElementTree.ParseError, subprocess.CalledProcessError):
        return []

def inspect_screen():
    nodes=observe()
    # Discard editable fields and all password values.
    print("Foreground packages",list(set(n.get("package") for n in nodes)));print("Visible controls",[(n.get("text","")[:55],n.get("bounds")) for n in nodes
        if n.get("package")==PACKAGE and n.get("text") and n.get("password")!="true"
        and n.get("class")!="android.widget.EditText" and PASSWORD not in n.get("text")][:22],flush=True)

def find(text=None, *, scroll=0, field=None, desc=None, timeout=40):
    until=time.monotonic()+timeout
    while time.monotonic()<until:
        nodes=[n for n in observe() if n.get("package")==PACKAGE]
        if field is not None:
            edits=[n for n in nodes if n.get("class")=="android.widget.EditText"]
            if len(edits)>field:
                return edits[field]
        else:
            for n in nodes:
                if desc is not None:
                    if n.get("content-desc")==desc:
                        return n
                elif ((isinstance(text,re.Pattern) and text.fullmatch(n.get("text","")))
                      or n.get("text")==text) and bounds(n)[3]-bounds(n)[1]>8:
                    return n
        regions=[bounds(n) for n in nodes if n.get("scrollable")=="true"]
        if scroll and regions:
            l,t,r,b=max(regions,key=lambda box:box[3]-box[1])
            x=l+(r-l)//5
            hi,lo=t+3*(b-t)//4,t+(b-t)//4
            adb("shell","input","swipe",x,hi if scroll>0 else lo,x,lo if scroll>0 else hi,550)
        time.sleep(0.55)
    raise AssertionError(f"Missing control {text} / {field} / {desc}")

def tap(node):
    x,y,r,b=bounds(node)
    adb("shell","input","tap",(x+r)//2,(y+b)//2)

def click(text,scroll=0):
    tap(find(text,scroll=scroll))

def fill(index,value):
    for _ in range(3):
        target=find(field=index)
        if target.get("text"):
            assert target.get("password")=="true" or target.get("text")==value
            return
        tap(target)
        time.sleep(0.85)
        adb("shell","input","text",value)
        time.sleep(0.65)
        if "mInputShown=true" in adb("shell","dumpsys","input_method"):
            adb("shell","input","keyevent",4)
        time.sleep(0.65)
    assert find(field=index).get("text")

def login(office,manager=False):
    find(NOTICE)
    click("المكتب",1)
    click(OFFICES[office],1)
    if manager:
        click("سكرتارية المكتب",1)
        click("مدير المكتب")
    fill(0,PASSWORD)
    click("تسجيل الدخول إلى المنظومة",1)
    find("تسجيل الخروج")
    find("الوارد")
    print("PASS login",office,"manager" if manager else "clerk",flush=True)

def transition(label):
    click(label,1)
    click("تأكيد")
    time.sleep(0.8)

def open_letter(section):
    click(section)
    click(TITLE,1)
    find(BODY)
    if REFERENCE:
        find(REFERENCE)
        print("PASS matching reference",REFERENCE,section,flush=True)

def place_image():
    def chunk(name,data):
        return struct.pack(">I",len(data))+name+data+struct.pack(">I",zlib.crc32(name+data))
    scan=b"".join(bytes([0])+bytes([28,96+y,137])*96 for y in range(64))
    png=b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",struct.pack(">IIBBBBB",96,64,8,2,0,0,0))+chunk(b"IDAT",zlib.compress(scan))+chunk(b"IEND",b"")
    dest="/sdcard/Download/"+FILENAME
    with tempfile.TemporaryDirectory() as td:
        file=Path(td)/FILENAME
        file.write_bytes(png)
        adb("push",file,dest)
    adb("shell","am","broadcast","-a","android.intent.action.MEDIA_SCANNER_SCAN_FILE","-d","file://"+dest)
    print("Prepared synthetic PNG",FILENAME,len(png),flush=True)

def attach_image():
    click("إضافة مرفق",1)
    for attempt in range(16):
        nodes=[n for n in observe() if "documentsui" in n.get("package","").lower()]
        targets=[n for n in nodes if any(TITLE in n.get(k,"") for k in ("text","content-desc"))]
        if targets:
            chosen=next((x for x in targets if TITLE in x.get("text","")),targets[0])
            print("picker",[(x.get("resource-id"),x.get("class"),x.get("bounds")) for x in targets],flush=True)
            tap(chosen)
            time.sleep(1.0)
            for step in range(4):
                nodes=observe()
                if any(n.get("package")==PACKAGE for n in nodes):break
                print("picker after",[(x.get("resource-id"),x.get("text","")[:44]) for x in nodes if x.get("text") or x.get("clickable")=="true"][:18],flush=True)
                btn=next((x for x in nodes if x.get("text","").lower() in ["open","select","use this file","ok","done","اختيار","فتح","موافق"] and x.get("enabled")=="true"),None)
                if btn is not None:tap(btn)
                else:
                    adb("shell","input","keyevent",66)
                time.sleep(1.2)
            break
        if attempt>=2:
            # Prefer stable UI ids and file names. Localized labels are fallbacks
            # for Android versions whose toolbar lacks dedicated ids.
            drawer=next((n for n in nodes if n.get("content-desc") in ("Show roots","Open navigation drawer","عرض الجذور","إظهار الجذور")),None)
            if drawer is None:
                drawer=next((n for n in nodes if n.get("class")=="android.widget.ImageButton" and
                             n.get("clickable")=="true" and min(bounds(n)[0],1080-bounds(n)[2])<36),None)
            downloads=next((n for n in nodes if n.get("resource-id","").endswith(":id/root_downloads")
                            or n.get("text") in ("Downloads","Download","التنزيلات","عمليات التنزيل")),None)
            if downloads is not None:
                tap(downloads)
            elif drawer is not None and attempt in (3,8,13):
                tap(drawer)
        time.sleep(0.7)
    else:
        print("Document picker controls", sorted({n.get("resource-id","") for n in nodes}),flush=True)
        raise AssertionError("Synthetic PNG not found in Android document picker")
    find("حذف المرفق · "+FILENAME,scroll=1)
    print("PASS Android system picker and authenticated PNG upload",flush=True)

def run():
    global REFERENCE
    assert get("/api/public-settings")["loginNotice"]==NOTICE
    for office in get("/api/offices")["offices"]:
        if office.get("isActive",True):
            OFFICES[office["id"]]=office["nameAr"]
    assert all(o in OFFICES for o in ("health","education","finance"))
    print("QA title",TITLE,flush=True)
    info=adb("shell","dumpsys","package",PACKAGE)
    assert PACKAGE in info and "android.permission.INTERNET" in info
    adb("shell","settings","put","secure","show_ime_with_hard_keyboard","0")
    adb("shell","wm","size","1080x2100")
    adb("shell","wm","density",360)
    if ATTACH:
        place_image()
    adb("shell","am","start","-n",PACKAGE+"/.Standard")
    click("دخول الموظفين")
    login("health")
    click("تحرير مراسلة جديدة",1)
    find("الموضوع")
    find("نص المراسلة")
    fill(0,TITLE)
    fill(1,BODY)
    first=next(k for k in OFFICES if k not in ("health","governor_finance","sensitive_complaints"))
    if first!="education":
        click(OFFICES[first],1)
        click(OFFICES["education"],1)
    find(OFFICES["education"],scroll=1)
    click("حفظ مسودة",1)
    find("مسودة")
    find(BODY)
    REFERENCE=find(re.compile(r"ABY-\d{6,}")).get("text")
    print("PASS reference assigned",REFERENCE,flush=True)
    if ATTACH:
        attach_image()
        find("إحالة للاعتماد",scroll=-1)
    transition("إحالة للاعتماد")
    find("قيد الاعتماد",scroll=-1)
    print("PASS saved a draft and submitted for approval",flush=True)
    click("تسجيل الخروج")
    login("health",True)
    open_letter("الصادر")
    transition("اعتماد المراسلة")
    find("معتمدة",scroll=-1)
    transition("إرسال المراسلة")
    find("مرسلة",scroll=-1)
    print("PASS separate manager account approved and sent the same draft",flush=True)
    click("تسجيل الخروج")
    login("education",True)
    open_letter("الوارد")
    if ATTACH:
        click(FILENAME,1)
        find(desc=FILENAME)
        click("إغلاق")
        find("اختر مكتب الإحالة",scroll=-1)
        print("PASS receiving office downloaded and rendered PNG",flush=True)
    click("اختر مكتب الإحالة",1)
    click(OFFICES["finance"],1)
    transition("إحالة")
    time.sleep(1.3)
    click("تسجيل الخروج")
    login("finance")
    open_letter("الوارد")
    print("PASS second office received and forwarded to third",flush=True)
    transition("أرشفة المراسلة")
    find("استعادة من الأرشيف",scroll=1)
    transition("استعادة من الأرشيف")
    find("أرشفة المراسلة",scroll=1)
    click("تسجيل الخروج")
    find("المكتب",scroll=1)
    print("PASS Android UI with isolated API, 4 accounts, 3 offices, archive and restore",flush=True)

if __name__=="__main__":
    try:
        run()
    except Exception:
        inspect_screen()
        raise
