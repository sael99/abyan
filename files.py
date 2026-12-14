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

def attach_image(label):
    click(label)
    chosen=False
    preview_closed=False
    for attempt in range(16):
        screen=observe()
        if any(n.get("package")==PACKAGE and n.get("text")=="إزالة "+FILENAME for n in screen):
            return
        nodes=[n for n in screen if "documentsui" in n.get("package","").lower()]
        if chosen:
            confirm=next((n for n in nodes if n.get("enabled")=="true" and (
                n.get("resource-id","").split("/")[-1] in ("action_menu_select","action_menu_open","button_select","action_select","action_open","action_menu_confirm","button_open")
                or any(n.get(k,"").strip().casefold() in ("open","select","choose","done","ok","فتح","اختيار","تحديد","تم","موافق") for k in ("content-desc","text"))
            )),None)
            if confirm is not None:
                print("Confirming DocumentsUI selection",confirm.get("resource-id"),flush=True)
                tap(confirm)
                time.sleep(0.7)
                continue
            if not preview_closed and (any("preview" in n.get("resource-id","") for n in nodes)
                    or (screen and not nodes and not any(n.get("package")==PACKAGE for n in screen))):
                adb("shell","input","keyevent",4)
                preview_closed=True
                chosen=False
                continue
            if attempt in (4,8,12):
                print("Pending DocumentsUI controls",[(n.get("resource-id"),n.get("text"),n.get("content-desc")) for n in nodes if n.get("clickable")=="true"],flush=True)
            time.sleep(0.6)
            continue
        targets=[n for n in nodes if TITLE in n.get("text","") and "preview" not in n.get("resource-id","")]
        if targets:
            title=next((n for n in targets if n.get("resource-id","").endswith(":id/title")),targets[0])
            print("Choosing synthetic file by title",title.get("resource-id"),flush=True)
            if preview_closed:
                x,y,r,b=bounds(title)
                adb("shell","input","swipe",(x+r)//2,(y+b)//2,(x+r)//2,(y+b)//2,850)
            else:
                tap(title)
            chosen=True
            time.sleep(0.8)
            continue
        if attempt>=2:
            # Prefer stable UI ids and file names. Localized labels are fallbacks
            # for Android versions whose toolbar lacks dedicated ids.
            drawer=next((n for n in nodes if n.get("content-desc") in ("Show roots","Open navigation drawer","عرض الجذور","إظهار الجذور")),None)
            if drawer is None:
                drawer=next((n for n in nodes if n.get("class")=="android.widget.ImageButton" and
                             n.get("clickable")=="true" and min(bounds(n)[0],1152-bounds(n)[2])<36),None)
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
        if any("documentsui" in n.get("package","").lower() for n in observe()):
            break
        time.sleep(0.5)
    else:
        raise AssertionError("Android DocumentsUI not shown")
    adb("shell","input","keyevent",4)
    expect("بانتظار استكمال البيانات","إضافة مرفق للطلب")
    print("CITIZEN_TRACK_FILE_CANCEL_PASS",flush=True)

if __name__=="__main__":
    try:
        run()
    except Exception:
        inspect_screen()
        raise
