"""Optional second UI pass against the same disposable offline citizen fixture."""
from submission import PACKAGE, adb, bounds, click, expect, fill, find, inspect_screen, launch, observe, tap, time

def check_row(label):
    row=find(label)
    _,top,_,bottom=bounds(row)
    choices=[n for n in observe() if n.get("package")==PACKAGE and n.get("checkable")=="true"
             and top<bounds(n)[3] and bottom>bounds(n)[1]]
    assert len(choices)==1, label
    tap(choices[0])

def more():
    assert "package:" in adb("shell","pm","path",PACKAGE)
    assert "android.permission.INTERNET" not in adb("shell","dumpsys","package",PACKAGE)
    adb("shell","wm","size","1152x2880")
    adb("shell","wm","density","240")
    adb("shell","settings","put","secure","show_ime_with_hard_keyboard","0")
    adb("shell","pm","clear",PACKAGE)
    launch()
    click("متابعة طلب سابق")
    expect("متابعة طلب")
    fill(0,"CIT00016")
    click("عرض حالة الطلب")
    expect("أدخل رقم الطلب وبيانات المتابعة.","CIT00016")
    click("رجوع")
    expect("تقديم طلب أو شكوى")
    click("المديرية · اختياري")
    click("مديرية الاختبار")
    click("المديرية · مديرية الاختبار")
    click("اختياري")
    click("الجهة المقترحة · اختياري")
    click("جهة الاختبار")
    click("الجهة المقترحة · جهة الاختبار")
    click("اختياري")
    expect("المديرية · اختياري","الجهة المقترحة · اختياري")
    fill(0,"Restricted16")
    fill(1,"Protected16")
    fill(2,"770000016")
    check_row("الموافقة على محاكاة الرسائل النصية فقط")
    check_row("طلب مراجعة مقيدة لشكوى حساسة")
    click("مراجعة الطلب")
    expect("اختر الجهة المشكو منها للحماية المقيدة.")
    click("الجهة المشكو منها · اختر")
    click("جهة الاختبار")
    fill(3,"Hide16")
    click("إحداثيات الموقع (اختياري)")
    fill(4,"12")
    fill(5,"45")
    fill(6,"6")
    expect("12","45","6")
    click("مراجعة الطلب")
    expect("مراجعة الطلب قبل الإرسال","شكوى ذات مراجعة مقيدة","الجهة المشكو منها · جهة الاختبار",
           "بيانات الحجب · Hide16","الموقع · 12، 45","محاكاة الرسائل مفعّلة، لا تُرسل رسائل فعلية.")
    adb("shell","input","keyevent",4)
    expect("تقديم طلب أو شكوى","Restricted16")
    click("رجوع")
    time.sleep(1)
    screen=observe()
    assert screen and all(n.get("package")!=PACKAGE for n in screen)
    print("CITIZEN_EXTRA_PASS")

if __name__=="__main__":
    try:
        more()
    except Exception:
        inspect_screen()
        raise
