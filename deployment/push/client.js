import {initializeApp} from 'firebase/app';
import {getMessaging,getToken,isSupported} from 'firebase/messaging';
const config={apiKey:'AIzaSyAtGw80K0r_bJHM9tCohE2EKBO5g3TbIv8',projectId:'abyan-cd475',messagingSenderId:'979192443264',appId:'1:979192443264:web:2b71a47e7cdad5ef755165'};
const vapidKey='BPqZj_GOZL-VttdZG_lqNGFQINWUfbYaWeMdR5YmE3qqO7BfjA0nwjEjAVKQ6SjCowi4NnvjWL9bDs7qLrQRySc';
const app=initializeApp(config,'abyan-push');
const byId=id=>document.getElementById(id);
const form=document.querySelector('form');
const pages={
  public:{title:'إشعارات أخبار أبين وإعلاناتها',enabled:'إشعارات الأخبار والإعلانات مفعّلة على هذا الجهاز'},
  citizen:{title:'إشعارات طلب المواطن',description:'أدخل بيانات متابعة طلبك ليصلك تنبيه على هذا الجهاز عندما تحدّث الجهة حالته.',example:'يوجد تحديث على طلبك',enabled:'تم تفعيل إشعارات الطلب على هذا الجهاز'},
  staff:{title:'إشعارات المراسلات والإحالات',description:'يصلك تنبيه عند ورود مراسلة أو إحالة إلى حسابك. اضغط على التنبيه لفتح المراسلة.',example:'لديك مراسلة جديدة أو إحالة',enabled:'تم تفعيل إشعارات المراسلات على هذا الجهاز'},
  operations:{title:'إشعارات غرف العمليات',description:'يصلك تنبيه عندما يُسند إليك بلاغ في غرف العمليات.',example:'أُسند إليك بلاغ',enabled:'تم تفعيل إشعارات غرف العمليات على هذا الجهاز'}
};
const requested=new URLSearchParams(location.search).get('channel');
const referrer=document.referrer?new URL(document.referrer):null;
const scope=Object.hasOwn(pages,requested)?requested:
  referrer?.origin===location.origin && referrer.pathname.startsWith('/citizen')?'citizen':'public';
