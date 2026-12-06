"""Check the deployed web UI inside an existing debug APK; no Android build needed."""
import json
import re
import subprocess
import time
import urllib.request
import xml.etree.ElementTree as ET
import websocket

def adb(*args):
    return subprocess.check_output(["adb", *args], text=True).strip()

def tap_text(label):
    for _ in range(25):
        adb("shell", "uiautomator", "dump", "/sdcard/layout.xml")
        root = ET.fromstring(adb("shell", "cat", "/sdcard/layout.xml"))
        node = next((n for n in root.iter("node") if n.get("text") == label), None)
        if node is not None:
            x,y,r,b = map(int,re.findall(r"\d+",node.get("bounds")))
            adb("shell","input","tap",str((x+r)//2),str((y+b)//2))
            return
        time.sleep(1)
    raise RuntimeError("Missing control: "+label)

adb("shell","am","start","-n","org.abyan.correspondence/.Standard")
tap_text("لاحقًا")
adb("shell","uiautomator","dump","/sdcard/home.xml")
home=ET.fromstring(adb("shell","cat","/sdcard/home.xml"))
if any(n.get("text")=="الخدمات" for n in home.iter("node")):
    tap_text("الخدمات")  # Previous reader-only APK.
if any(n.get("text")=="دخول الموظفين" for n in home.iter("node")):
    tap_text("دخول الموظفين")
else:
    tap_text("متابعة طلب")
for _ in range(45):
    sockets=adb("shell","cat","/proc/net/unix")
    match=re.search(r"@(webview_devtools_remote_\d+)",sockets)
    if match: break
    time.sleep(1)
assert match, "No debuggable WebView"
adb("forward","tcp:9222","localabstract:"+match.group(1))
for _ in range(30):
    tabs=json.load(urllib.request.urlopen("http://localhost:9222/json/list"))
    if tabs: break
    time.sleep(1)
ws=websocket.create_connection(tabs[0]["webSocketDebuggerUrl"],suppress_origin=True,timeout=35)
seq=0
def call(method,params=None):
    global seq
    seq+=1
    ws.send(json.dumps(dict(id=seq,method=method,params=params or {})))
    while True:
        reply=json.loads(ws.recv())
        if reply.get("id")==seq:
            assert "error" not in reply, reply
            return reply["result"]
def js(code):
    return call("Runtime.evaluate",{"expression":code,"returnByValue":True})["result"].get("value")
origin="https://188.245.14.17"
for path,selector in [("/services/complaints/apply","select[name=kind]"),("/services/track","input[name=reference]"),("/correspondence/","form"),("/operations/","form"),("/verify","dialog.viewport-dialog[open]")]:
    call("Page.navigate",{"url":origin+path})
    for _ in range(90):
        if js("location.pathname==="+json.dumps(path)+" && !!document.querySelector("+json.dumps(selector)+")"):break
        time.sleep(1)
    else: raise RuntimeError("Page did not render "+path+" "+str(js("document.body.innerText.slice(0,200)")))
    for width in [320,360,390,412,768,1024,1440]:
        call("Emulation.setDeviceMetricsOverride",dict(width=width,height=820,deviceScaleFactor=2,mobile=True))
        time.sleep(.15)
        result=js("""(()=>{const root=document.documentElement;const d=document.querySelector('dialog.viewport-dialog[open]'), r=d?.getBoundingClientRect(), c=d?.firstElementChild?.getBoundingClientRect();return {width:innerWidth,scroll:root.scrollWidth,modal:r&&[r.left,r.top,r.width,r.height,c.left+c.width/2]}})()""")
        assert result["width"]==width and result["scroll"]<=width+1,(path,width,result)
        if path=="/verify":
            x,y,w,h,mid=result["modal"]
            assert abs(x)<1 and abs(y)<1 and abs(w-width)<1 and abs(h-820)<1 and abs(mid-width/2)<2,result
    print("Verified",path,"at all seven widths",flush=True)
ws.close()
