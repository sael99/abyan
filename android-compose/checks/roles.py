"""Run from repository root in an isolated CI checkout. See extended.py for safety guards."""
import subprocess
import sys
import time
from pathlib import Path
import extended as ui

ui.PACKAGE = "org.abyan.correspondence.compose.rolestest"
ui.KOTLIN = r"""
    RolesFixture.request(path, token, method, body)
}

private object RolesFixture {
    private val directory = JSONArray()
    private val accounts = JSONArray()
    private var current = ""
    private var delegated = false
    private var publishing = false
    private val target = account("qa","موظف تجريبي","clerk","health")
    private val admin = account("admin","مسؤول تجريبي","manager","portal").put("canManageAccounts",true).put("canDelegatePublishing",true)
    private val manager = account("manager","مدير تجريبي","manager","health")
    private fun account(id:String,name:String,role:String,office:String) = JSONObject()
        .put("uid",id).put("displayName",name).put("role",role).put("officeId",office)
        .put("email",id+"@example.invalid").put("isActive",true)
    private fun office(id:String,name:String,category:String) = JSONObject().put("id",id)
        .put("nameAr",name).put("kind","office").put("category",category).put("isActive",true)
    init {
        directory.put(office("portal","البوابة التجريبية","executive"))
        directory.put(office("health","الصحة التجريبية","executive"))
        directory.put(office("district","المديرية التجريبية","directorate"))
        accounts.put(admin).put(target)
    }
    private fun trace(event:String) { android.util.Log.i("AbyanRoles",event) }
    @Synchronized fun request(path:String,token:String,method:String,body:JSONObject?):JSONObject {
        val route = path.substringBefore('?')
        val data = body ?: JSONObject()
        val out = JSONObject()
        when(route) {
            "/api/offices" -> return out.put("offices",JSONArray(directory.toString()))
            "/api/public-settings" -> return out
            "/api/healthz" -> return out.put("authentication","postgres").put("demoMode",false)
            "/api/auth/login" -> {
                check(method=="POST" && current.isEmpty() && data.getString("role")=="manager")
                check(data.getString("password")=="FixtureOnly42")
                current = when(data.getString("officeId")) {
                    "portal" -> "admin"
                    "health" -> "manager"
                    else -> error("Invalid synthetic office")
                }
                trace("LOGIN "+current)
                return out.put("token",current)
            }
        }
        check(token.isNotBlank() && token==current)
        when(route){
            "/api/auth/me" -> return out.put("user",if(current=="admin") admin else manager)
            "/api/auth/logout" -> {check(method=="POST"); trace("LOGOUT "+current); current=""; return out}
            "/api/approval-delegation" -> {
                check(current=="manager")
                if(method=="PUT"){
                    check(data.has("delegateUid"))
                    if(data.isNull("delegateUid")){
                        check(delegated)
                        delegated=false
                        trace("REVOKED")
                    } else {
                        check(!delegated && data.getString("delegateUid")=="qa" && data.getString("expiresAt")=="2099-12-30T20:59:59.999Z")
                        delegated=true
                        trace("DELEGATED")
                    }
                }
                if(delegated)out.put("active",JSONObject().put("delegateName","موظف تجريبي").put("delegateUid","qa").put("expiresAt","2099-12-30T20:59:59.999Z"))
                return out.put("candidates",JSONArray().put(JSONObject().put("uid","qa").put("displayName","موظف تجريبي")))
            }
        }
        check(current=="admin")
        when(route){
            "/api/admin/office-directory" -> return out.put("offices",JSONArray(directory.toString()))
            "/api/admin/accounts" -> {
                if(method=="PUT"){
                    check(data.getString("uid")=="qa" && data.getString("reason")=="RoleReview")
                    check(data.getString("officeId")=="health" && data.getString("role")=="reader" && !data.getBoolean("isActive"))
                    target.put("role","reader").put("isActive",false)
                    trace("DISABLED")
                }
                return out.put("accounts",JSONArray(accounts.toString()))
            }
            "/api/admin/accounts/qa/password" -> {
                check(method=="PUT" && data.getString("reason")=="FixtureReason" && data.getString("password")=="SyntheticPass16")
                check(!data.has("confirmation") && !data.has("currentPassword"))
                trace("RESET")
                return out
            }
            "/api/admin/accounts/qa/publishing" -> {
                check(method=="PUT" && data.getBoolean("enabled")!=publishing)
                publishing=!publishing
                target.put("canPublishBulletins",publishing)
                trace("PUBLISH "+publishing)
                return out.put("enabled",publishing)
            }
            "/api/admin/offices" -> {
                check(method=="PUT" && data.getBoolean("isActive") && data.getString("reason")=="OfficeReview")
                val kind=data.getString("kind")
                val name=data.getString("nameAr")
                if(kind=="office"){
                    check(name=="Office16" && data.getString("code")=="OFF16")
                }else{
                    check(kind=="branch" && name=="Branch16" && data.getString("code")=="BR16")
                    check(data.getString("parentOfficeId")=="Office16" && data.getString("districtId")=="district")
                }
                directory.put(JSONObject(data.toString()).put("id",name))
                trace("CREATED "+kind)
                return out
            }
        }
        throw StaffError(404,"Unknown isolated test route")
    }
}
"""


def shot(name):
    folder = Path("roles-screens")
    folder.mkdir(exist_ok=True)
    (folder / (name+".png")).write_bytes(subprocess.check_output(["adb","exec-out","screencap","-p"], timeout=20))


def trace():
    return ui.adb("logcat","-d","-s","AbyanRoles:I")


