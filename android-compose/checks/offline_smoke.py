"""Exercise the actual Android launcher and cached reader on an isolated CI emulator."""
import json
import sys
import re
import subprocess
import time
import urllib.request
import xml.etree.ElementTree as ET

PKG = "org.abyan.correspondence.compose"
def adb(*args):
    return subprocess.check_output(["adb", *args], text=True).strip()

def launch():
    adb("shell","am","start","-n",PKG+"/.Standard")

def nodes():
    # The first frame may still be switching from the launcher to Compose.
    for attempt in range(6):
        try:
            result = adb("shell","uiautomator","dump","/sdcard/feed.xml")
            if "dumped" in result.lower():
                return list(ET.fromstring(adb("shell","cat","/sdcard/feed.xml")).iter("node"))
        except (ET.ParseError, subprocess.CalledProcessError):
            if attempt == 5:
                raise
        time.sleep(1)
    raise RuntimeError("UIAutomator could not capture a fresh reader hierarchy")

def tap(node):
    x1,y1,x2,y2 = map(int,re.findall(r"\d+",node.get("bounds","")))
    adb("shell","input","tap",str((x1+x2)//2),str((y1+y2)//2))

def wait_for(predicate, seconds=100):
    deadline=time.monotonic()+seconds
    while time.monotonic()<deadline:
        found=predicate(nodes())
        if found: return found
        time.sleep(2)
    raise RuntimeError("Timed out waiting for reader UI; visible text: "+str([n.get("text") for n in nodes() if n.get("text")]))

feed=json.load(urllib.request.urlopen("https://188.245.14.17/api/public/portal-content",timeout=30))
news={a["title"]:a for a in feed["articles"] if a["kind"]=="news"}
assert news
launch()
wait_for(lambda ns:any(n.get("text") in ("لاحقًا","أبين أولاً") for n in ns))
for node in nodes():
    if node.get("text")=="لاحقًا":
        tap(node)
        break
def open_news():
    wait_for(lambda ns:any(n.get("text")=="أبين أولاً" for n in ns))
    tap(next(n for n in nodes() if n.get("content-desc")=="فتح القائمة الجانبية"))
    wait_for(lambda ns:any(n.get("text")=="الأخبار" for n in ns))
    tap(next(n for n in nodes() if n.get("text")=="الأخبار"))
open_news()
def visible_titles(ns):
    return [n.get("text") for n in ns if n.get("text") in news]
titles=wait_for(visible_titles)
article=news[titles[0]]
if "--signed" in sys.argv:
    # Release builds disable run-as. Verify the visible article after a cold start.
    time.sleep(5)
elif article.get("images"):
    name=article["id"]+"_"+article["images"][0]["id"]+".img"
    for _ in range(90):
        if name in adb("shell","run-as",PKG,"ls","files/news-images").splitlines(): break
        time.sleep(2)
    else: raise RuntimeError("Article image did not reach device storage")
adb("shell","cmd","connectivity","airplane-mode","enable")
adb("shell","svc","wifi","disable")
adb("shell","am","force-stop",PKG)
launch()
open_news()
wait_for(visible_titles)
tap(next(n for n in nodes() if n.get("text")==article["title"]))
wait_for(lambda ns:any(n.get("text")=="العودة إلى الأخبار والإعلانات" for n in ns))
assert any(n.get("text")==article["title"] for n in nodes())
print("PASS: native list and article detail reopened from disk after force-stop in airplane mode")
