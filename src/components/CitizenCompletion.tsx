import {useEffect,useState} from 'react';
import {citizenApi,citizenButton,citizenField,citizenDate} from '../../shared/citizenUi';
import {citizenKinds,citizenCategories,type CitizenPolicy,type CitizenFile} from '../../shared/citizen';
import {downloadCitizenFile} from '../../shared/citizenDraft';

export function CitizenPolicyEditor({token}:{token:string}){
 const [policy,setPolicy]=useState<CitizenPolicy>(),[basis,setBasis]=useState('trial'),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{citizenApi<CitizenPolicy>('/requests/settings/policy',{headers:{Authorization:'Bearer '+token}}).then(p=>{setPolicy(p);setBasis(p.basis??'trial');}).catch(e=>setMessage(e.message));},[token]);
 return <details className="rounded border p-3"><summary className="font-bold">مهل المعالجة حسب الفئة واعتمادها</summary><p className="my-2">تُطبّق مهلة الفئة أولاً، ثم النوع، ثم المهلة العامة. التعديلات لا تغير مواعيد الطلبات القائمة. الاعتماد يسجّل مرجع قرار إداري صادر؛ لا تُعتمد المهل تلقائياً.</p>{policy&&<form className="space-y-3" onSubmit={async e=>{e.preventDefault();setBusy(true);const f=new FormData(e.currentTarget);try{const p=await citizenApi<CitizenPolicy>('/requests/settings/policy',{method:'PUT',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({processingDays:Number(f.get('processingDays')),confirmationDays:Number(f.get('confirmationDays')),warningHours:Number(f.get('warningHours')),processingByKind:Object.fromEntries(Object.keys(citizenKinds).map(k=>[k,Number(f.get('kind_'+k))])),processingByCategory:Object.fromEntries(Object.keys(citizenCategories).filter(k=>f.get('category_'+k)).map(k=>[k,Number(f.get('category_'+k))])),basis,approvalReference:f.get('approvalReference')??'',reason:f.get('reason')})});setPolicy(p);setMessage('حُفظت المهل وسُجلت حالة الاعتماد وسبب التغيير.');}catch(e){setMessage((e as Error).message);}finally{setBusy(false);}}}>
 <div className="grid gap-3 sm:grid-cols-2">{([['processingDays','المهلة العامة بالأيام',90],['confirmationDays','مهلة تأكيد الحل بالأيام',30],['warningHours','التنبيه قبل الموعد بالساعات',2160]] as const).map(([key,label,max])=><label key={key}>{label}<input type="number" min="1" max={max} name={key} defaultValue={policy[key]} required className={citizenField}/></label>)}{Object.entries(citizenKinds).map(([k,label])=><label key={k}>مهلة {label} بالأيام<input name={'kind_'+k} type="number" min="1" max="90" required defaultValue={policy.processingByKind?.[k as keyof typeof citizenKinds]??policy.processingDays} className={citizenField}/></label>)}</div>
 <fieldset className="grid gap-3 sm:grid-cols-2"><legend className="font-bold">الفئات التفصيلية — اتركها فارغة لاستخدام مهلة النوع</legend>{Object.entries(citizenCategories).map(([k,label])=><label key={k}>{label}<input type="number" min="1" max="90" name={'category_'+k} defaultValue={policy.processingByCategory?.[k as keyof typeof citizenCategories]??''} className={citizenField}/></label>)}</fieldset>
 <label className="block">حالة المهل<select className={citizenField} value={basis} onChange={e=>setBasis(e.target.value)}><option value="trial">غير معتمدة</option><option value="approved">معتمدة بقرار إداري</option></select></label>{basis==='approved'&&<label className="block">مرجع قرار الاعتماد<input required name="approvalReference" maxLength={200} defaultValue={policy.approvalReference} className={citizenField}/></label>}{policy.approvedAt&&<p>آخر اعتماد مسجل: {citizenDate(policy.approvedAt)} · {policy.approvalReference}</p>}<label className="block">سبب التعديل<input required maxLength={1000} name="reason" className={citizenField}/></label><button className={citizenButton} disabled={busy}>حفظ المهل وحالة الاعتماد</button></form>}<p role="status">{message}</p></details>;
}
export function CitizenMessageMonitor({token}:{token:string}){
 const [data,setData]=useState<{counts:Record<string,number>;deliveries:{maskedRecipient:string;message:string;at:string}[]}>(),[error,setError]=useState('');
 useEffect(()=>{let active=true;const load=()=>fetch('/api/admin/citizen-reviewers/messages',{headers:{Authorization:'Bearer '+token}}).then(async r=>{const d=await r.json();if(!r.ok)throw Error(d.error);if(active)setData(d);}).catch(e=>{if(active)setError(e.message);});void load();const timer=setInterval(load,15000);return()=>{active=false;clearInterval(timer);};},[token]);
 return <details className="rounded border p-3"><summary className="font-bold">إشعارات المواطن — سجل محاكاة SMS</summary><p>محاكاة محلية فقط؛ لا تُرسل رسائل إلى أرقام حقيقية. تُعاد المحاولة تلقائياً حتى ثلاث محاولات. نص الإشعار عام، ورقم الجوال محفوظ مشفراً.</p>{data&&<><div className="flex flex-wrap gap-3">{Object.entries(data.counts).map(([status,count])=><p key={status}>{{pending:'بانتظار المحاكاة',processing:'جارٍ التنفيذ',retry:'بانتظار إعادة المحاولة',simulated:'نجحت المحاكاة',failed:'فشلت المحاكاة'}[status]??status}: {count}</p>)}</div><ul>{data.deliveries.map((d,i)=><li key={i} className="border-t py-2">{citizenDate(d.at)} · <bdi>{d.maskedRecipient}</bdi><p>{d.message}</p></li>)}</ul></>}{error&&<p role="alert">{error}</p>}</details>;
}
type Mask={page:number;x:number;y:number;width:number;height:number};
export function CitizenPrivateFile({file,reference,token}:{file:CitizenFile;reference:string;token:string}){
 const [masks,setMasks]=useState<Mask[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[preview,setPreview]=useState('');
 useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview);},[preview]);
 const base='/api/citizen/requests/'+reference+'/files/'+file.id;
 const [savedMasks,setSavedMasks]=useState(masks);
 const edited=masks!==savedMasks;
 function updateMasks(next:Mask[]) {
   if(busy)return;
   setPreview('');
   setError('');
   setMasks(next);
 }
 async function loadPreview(create:boolean) {
   if(busy||(!create&&edited))return;
   setBusy(true);
   setError('');
   setPreview('');
   try {
     const auth={Authorization:'Bearer '+token};
     const response=await fetch(base+'/redacted',create
       ? {method:'POST',headers:{...auth,'Content-Type':'application/json'},body:JSON.stringify({masks})}
       : {headers:auth});
     if(!response.ok)throw Error((await response.json()).error);
     const url=URL.createObjectURL(await response.blob());
     if(create)setSavedMasks(masks);
     setPreview(url);
   }catch(e){setError((e as Error).message);}
   finally{setBusy(false);}
 }
 return <details className="rounded border p-3"><summary className="break-words font-bold">{file.name} — مرفق مقيد</summary><p className="text-sm">قد يفوت الحجب الآلي بعض الأسماء والأرقام وعناوين البريد الإلكتروني. حدّد مناطق الحجب يدويًا عند الحاجة. يبقى الأصل محفوظًا منفصلًا.</p>
 <form className="my-3 space-y-2" onSubmit={e=>{e.preventDefault();if(busy||masks.length>=50)return;const f=new FormData(e.currentTarget);const m={page:Number(f.get('page')),x:Number(f.get('x'))/100,y:Number(f.get('y'))/100,width:Number(f.get('width'))/100,height:Number(f.get('height'))/100};if(m.x+m.width>1||m.y+m.height>1){setError('منطقة الحجب تتجاوز حدود الصفحة.');return;}updateMasks([...masks,m]);}}><div className="grid grid-cols-2 gap-2 sm:grid-cols-5">{[['page','الصفحة',1,10],['x','من اليسار %',0,100],['y','من الأعلى %',0,100],['width','العرض %',1,100],['height','الارتفاع %',1,100]].map(([key,label,min,max])=><label key={key}>{label}<input name={String(key)} disabled={busy} type="number" min={min} max={max} defaultValue={min} required className={citizenField}/></label>)}</div><button type="submit" className="underline" disabled={busy||masks.length>=50}>إضافة منطقة حجب</button></form>
 <ul>{masks.map((m,i)=><li key={i}>صفحة {m.page} · موضع {Math.round(m.x*100)}%، {Math.round(m.y*100)}% · حجم {Math.round(m.width*100)}% × {Math.round(m.height*100)}% <button className="underline" disabled={busy} onClick={()=>updateMasks(masks.filter((_,n)=>n!==i))}>إزالة المنطقة</button></li>)}</ul>
 {edited&&<div role="status" className="my-2 rounded border border-amber-400 bg-amber-50 p-2 text-amber-950">
   تغيّرت مناطق الحجب. أنشئ نسخة جديدة وراجعها قبل التنزيل.
   <button type="button" className="mr-3 underline" disabled={busy} onClick={()=>updateMasks(savedMasks)}>التراجع عن تغييرات الحجب</button>
 </div>}
 <button type="button" className={citizenButton} disabled={busy} onClick={()=>loadPreview(true)}>{busy?'جارٍ تجهيز نسخة محجوبة…':'إنشاء ومعاينة نسخة محجوبة'}</button>
 <button type="button" className="mr-3 underline" disabled={busy||edited} onClick={()=>loadPreview(false)}>فتح النسخة المنقحة المحفوظة</button>
 {preview&&<div className="my-3">{file.mimeType==='application/pdf'?<iframe title="معاينة النسخة المحجوبة" src={preview} className="h-96 w-full"/>:<img src={preview} alt="نسخة المرفق بعد الحجب، راجع مناطق الإخفاء قبل الاستخدام" className="max-w-full"/>}<p className="my-2 rounded border border-amber-300 bg-amber-50 p-2 text-sm text-amber-950">قد يُبقي الحجب الآلي أسماءً أو أرقامًا ظاهرة، خصوصًا الأرقام المكتوبة مثل ١٢٣٤. راجع كل صفحة قبل مشاركة النسخة واحجب ما تبقّى يدويًا.</p><a className="underline" href={preview} download={'redacted.'+(file.mimeType==='application/pdf'?'pdf':'jpg')}>تنزيل النسخة المحجوبة</a></div>}
 <form className="mt-4 space-y-2" onSubmit={async e=>{e.preventDefault();setBusy(true);try{await downloadCitizenFile(base+'/original',{reason:new FormData(e.currentTarget).get('reason')},file.name,token);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}}><label className="block">سبب الحاجة إلى الأصل غير المحجوب<input name="reason" required maxLength={500} className={citizenField}/></label><button className="underline" disabled={busy}>تنزيل الأصل وتسجيل سبب الاطلاع</button></form>{error&&<p role="alert">{error}</p>}</details>;
}
