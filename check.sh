#!/usr/bin/env bash
set -euo pipefail
pkg=org.abyan.correspondence.compose
case "$(adb get-serialno)" in emulator-*) ;; *) echo "Dedicated emulator required";exit 1;; esac
adb install -g probe.apk
adb shell pm grant "$pkg" android.permission.POST_NOTIFICATIONS
adb shell input keyevent KEYCODE_WAKEUP
adb shell wm dismiss-keyguard
adb shell am start -W -n "$pkg/.Standard" >/dev/null
# Require real, newly received data messages. Only emit known fixture markers.
python3 - <<'PY'
import re, subprocess, time, xml.etree.ElementTree as ET
pkg='org.abyan.correspondence.compose'
def adb(*args,timeout=20):
    return subprocess.check_output(['adb',*map(str,args)],timeout=timeout,stderr=subprocess.DEVNULL).decode('utf-8','replace')
def wait_for(label,ok,seconds=50):
    deadline=time.monotonic()+seconds
    while time.monotonic()<deadline:
        if ok():
            print('PASS '+label,flush=True)
            return
        time.sleep(1.5)
    raise SystemExit('FAIL timeout waiting for '+label)
def log(line,seconds=50):
    def ok():
        values={v.strip() for v in adb('logcat','-d','-v','raw','-s','AbyanProbe:I').splitlines()}
        if any(v.startswith('FAIL ') for v in values):
            raise SystemExit('FAIL app probe reported a failure')
        return line in values
    wait_for(line,ok,seconds)
def active(event):
    pattern=r'\btag='+re.escape(event)+r'(?:\s|,|\)|$)'
    return any('NotificationRecord(' in row and pkg in row and re.search(pattern,row) for row in adb('shell','dumpsys','notification').splitlines())
def focused(activity):
    names=('NewsActivity','.Standard') if activity=='NewsActivity' else (activity,)
    rows=adb('shell','dumpsys','activity','activities').splitlines()
    if any(('ResumedActivity' in r or 'topResumedActivity' in r) and pkg in r and any(name in r for name in names) for r in rows):
        return True
    return any('mCurrentFocus' in r and pkg in r and any(name in r for name in names) for r in adb('shell','dumpsys','window').splitlines())
def tap(priority,event):
    wait_for('active Android notification '+priority,lambda:active(event))
    # Let heads-up UI settle before opening the notification shade.
    time.sleep(5)
    for attempt in range(5):
        adb('shell','cmd','statusbar','expand-notifications')
        time.sleep(2)
        try:
            adb('shell','uiautomator','dump','/sdcard/qa16.xml')
            nodes=ET.fromstring(adb('exec-out','cat','/sdcard/qa16.xml')).iter('node')
            hits=[]
            for n in nodes:
                if n.get('package')!='com.android.systemui':continue
                label=n.get('text','')+' '+n.get('content-desc','')
                if 'لديك مراسلة جديدة أو إحالة' not in label and 'منصة أبين' not in label:continue
                bounds=list(map(int,re.findall(r'\d+',n.get('bounds',''))))
                if len(bounds)!=4:continue
                x,y,r,b=bounds
                if r>x and b>y:hits.append(('مراسلة جديدة' in label,n.get('resource-id','').endswith('/title'),(x+r)//2,(y+b)//2))
            if hits:
                _,_,x,y=max(hits)
                adb('shell','input','tap',x,y)
                print('PASS tapped system notification '+priority,flush=True)
                break
        except (ET.ParseError,subprocess.CalledProcessError,subprocess.TimeoutExpired):
            pass
        adb('shell','cmd','statusbar','collapse')
    else: raise SystemExit('FAIL missing notification shade target '+priority)
    log('OPENED '+priority)
    log('RENDERED '+priority)
    wait_for('StaffActivity focused '+priority,lambda:focused('StaffActivity'))
    wait_for('auto-cancel '+priority,lambda:not active(event))
wait_for('NewsActivity in foreground',lambda:focused('NewsActivity'))
log('SUBSCRIBED',240)
log('RECEIVED normal foreground',330)
log('POSTED normal private_updates')
tap('normal','1')
adb('shell','input','keyevent','HOME')
wait_for('app moved to background',lambda:not focused('StaffActivity') and not focused('NewsActivity'))
time.sleep(2)
print('PASS BACKGROUND_READY',flush=True)
log('RECEIVED urgent background',330)
log('POSTED urgent urgent_updates')
tap('urgent','2')
print('PASS API-triggered FCM events opened both matching fixture details',flush=True)
PY
