import {initializeApp} from 'firebase/app';
import {getMessaging,getToken,isSupported} from 'firebase/messaging';
const config={apiKey:'AIzaSyAtGw80K0r_bJHM9tCohE2EKBO5g3TbIv8',projectId:'abyan-cd475',messagingSenderId:'979192443264',appId:'1:979192443264:web:2b71a47e7cdad5ef755165'};
const vapidKey='BPqZj_GOZL-VttdZG_lqNGFQINWUfbYaWeMdR5YmE3qqO7BfjA0nwjEjAVKQ6SjCowi4NnvjWL9bDs7qLrQRySc';
const app=initializeApp(config,'abyan-push');
const form=document.querySelector('form'),status=document.querySelector('[role=status]'),channel=form.elements.channel;
const channels=['public','staff','citizen','operations'];
const referringPage=document.referrer ? new URL(document.referrer) : null;
const initial=referringPage?.origin===location.origin && referringPage.pathname.startsWith('/citizen') ? 'citizen' : new URLSearchParams(location.search).get('channel');
if(channels.includes(initial))channel.value=initial;
function render(){document.querySelector('fieldset').hidden=channel.value!=='citizen'}
render();channel.onchange=render;
form.onsubmit=async e=>{
 e.preventDefault();
 const remove=e.submitter.value==='remove',scope=channel.value;
 const sessionKey=scope==='staff'?'abyan_gov_token':scope==='operations'?'abyan-operations-session':'';
 const session=sessionKey&&sessionStorage.getItem(sessionKey);
 const body={channel:scope};
 const buttons=form.querySelectorAll('button');buttons.forEach(b=>b.disabled=true);
 status.textContent='جارٍ الاتصال بخدمة الإشعارات…';
 try{
 if(!remove&&sessionKey&&!session)throw Error('سجّل الدخول إلى المنصة المعنية ثم افتح إعداد الإشعارات من التبويب نفسه.');
 if(!remove&&scope==='citizen'){
 body.reference=form.elements.reference.value.trim().toUpperCase();
 const secret=form.elements.secret.value.trim();if(!body.reference||!secret)throw Error('أدخل رقم الطلب وبيانات المتابعة.');
 body[body.reference.startsWith('CIT-')?'code':'phone']=secret;
 }
 if(window.AbyanMobile){
   body.token=await new Promise((resolve,reject)=>{
     const bridge=window.AbyanMobile;
     const timer=setTimeout(()=>{bridge.onmessage=null;reject(Error('انتهت مهلة الاتصال بالتطبيق.'));},60000);
     bridge.onmessage=({data})=>{
       clearTimeout(timer);bridge.onmessage=null;
       if(data.startsWith('token:'))resolve(data.slice(6));
       else reject(Error(data==='denied'?'اسمح للتطبيق بعرض الإشعارات.':'تعذّر تسجيل الجهاز لدى Firebase.'));
     };
     bridge.postMessage(remove?'unsubscribe':'subscribe');
   });
 }else{
 if(!('Notification' in window)||!await isSupported())throw Error('هذا المتصفح لا يدعم إشعارات الويب.');
 if(await Notification.requestPermission()!=='granted')throw Error('اسمح بالإشعارات لهذا الموقع من إعدادات المتصفح.');
 const reg=await navigator.serviceWorker.register('/push/worker.js',{scope:'/push/'});
 if(!reg.active)await navigator.serviceWorker.ready;
 body.token=await getToken(getMessaging(app),{vapidKey,serviceWorkerRegistration:reg});
 }
 const r=await fetch('/api/push/subscription',{method:remove?'DELETE':'POST',headers:{'Content-Type':'application/json',...(session?{Authorization:'Bearer '+session}:{})},body:JSON.stringify(body)});
 if(!r.ok)throw Error(r.status===403?'تعذر التحقق من الحساب أو بيانات متابعة الطلب.':'تعذر حفظ الاشتراك. أعد المحاولة.');
 status.textContent=remove?'أُلغيت إشعارات هذه الفئة على هذا المتصفح.':'تم الاشتراك في الإشعارات على هذا المتصفح.';
 }catch(err){status.textContent=err.message}finally{buttons.forEach(b=>b.disabled=false)}
};
