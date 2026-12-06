import {ArticleImages} from '../components/ArticleImages';
import type {ArticleImage} from '../../shared/portalContent';
import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../context/AuthContext';
import type { Office } from '../types';
import type { PortalContent, PortalArticle, PortalService, OfficeProfile, PublicationStatus } from '../../shared/portalContent';

type Section = 'articles' | 'services' | 'offices';
const statuses: Record<PublicationStatus,string> = { draft:'مسودة',published:'منشور',archived:'مؤرشف' };
const field='block w-full rounded-lg border border-slate-300 bg-white p-2';
const label='grid gap-1 text-sm font-semibold';
const split=(value: FormDataEntryValue|undefined)=>String(value??'').split('\n').map(line=>line.trim()).filter(Boolean);
export function ContentAdminPage({offices}:{offices:Office[]}) {
  const {token}=useAuth();
  const [content,setContent]=useState<PortalContent>();
  const [section,setSection]=useState<Section>('services');
  const [selected,setSelected]=useState('');
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [uploading,setUploading]=useState(false);
  const [images,setImages]=useState<ArticleImage[]>([]);
  const [kind,setKind]=useState<PortalArticle['kind']>('news');
  const [preview,setPreview]=useState<Record<string,FormDataEntryValue>>();
  const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
  async function load(){const response=await fetch('/api/admin/content',{headers});const data=await response.json();if(!response.ok)throw new Error(data.error);setContent(data);}
  useEffect(()=>{void load().catch(error=>setMessage(error.message));},[token]);
  const article=content?.articles.find(item=>item.id===selected);
  useEffect(()=>{setImages(article?.images??[]);setKind(article?.kind??'news');},[selected,article?.revision,section]);
  const service=content?.services.find(item=>item.id===selected);
  const officeProfile=content?.officeProfiles.find(item=>item.id===selected);
  const current=section==='articles'?article:section==='services'?service:officeProfile;
  const entries=section==='articles'?content?.articles.map(item=>({id:item.id,title:item.title,status:item.status})):
    section==='services'?content?.services.map(item=>({id:item.id,title:item.title,status:item.status})):
    offices.map(item=>({id:item.id,title:item.nameAr,status:content?.officeProfiles.find(p=>p.id===item.id)?.status??'draft' as PublicationStatus}));
  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(uploading)return;const values=Object.fromEntries(new FormData(event.currentTarget));
    const body:Record<string,unknown>={...values,...(selected?{id:selected}:{}),revision:current?.revision??0};
    if(section==='articles'){body.body=split(values.body);body.images=images;}
    if(section==='services'){body.requirements=split(values.requirements);body.steps=split(values.steps);if(service?.id==='complaints')body.officeId=service.officeId;}
    setBusy(true);setMessage('');
    try {const response=await fetch('/api/admin/content/'+section,{method:'PUT',headers,body:JSON.stringify(body)});const result=await response.json();if(!response.ok)throw new Error(result.error);await load();setSelected(result.id);setPreview(undefined);setMessage(values.status==='published'?'تم الحفظ والنشر في البوابة العامة.':'تم حفظ المحتوى؛ لا يظهر للجمهور بهذه الحالة.');}
    catch(error){setMessage((error as Error).message);}finally{setBusy(false);}
  }
  function switchSection(next:Section){setSection(next);setSelected('');setPreview(undefined);setMessage('');}
  return <section dir="rtl" className="mx-auto max-w-5xl space-y-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-7">
    <header className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="text-xl font-bold">إدارة محتوى البوابة</h1><p className="mt-2 text-sm text-slate-600">الأخبار والإعلانات وبطاقات الخدمات ومعلومات الجهات. المحتوى المنشور فقط يظهر للجمهور.</p></div><a href="/" target="_blank" rel="noreferrer" className="text-sm font-bold text-emerald-800 underline">فتح البوابة العامة</a></header>
    <nav aria-label="أقسام إدارة المحتوى" className="flex flex-wrap gap-2">{([['services','معلومات الخدمات'],['offices','معلومات المكاتب']] as const).map(([id,title])=><button type="button" key={id} disabled={busy||uploading} aria-pressed={section===id} onClick={()=>switchSection(id)} className={'rounded-lg border px-4 py-2 text-sm '+(section===id?'bg-emerald-800 text-white':'bg-white text-slate-700')}>{title}</button>)}</nav>
    {message&&<p role="status" className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">{message}</p>}
    {!content?<button onClick={()=>void load().catch(error=>setMessage(error.message))}>إعادة تحميل المحتوى</button>:<>
    <div className="flex flex-wrap items-end gap-3"><label className={label+' flex-1'}>{section==='articles'?'المقال أو الإعلان':section==='services'?'الخدمة':'المكتب'}<select className={field} disabled={busy} value={selected} onChange={event=>{setSelected(event.target.value);setPreview(undefined);setMessage('');}}><option value="">{section==='articles'?'إضافة خبر أو إعلان جديد':'اختر عنصراً للتعديل'}</option>{entries?.map(item=><option key={item.id} value={item.id}>{item.title} — {statuses[item.status]}</option>)}</select></label><button type="button" disabled={busy} className="rounded-lg border px-4 py-2" onClick={()=>{setPreview(undefined);void load().then(()=>setMessage('تم تحميل آخر نسخة محفوظة.')).catch(error=>setMessage(error.message));}}>إعادة تحميل النسخة المحفوظة</button></div>
    {(section==='articles'||selected)&&<form key={section+selected+(current?.revision??0)} onSubmit={save} className="grid gap-4 sm:grid-cols-2">
      {section==='articles'&&<>
        <label className={label}>نوع المحتوى<select name="kind" className={field} value={kind} onChange={e=>setKind(e.target.value as PortalArticle['kind'])}><option value="news">خبر</option><option value="announcement">إعلان</option><option value="guide">دليل إرشادي</option></select></label>
        <label className={label}>التصنيف<input name="category" required maxLength={80} className={field} defaultValue={article?.category??'أخبار المحافظة'}/></label>
        {kind==='announcement'&&<>
          <label className={label}>الجهة المعلنة (اختياري)<input name="issuer" maxLength={180} className={field} defaultValue={article?.issuer??''}/></label>
          <label className={label}>الموعد النهائي (اختياري)<input name="deadline" type="date" className={field} defaultValue={article?.deadline??''}/><span className="font-normal text-slate-600">حتى نهاية هذا اليوم بتوقيت أبين. يبقى الإعلان المنتهي متاحاً في قائمة الإعلانات.</span></label>
        </>}
        <label className={label+' sm:col-span-2'}>العنوان<input name="title" required maxLength={180} className={field} defaultValue={article?.title}/></label>
        <label className={label+' sm:col-span-2'}>الملخص<textarea name="summary" required rows={3} maxLength={500} className={field} defaultValue={article?.summary}/></label>
        <label className={label+' sm:col-span-2'}>نص المحتوى — كل فقرة في سطر<textarea name="body" required rows={9} maxLength={120000} className={field} defaultValue={article?.body.join('\n')}/></label>
      </>}
      {section==='articles'&&<ArticleImages images={images} onChange={setImages} token={token} disabled={busy||uploading} onBusy={setUploading}/>}
      {section==='services'&&service&&<>
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 sm:col-span-2">تعديل المعلومات لا يفعّل خدمة جديدة ولا يغيّر مسارها التنفيذي. {service.active?'الشكاوى مرتبطة بمسار مكتب المحافظ.':'التقديم لهذه الخدمة يبقى غير متاح حتى تنفيذ مسارها.'}</p>
        <label className={label}>اسم الخدمة<input name="title" required maxLength={180} className={field} defaultValue={service.title}/></label>
        <label className={label}>التصنيف<input name="category" required maxLength={80} className={field} defaultValue={service.category}/></label>
        <label className={label}>الجهة المسؤولة<select name="officeId" className={field} disabled={service.id==='complaints'} defaultValue={service.officeId}><option value="">قيد اعتماد الجهة</option>{offices.map(office=><option key={office.id} value={office.id}>{office.nameAr}</option>)}</select></label>
        <label className={label}>المستفيدون<input name="audience" required maxLength={200} className={field} defaultValue={service.audience}/></label>
        <label className={label+' sm:col-span-2'}>وصف الخدمة<textarea name="description" required maxLength={3000} rows={3} className={field} defaultValue={service.description}/></label>
        <label className={label}>المتطلبات — كل متطلب في سطر<textarea name="requirements" rows={5} maxLength={20000} className={field} defaultValue={service.requirements.join('\n')}/></label>
        <label className={label}>خطوات الخدمة — كل خطوة في سطر<textarea name="steps" rows={5} maxLength={20000} className={field} defaultValue={service.steps.join('\n')}/></label>
        <label className={label}>الرسوم أو بيان عدم اعتمادها<textarea name="fees" required maxLength={1000} className={field} defaultValue={service.fees}/></label>
        <label className={label}>مدة المعالجة أو بيان عدم اعتمادها<textarea name="duration" required maxLength={1000} className={field} defaultValue={service.duration}/></label>
        <label className={label+' sm:col-span-2'}>النطاق الجغرافي<input name="coverage" required maxLength={1000} className={field} defaultValue={service.coverage}/></label>
      </>}
      {section==='offices'&&<>
        <p className="rounded-lg bg-slate-50 p-3 text-sm sm:col-span-2">هذه بيانات المكتب العامة. يظل تعديل اسم المكتب ورمزه وفروعه من شاشة «إدارة المكاتب والفروع».</p>
        <label className={label+' sm:col-span-2'}>نبذة المكتب واختصاصه<textarea name="description" required maxLength={5000} rows={5} className={field} defaultValue={officeProfile?.description}/></label>
        <label className={label+' sm:col-span-2'}>العنوان<input name="address" maxLength={500} className={field} defaultValue={officeProfile?.address}/></label>
        <label className={label}>الهاتف<input name="phone" type="tel" maxLength={80} className={field} defaultValue={officeProfile?.phone}/></label>
        <label className={label}>البريد الإلكتروني<input name="email" type="email" maxLength={254} className={field} defaultValue={officeProfile?.email}/></label>
        <label className={label+' sm:col-span-2'}>أوقات العمل<input name="workingHours" maxLength={500} className={field} defaultValue={officeProfile?.workingHours}/></label>
      </>}
      <label className={label}>حالة النشر<select name="status" className={field} defaultValue={current?.status??'draft'}><option value="draft">مسودة — لا تظهر للجمهور</option><option value="published">منشور — يظهر للجمهور</option><option value="archived">مؤرشف — سحب من العرض العام</option></select></label>
      <label className={label}>سبب التغيير<input name="reason" required maxLength={1000} className={field}/></label>
      <div className="flex flex-wrap gap-3 sm:col-span-2"><button disabled={busy} className="rounded-lg bg-emerald-800 px-5 py-2 text-white">{uploading?'جارٍ رفع الصورة…':busy?'جارٍ الحفظ…':'حفظ المحتوى'}</button><button type="button" disabled={busy} className="rounded-lg border px-5 py-2" onClick={event=>setPreview(Object.fromEntries(new FormData(event.currentTarget.form!)))}>معاينة قبل الحفظ</button></div>
    </form>}
    {preview&&<aside className="space-y-3 rounded-xl border-2 border-dashed border-emerald-300 bg-emerald-50 p-5"><h2 className="font-bold">معاينة محلية — لم تُحفظ بعد</h2><p className="text-sm">حالة النشر المختارة: {statuses[preview.status as PublicationStatus]}</p>{preview.issuer&&<p>الجهة المعلنة: {String(preview.issuer)}</p>}{preview.deadline&&<p>الموعد النهائي: <time dateTime={String(preview.deadline)}>{String(preview.deadline)}</time> (نهاية اليوم بتوقيت أبين)</p>}{['title','summary','body','description','requirements','steps','fees','duration','coverage','address','phone','email','workingHours'].filter(key=>preview[key]).map(key=><p className="whitespace-pre-wrap break-words" key={key}>{String(preview[key])}</p>)}</aside>}
    </>}
  </section>;
}