const page=pages[scope], isPublic=scope==='public', isNative=!!window.AbyanMobile;
const cacheKey='abyan-push-confirmed-'+scope;
const blocked='الإشعارات محظورة. افتح إعدادات الموقع بجوار العنوان، واختر «السماح» للإشعارات، ثم ارجع إلى هذه الصفحة.';
const unsupported='إشعارات الويب غير متاحة في هذا المتصفح. افتح البوابة في متصفح يدعم الإشعارات أو في تطبيق أبين.';
let busy=false, active=false, known=false, supported=isNative||'Notification' in window, sequence=0;
try {const saved=isPublic?localStorage.getItem(cacheKey):null;active=saved==='yes';known=saved==='yes'||saved==='no';}catch{}
const note=byId('permission-note'),feedback=byId('feedback'),add=byId('activate'),remove=byId('remove');
document.title=byId('heading').textContent=page.title;
byId('enabled-text').textContent=page.enabled;
if(!isPublic){
  byId('description').textContent=page.description;
  byId('examples').hidden=true;
  byId('headline').textContent=page.example;
  const related=byId('related');related.href='/push/?channel=public';related.textContent='إشعارات الأخبار والإعلانات ←';
}
const fields=byId('citizen-fields');
fields.hidden=fields.disabled=scope!=='citizen';
for(const button of byId('examples').querySelectorAll('button')){
  button.addEventListener('click',()=>{
    for(const choice of byId('examples').querySelectorAll('button'))choice.setAttribute('aria-pressed',String(choice===button));
    byId('headline').textContent=button.dataset.example==='news'?'تربية أبين تتابع مراجعة ملفات مستحقات المعلمين':'فرصة تطوع لدى مؤسسة شباب أبين';
  });
}
function render(){
  const denied=!isNative&&window.Notification?.permission==='denied';
  const displayActive=active&&supported&&!denied&&(isNative||Notification.permission==='granted');
  byId('enabled').hidden=!displayActive;
  add.hidden=(isPublic&&displayActive)||denied||!supported;
  add.disabled=busy||add.hidden;
  if(scope==='citizen')add.textContent=displayActive?'تفعيل الإشعارات لطلب آخر':'تفعيل إشعارات الطلب';
  remove.hidden=!(supported&&!denied&&(displayActive||(!known&&(isNative||(!isPublic&&Notification.permission==='granted')))));
  remove.disabled=busy||remove.hidden;
  remove.textContent=scope==='citizen'?'إيقاف إشعارات جميع طلباتي على هذا الجهاز':'إيقاف إشعارات هذه الفئة';
  note.textContent=!supported?unsupported:denied?blocked:'';
  note.hidden=!note.textContent;
  form.setAttribute('aria-busy',String(busy));
}
function confirmed(value){active=value;known=true;try{if(isPublic)localStorage.setItem(cacheKey,value?'yes':'no');}catch{}}
async function inspect(){
  if(busy||isNative){render();return;}
  const current=++sequence;
  try{
    const available='Notification' in window&&await isSupported();
    if(current!==sequence)return;
    supported=available;render();
    if(!available||Notification.permission!=='granted'||!isPublic)return;
    const reg=await navigator.serviceWorker.getRegistration('/push/');
    if(!reg||!await reg.pushManager.getSubscription()){if(current===sequence){confirmed(false);render();}return;}
    const token=await getToken(getMessaging(app),{vapidKey,serviceWorkerRegistration:reg});
    const response=await fetch('/api/push/subscription/status',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token}),cache:'no-store'});
    if(!response.ok)throw Error();
    const result=await response.json();
    if(current===sequence&&typeof result.subscribed==='boolean'){confirmed(result.subscribed);render();}
  }catch{if(current===sequence){feedback.textContent='تعذّر تحديث حالة الاشتراك. يمكنك إعادة المحاولة عند عودة الاتصال.';}}
}
function mobileToken(remove){
  return new Promise((resolve,reject)=>{
    const bridge=window.AbyanMobile;
    const timer=setTimeout(()=>{bridge.onmessage=null;reject(Error('انتهت مهلة الاتصال بالتطبيق.'));},60000);
    bridge.onmessage=({data})=>{
      clearTimeout(timer);bridge.onmessage=null;
      if(typeof data==='string'&&data.startsWith('token:'))resolve(data.slice(6));
      else reject(Error(data==='denied'?'اسمح للتطبيق بعرض الإشعارات.':'تعذّر تسجيل الجهاز لدى خدمة الإشعارات.'));
    };
    bridge.postMessage(remove?'unsubscribe':'subscribe');
  });
}
form.addEventListener('submit',async e=>{
  e.preventDefault();if(busy)return;
  const deleting=e.submitter?.value==='remove';
  const sessionKey=scope==='staff'?'abyan_gov_token':scope==='operations'?'abyan-operations-session':'';
  busy=true;++sequence;render();
  try{
    const session=sessionKey&&sessionStorage.getItem(sessionKey);
    if(!deleting&&sessionKey&&!session)throw Error('سجّل الدخول إلى المنصة المعنية ثم افتح إعداد الإشعارات من التبويب نفسه.');
    const body={channel:scope};
    if(!deleting&&scope==='citizen'){
      body.reference=form.elements.reference.value.trim().toUpperCase();
      const secret=form.elements.secret.value.trim();
      if(!body.reference||!secret)throw Error('أدخل رقم الطلب وبيانات المتابعة.');
      body[body.reference.startsWith('CIT-')?'code':'phone']=secret;
    }
    feedback.textContent='جارٍ الاتصال بخدمة الإشعارات…';
    if(isNative){body.token=await mobileToken(deleting);}
    else{
      if(!supported)throw Error(unsupported);
      if(!deleting&&Notification.permission!=='granted'){
        const permission=await Notification.requestPermission();
        if(permission!=='granted')throw Error(permission==='denied'?'لم يُفعّل الاشتراك.':'لم يُفعّل الاشتراك. يمكنك المحاولة مجددًا عندما تكون جاهزًا.');
      }
      if(Notification.permission!=='granted')throw Error(blocked);
      const reg=await navigator.serviceWorker.register('/push/worker.js',{scope:'/push/'});
      if(!reg.active)await navigator.serviceWorker.ready;
      body.token=await getToken(getMessaging(app),{vapidKey,serviceWorkerRegistration:reg});
    }
    const response=await fetch('/api/push/subscription',{method:deleting?'DELETE':'POST',headers:{'Content-Type':'application/json',...(session?{Authorization:'Bearer '+session}:{})},body:JSON.stringify(body)});
    if(!response.ok)throw Error(response.status===403?'تعذر التحقق من الحساب أو بيانات متابعة الطلب.':'تعذّر حفظ التغيير. أعد المحاولة.');
    confirmed(!deleting);
    feedback.textContent=deleting?'أُوقفت إشعارات هذه الفئة على هذا الجهاز.':'اكتمل تفعيل الاشتراك.';
    if(scope==='citizen')form.reset();
  }catch(error){feedback.textContent=error instanceof TypeError?'تعذر الاتصال. تحقّق من الشبكة وأعد المحاولة.':error.message;}
  finally{busy=false;render();}
});
render();void inspect();
window.addEventListener('focus',()=>void inspect());
window.addEventListener('storage',e=>{if(e.key===cacheKey){active=e.newValue==='yes';known=e.newValue!==null;render();}});
