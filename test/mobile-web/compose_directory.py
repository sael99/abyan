"""Verify public navigation on the downloadable APK without submitting user data."""
import re
import subprocess
import time
import xml.etree.ElementTree as ET

def adb(*args):
    return subprocess.check_output(["adb", *args], text=True)

def wait(value, attr="text"):
    deadline = time.monotonic() + 55
    while time.monotonic() < deadline:
        try:
            adb("shell", "uiautomator", "dump", "/sdcard/directory.xml")
            nodes = ET.fromstring(adb("shell", "cat", "/sdcard/directory.xml"))
            # A cold start may show the notification prompt after the first dump.
            later = next((n for n in nodes.iter("node") if n.get("text")=="لاحقًا" and n.get("package")==package),None)
            if later is not None:
                tap(later)
                time.sleep(1)
                continue
            for node in nodes.iter("node"):
                if node.get(attr) == value:
                    return node
            if value == "عن محافظة أبين":
                adb("shell","input","swipe","650","1710","650","730","400")
        except (ET.ParseError, subprocess.CalledProcessError):
            pass
        time.sleep(1)
    raise AssertionError(value)

def tap(node):
    x,y,r,b = map(int,re.findall(r"\d+",node.get("bounds")))
    adb("shell","input","tap",str((x+r)//2),str((y+b)//2))

package = "org.abyan.correspondence.compose"
adb("shell","wm","size","1080x2400")
adb("shell","wm","density","320")
adb("shell","am","start","-W","-n",package+"/.Standard")
for label, expected in [
    ("دليل الخدمات","المتاحة فقط"),
    ("دليل الجهات","بحث"),
    ("المديريات","دليل المديريات"),
    ("تواصل معنا","متابعة بلاغ أو طلب"),
    ("الخصوصية والمساعدة","المساعدة والتواصل"),
    ("عن محافظة أبين","أبين ومقوماتها"),
]:
    wait("أبين أولاً")
    tap(wait("فتح القائمة الجانبية","content-desc"))
    tap(wait(label))
    wait(expected)
    assert package in adb("shell","dumpsys","activity","top")
    adb("shell","input","keyevent","4")
    wait("أبين أولاً")
    print("PASS",label,flush=True)
