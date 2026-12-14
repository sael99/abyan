"""Optional additional offline attachment failure, retry and skip UI flow."""
import struct, tempfile, time, zlib
from pathlib import Path
from submission import PACKAGE, adb, bounds, click, expect, fill, find, inspect_screen, launch, observe, tap

TITLE="QA16file"+str(time.time_ns())[-5:]
FILENAME=TITLE+".png"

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

def picker_nodes(screen):
    return [n for n in screen if n.get("package","").lower() in
            {"com.android.documentsui","com.google.android.documentsui"}]

def picker_diagnostics(nodes):
    print("Picker actions", [(n.get("resource-id"),n.get("text"),n.get("content-desc"),n.get("bounds"))
          for n in nodes if n.get("clickable")=="true" or n.get("resource-id","").endswith(":id/title")][:35],flush=True)

def attach_image(label):
    # OpenMultipleDocuments supports both direct file activation and selection
    # mode. A preview *icon* exists on most ordinary document rows.
    click(label)
    state="browse"
    tapped=0
    restarts=0
    waiting=0
    for attempt in range(38):
        screen=observe()
        app=[n for n in screen if n.get("package")==PACKAGE]
        if any(n.get("text")=="إزالة "+FILENAME for n in app):
            return
        nodes=picker_nodes(screen)
        if not nodes:
            if app and any(n.get("text")==label for n in app):
                if waiting>=2 and restarts<2:
                    print("Reopening file picker after empty return",flush=True)
                    tap(next(n for n in app if n.get("text")==label))
                    state="browse"
                    restarts+=1
                    waiting=0
                else:
                    waiting+=1
            time.sleep(0.6)
            continue
        targets=[n for n in nodes if n.get("text","").strip() in (FILENAME,TITLE)
                 and n.get("resource-id","").endswith(":id/title")]
        confirm=next((n for n in nodes if n.get("enabled")=="true" and (
            n.get("resource-id","").split("/")[-1] in ("action_menu_select","action_menu_open","button_select","action_select","action_open","action_menu_confirm","button_open","action_menu_done")
            or any(n.get(k,"").strip().casefold() in ("open","select","choose","done","ok","فتح","اختيار","تحديد","تم","موافق") for k in ("content-desc","text"))
        )),None)
        if state=="chosen":
            if waiting==0:
                picker_diagnostics(nodes)
            if confirm is not None:
                print("Confirming DocumentsUI selection",confirm.get("resource-id"),flush=True)
                tap(confirm)
                waiting+=1
                time.sleep(1)
                continue
            # Never dismiss a document list just because an item has a
            # preview button. Back is used only for a verified preview screen.
            if not targets and "QuickViewActivity" in adb("shell","dumpsys","activity","top").split("ACTIVITY ")[-1].splitlines()[0]:
                adb("shell","input","keyevent",4)
                state="browse"
                waiting=0
                continue
            waiting+=1
            if waiting<3:
                time.sleep(0.6)
                continue
            state="browse"
            waiting=0
        if targets:
            title=targets[0]
            print("Selecting file title",title.get("resource-id"),title.get("bounds"),"long press" if tapped%2==0 else "tap",flush=True)
            if tapped%2==0:
                x,y,r,b=bounds(title)
                adb("shell","input","swipe",(x+r)//2,(y+b)//2,(x+r)//2,(y+b)//2,850)
            else:
                tap(title)
            tapped+=1
            state="chosen"
            waiting=0
            time.sleep(0.9)
            continue
        if attempt in (2,7,15,28):
            picker_diagnostics(nodes)
        if attempt>=1:
            drawer=next((n for n in nodes if n.get("content-desc") in ("Show roots","Open navigation drawer","عرض الجذور","إظهار الجذور")),None)
            downloads=next((n for n in nodes if n.get("resource-id","").endswith(":id/root_downloads")
                            or n.get("text") in ("Downloads","Download","التنزيلات","عمليات التنزيل")),None)
            if downloads is not None:
                tap(downloads)
            elif drawer is not None and attempt in (2,7,15,28):
                tap(drawer)
        time.sleep(0.7)
    picker_diagnostics(nodes)
    raise AssertionError("Synthetic PNG was not attached")

def run():
    assert "package:" in adb("shell","pm","path",PACKAGE)
    assert "android.permission.INTERNET" not in adb("shell","dumpsys","package",PACKAGE)
    adb("shell","wm","size","1152x2592")
    adb("shell","wm","density","240")
    adb("shell","settings","put","secure","show_ime_with_hard_keyboard","0")
    adb("shell","pm","clear",PACKAGE)
    place_image()
    launch()
    label="إضافة مرفق · PDF أو صورة حتى 5 ميغابايت"
    attach_image(label)
    expect("إزالة "+FILENAME)
    click("إزالة "+FILENAME)
    time.sleep(0.8)
    screen={n.get("text") for n in observe() if n.get("package")==PACKAGE}
    assert label in screen and "إزالة "+FILENAME not in screen
    print("CITIZEN_FILE_PICK_REMOVE_PASS",flush=True)
    attach_image(label)
    expect("إزالة "+FILENAME)
    click("نوع الطلب · شكوى")
    click("مقترح")
    click("الفئة · عام")
    click("مياه")
    click("المديرية · اختياري")
    click("مديرية الاختبار")
    click("الجهة المقترحة · اختياري")
    click("جهة الاختبار")
    fill(0,"Sample16")
    fill(1,"WaterService16")
    fill(2,"770000016")
    click("مراجعة الطلب")
    expect("مراجعة الطلب قبل الإرسال",FILENAME)
    click("تأكيد وإرسال")
    expect("تم استلام طلبك","رقم المتابعة: QA-160016","إعادة رفع المرفقات المتبقية · 1","تخطي رفع "+FILENAME)
    click("إعادة رفع المرفقات المتبقية · 1")
    time.sleep(1)
    expect("إعادة رفع المرفقات المتبقية · 1","تخطي رفع "+FILENAME)
    click("تخطي رفع "+FILENAME)
    expect("تم التخطي. يمكنك إضافة ملف من شاشة المتابعة.","تقديم طلب آخر")
    print("CITIZEN_FILE_RETRY_SKIP_PASS",flush=True)
    click("متابعة الطلب")
    expect("متابعة طلب","QA-160016")
    fill(1,"770000016")
    click("عرض حالة الطلب")
    expect("بانتظار استكمال البيانات")
    click("إضافة مرفق للطلب")
    for _ in range(6):
        if picker_nodes(observe()):
            break
        time.sleep(0.5)
    else:
        raise AssertionError("Android DocumentsUI not shown")
    for _ in range(4):
        if not picker_nodes(observe()): break
        adb("shell","input","keyevent",4)
        time.sleep(0.7)
    expect("بانتظار استكمال البيانات","إضافة مرفق للطلب")
    print("CITIZEN_TRACK_FILE_CANCEL_PASS",flush=True)

if __name__=="__main__":
    try:
        run()
    except Exception:
        inspect_screen()
        raise