def expect(event):
    for _ in range(15):
        if event in trace():
            print("PASS:",event,flush=True)
            return
        time.sleep(0.35)
    raise AssertionError("Missing state transition: "+event)


def choose(current, choice):
    ui.click(current,1)
    ui.click(choice,1)


def edit_target():
    choose("إضافة سجل جديد","موظف تجريبي · qa@example.invalid")
    ui.find("إعادة تعيين كلمة المرور",scroll=1)


def home():
    ui.click("رجوع")
    ui.find("مسؤول تجريبي",scroll=-1)


def office(kind):
    if kind=="branch":
        choose("مكتب","فرع")
        choose("المكتب الرئيسي","Office16")
        choose("المديرية","المديرية التجريبية")
    ui.fill(0,"Office16" if kind=="office" else "Branch16")
    ui.fill(1,"OFF16" if kind=="office" else "BR16")
    ui.fill(2,"OfficeReview")
    ui.click("حفظ",1)
    expect("CREATED "+kind)
    ui.find("تم الحفظ",scroll=-1)


def run():
    info=ui.adb("shell","dumpsys","package",ui.PACKAGE)
    assert ui.PACKAGE in info and "android.permission.INTERNET" not in info
    assert ui.adb("shell","getprop","ro.kernel.qemu")=="1", "Emulator required"
    ui.adb("shell","settings","put","secure","show_ime_with_hard_keyboard","0")
    ui.adb("shell","wm","size","1080x3000")
    ui.adb("shell","wm","density",300)
    ui.adb("logcat","-c")
    ui.adb("shell","am","start","-n",ui.PACKAGE+"/.Standard")
    # Delegate first so that the clerk is still active at the time of the grant.
    ui.login("الصحة التجريبية",True,"مدير تجريبي")
    ui.click("تفويض الاعتماد",1)
    choose("اختر موظفًا من مكتبك","موظف تجريبي")
    ui.fill(0,"2000-01-01")
    ui.find("أدخل تاريخ اليوم أو يومًا لاحقًا بصيغة YYYY-MM-DD.",scroll=1)
    ui.click("حفظ التفويض",1)
    assert "DELEGATED" not in trace()
    shot("01-expired")
    print("PASS: expired date blocked",flush=True)
    ui.click("رجوع")
    ui.find("مدير تجريبي")
    ui.click("تفويض الاعتماد",1)
    choose("اختر موظفًا من مكتبك","موظف تجريبي")
    ui.fill(0,"2099-12-30")
    ui.click("حفظ التفويض",1)
    expect("DELEGATED")
    ui.find("المفوّض الحالي · موظف تجريبي · حتى 2099-12-30",scroll=1)
    shot("02-delegated")
    ui.click("إلغاء التفويض")
    expect("REVOKED")
    ui.click("تسجيل الخروج")
    expect("LOGOUT manager")
    ui.login("البوابة التجريبية",True,"مسؤول تجريبي")
    ui.click("إدارة الحسابات",1)
    choose("إضافة سجل جديد","مسؤول تجريبي · admin@example.invalid")
    ui.find("حساب مسؤول البوابة محمي.")
    print("PASS: protected operator",flush=True)
    shot("03-self")
    choose("مسؤول تجريبي · admin@example.invalid","موظف تجريبي · qa@example.invalid")
    ui.find("إعادة تعيين كلمة المرور")
    ui.fill(1,"FixtureReason")
    ui.fill(2,"SyntheticPass16")
    ui.fill(3,"SyntheticPass")
    ui.find("كلمتا المرور غير متطابقتين.")
    ui.click("حفظ كلمة المرور وإنهاء جلسات الحساب",1)
    assert "RESET" not in trace()
    print("PASS: mismatch blocked",flush=True)
    shot("04-mismatch")
    # Re-open the target to verify fresh fields, without editing concealed text.
    home()
    ui.click("إدارة الحسابات",1)
    edit_target()
    ui.fill(1,"FixtureReason")
    ui.fill(2,"SyntheticPass16")
    ui.fill(3,"SyntheticPass16")
    ui.click("حفظ كلمة المرور وإنهاء جلسات الحساب",1)
    expect("RESET")
    ui.find("تم الحفظ",scroll=-1)
    edit_target()
    ui.click("منح صلاحية نشر الأخبار والإعلانات",1)
    expect("PUBLISH true")
    edit_target()
    ui.click("سحب صلاحية نشر الأخبار والإعلانات",1)
    expect("PUBLISH false")
    edit_target()
    choose("موظف مراسلات","مطّلع")
    choose("نشط","معطّل")
    ui.fill(0,"RoleReview")
    ui.click("حفظ",1)
    expect("DISABLED")
    edit_target()
    ui.find("مطّلع")
    ui.find("معطّل")
    shot("05-disabled")
    home()
    ui.click("إدارة المكاتب والفروع",1)
    ui.find("اسم المكتب أو الفرع")
    office("office")
    office("branch")
    choose("إضافة سجل جديد","Branch16")
    ui.find("Office16")
    ui.find("المديرية التجريبية")
    shot("06-branch")
    ui.click("تسجيل الخروج")
    expect("LOGOUT admin")
    ui.find("المكتب",scroll=1)
    print("PASS: isolated roles journey complete",flush=True)


if __name__=="__main__":
    if sys.argv[1:]==["--prepare"]:
        ui.prepare()
    elif not sys.argv[1:]:
        try:
            run()
        except Exception:
            shot("failure")
            print(trace(),flush=True)
            raise
    else:
        raise SystemExit("use --prepare for an isolated checkout or no arguments on a fixture emulator")
