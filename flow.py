"""Exercise a signed loopback-only APK via its public launcher and Android UI."""
import json
import re
import subprocess
import time
import urllib.request
from xml.etree import ElementTree

PACKAGE = "org.abyan.correspondence.compose.acceptance"


def trace():
    with urllib.request.urlopen("http://127.0.0.1:18443/ready",timeout=5) as response:
        obj=json.load(response)
    assert obj["fixture"]=="abyan-local-15"
    return obj["events"]


def adb(*args):
    return subprocess.check_output(["adb",*map(str,args)], text=True, timeout=30).strip()


def bounds(node):
    return tuple(map(int,re.findall(r"\d+",node.get("bounds"))))


def shot(name):
    # Production-style StaffActivity keeps FLAG_SECURE. No screenshot is necessary.
    print("Checkpoint", name, flush=True)
    return


def find(text=None, *, scroll=0, field=None):
    until = time.monotonic() + 42
    nodes = []
    while time.monotonic() < until:
        try:
            if "dumped" not in adb("shell","uiautomator","dump","/sdcard/flow.xml").lower():
                time.sleep(1)
                continue
            tree = ElementTree.fromstring(adb("shell","cat","/sdcard/flow.xml"))
        except (ElementTree.ParseError, subprocess.CalledProcessError):
            time.sleep(1)
            continue
        nodes = [n for n in tree.iter("node") if n.get("package")==PACKAGE]
        if field is not None:
            edits = [n for n in nodes if n.get("class")=="android.widget.EditText"]
            if len(edits)>field:
                return edits[field]
        else:
            for n in nodes:
                if n.get("text")==text and bounds(n)[3]-bounds(n)[1] > 9:
                    return n
        regions = [bounds(n) for n in nodes if n.get("scrollable")=="true"]
        if scroll and regions:
            l,t,r,b=max(regions,key=lambda box:box[3]-box[1])
            x=l+(r-l)//5
            hi,lo=t+3*(b-t)//4,t+(b-t)//4
            adb("shell","input","swipe",x,hi if scroll>0 else lo,x,lo if scroll>0 else hi,550)
        time.sleep(0.7)
    print("Visible nodes",len(nodes),"target",text,"field",field,flush=True)
    raise AssertionError(f"Missing control {text} / {field}")


def tap(node):
    x,y,r,b=bounds(node)
    adb("shell","input","tap",(x+r)//2,(y+b)//2)


def click(text, scroll=0):
    tap(find(text,scroll=scroll))


def fill(index, value):
    for _ in range(3):
        target = find(field=index)
        if target.get("text"):
            return
        tap(target)
        time.sleep(1)
        adb("shell","input","text",value)
        time.sleep(0.8)
        if "mInputShown=true" in adb("shell","dumpsys","input_method"):
            adb("shell","input","keyevent",4)
        time.sleep(0.6)
    assert find(field=index).get("text")


def login(office, manager, name):
    click("المكتب",1)
    click(office)
    if manager:
        click("سكرتارية المكتب",1)
        click("مدير المكتب")
    fill(0,"FixtureOnly42")
    click("تسجيل الدخول إلى المنظومة",1)
    find(name)
    print("PASS login",name, flush=True)


def transition(label):
    click(label,1)
    click("تأكيد")
    time.sleep(0.7)


def open_letter(section):
    click(section)
    click("FieldTest14",1)
    find("FixtureBody2026")
    find("TEST-014")


def run():
    info=adb("shell","dumpsys","package",PACKAGE)
    assert PACKAGE in info and "android.permission.INTERNET" in info
    adb("shell","settings","put","secure","show_ime_with_hard_keyboard","0")
    adb("shell","wm","size","1080x2100")
    adb("shell","wm","density",360)
    assert not trace(), "Start a fresh local fixture for each run"
    adb("shell","am","start","-n",PACKAGE+"/.Standard")
    click("دخول الموظفين")
    find("Isolated QA 15",scroll=1)
    find("المكتب",scroll=1)
    assert "OFFICES" in trace(), "Refusing input without local fixture"
    login("مكتب الإنشاء",False,"المحرر التجريبي")
    click("تحرير مراسلة جديدة",1)
    find("الموضوع")
    find("نص المراسلة")
    find("مكتب الاستلام",scroll=1)
    find("الموضوع",scroll=-1)
    fill(0,"FieldTest14")
    fill(1,"FixtureBody2026")
    click("حفظ مسودة",1)
    find("مسودة")
    find("FixtureBody2026")
    shot("01-draft")
    transition("إحالة للاعتماد")
    find("قيد الاعتماد",scroll=-1)
    print("PASS saved a draft and submitted for approval",flush=True)
    click("تسجيل الخروج")
    login("مكتب الإنشاء",True,"المعتمد التجريبي")
    open_letter("الصادر")
    transition("اعتماد المراسلة")
    find("معتمدة",scroll=-1)
    shot("02-approved")
    transition("إرسال المراسلة")
    find("مرسلة",scroll=-1)
    print("PASS separate manager account approved and sent the same draft",flush=True)
    click("تسجيل الخروج")
    login("مكتب الاستلام",True,"المستلم التجريبي")
    open_letter("الوارد")
    shot("03-received")
    click("اختر مكتب الإحالة",1)
    click("مكتب الإحالة")
    transition("إحالة")
    find("لا توجد مكاتب إضافية متاحة للإحالة.",scroll=1)
    print("PASS received at second office and forwarded to third",flush=True)
    click("تسجيل الخروج")
    login("مكتب الإحالة",False,"المحال إليه التجريبي")
    open_letter("الوارد")
    transition("أرشفة المراسلة")
    find("استعادة من الأرشيف",scroll=1)
    shot("04-archived")
    transition("استعادة من الأرشيف")
    find("أرشفة المراسلة",scroll=1)
    click("تسجيل الخروج")
    find("المكتب",scroll=1)
    audit=trace()
    for event in ("SAVED first.clerk","SUBMITTED first.clerk","OPEN first.manager pending",
                  "APPROVED first.manager","SENT first.manager","OPEN second.manager sent",
                  "FORWARDED second.manager","OPEN third.clerk sent","ARCHIVED third.clerk",
                  "RESTORED third.clerk","LOGOUT third.clerk"):
        assert event in audit, event
    print("PASS four synthetic users and three offices, receipt, archiving and restoration in the signed APK via loopback HTTP simulator")


if __name__=="__main__":
    try:
        run()
    finally:
        print("Local server events",trace(),flush=True)
