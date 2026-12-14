import {CitizenMessageMonitor} from '../components/CitizenCompletion';
import {SensitiveReviewers,CitizenOversight,ProposalFields} from '../components/CitizenGovernance';
import {proposalStates,citizenCategories} from '../../shared/citizen';
import { CitizenPolicyEditor, CitizenAssignmentFields, CitizenFiles, CitizenResponsibility } from '../components/CitizenOperations';
import { useEffect, useState, type FormEvent } from 'react';
import {
  citizenActions, citizenKinds, citizenStatuses,
  type CitizenAction, type CitizenEvent, type CitizenRequest,
} from '../../shared/citizen';
import type { Office } from '../types';
import { citizenApi, citizenButton, citizenDate, citizenField } from '../../shared/citizenUi';

interface Props {
  user: { uid?:string; officeId: string; role: string; canManageAccounts?:boolean };
  token: string;
  offices: Office[];
}

type RequestPage = { items: CitizenRequest[]; next: string | null };
type RequestDetail = { revealedPhone?: string; request: CitizenRequest; events: CitizenEvent[]; accessLog?:{at:string;actorUid:string;officeId:string;action:string}[] };
const actionFields = { proposal:'القرار وأسبابه والنتيجة التي ستظهر للمواطن', task_update:'الإجراء المنفذ ودليل النتيجة (داخلي)', assign: 'سبب التعيين أو تغيير المسؤول', note: 'الملاحظة الداخلية أو سبب التأخير', refer: 'سبب الإحالة', request_citizen: 'البيانات المطلوبة من المواطن', advise: 'الإفادة', return: 'ملاحظة الاستكمال', close: 'الرد النهائي' };

function availableActions(request: CitizenRequest, governor: boolean, manager: boolean): CitizenAction[] {
  if (!manager || ['closed','answered'].includes(request.status)) return [];
  if(request.sensitive)return request.status==='awaiting_citizen'?[]:['start','request_citizen','close'].filter(a=>a!=='start'||request.stage==='received') as CitizenAction[];
  if(request.kind==='suggestion'&&governor)return request.status==='awaiting_citizen'?[]:['proposal','request_citizen'];
  if (!governor) return ['referred', 'returned'].includes(request.stage) ? ['advise'] : [];
  if (request.status === 'awaiting_citizen') return [];
  switch (request.stage) {
    case 'received': return ['start', 'refer', 'request_citizen', 'close'];
    case 'direct': return ['refer', 'close'];
    case 'advised': return ['return', 'request_citizen', 'close'];
    default: return [];
  }
}

export function CitizenDesk({ user, token, offices }: Props) {
  const [kind, setKind] = useState('');
  const [status, setStatus] = useState('');
  const [after, setAfter] = useState('');
  const [page, setPage] = useState<RequestPage>();
  const [selected, setSelected] = useState(new URLSearchParams(window.location.search).get('citizen')??'');
  const [detail, setDetail] = useState<RequestDetail>();
  const [action, setAction] = useState<CitizenAction>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const governor = user.officeId === 'governor_office';
  const officeName = (id: string) => offices.find(office => office.id === id)?.nameAr ?? id;

  useEffect(() => {
    const controller = new AbortController();
    const options = { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal };
    setError('');
    if (selected) {
      setDetail(undefined);
      citizenApi<RequestDetail>(`/requests/${selected}`, options)
        .then(data => { if (!controller.signal.aborted) setDetail(data); })
        .catch(error => { if (!controller.signal.aborted) setError(error.message); });
    } else {
      setPage(undefined);
      const filters = new URLSearchParams();
      if (kind) filters.set('kind', kind);
      if (status) filters.set('status', status);
      if (after) filters.set('after', after);
      citizenApi<RequestPage>(`/requests?${filters}`, options)
        .then(data => { if (!controller.signal.aborted) setPage(data); })
        .catch(error => { if (!controller.signal.aborted) setError(error.message); });
    }
    return () => controller.abort();
  }, [selected, kind, status, after, refresh, token]);

  async function submitAction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!detail || !action || busy) return;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      await citizenApi(`/requests/${selected}/actions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...fields, action, revision: detail.request.revision }),
      });
      setAction(undefined);
      setRefresh(value => value + 1);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(()=>{if(selected)return;const timer=setInterval(()=>{if(document.visibilityState==='visible')setRefresh(v=>v+1);},30000);return()=>clearInterval(timer);},[selected]);
  const request = detail?.request;
  const textLabel = action && action in actionFields ? actionFields[action as keyof typeof actionFields] : undefined;
  return (
    <section dir="rtl" className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold">طلبات المواطنين</h1>
        <button type="button" disabled={busy} className="text-sm font-semibold text-emerald-900 underline"
          onClick={() => { setAction(undefined); setRefresh(value => value + 1); }}>تحديث</button>
      </header>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-900">{error}</p>}
      {selected ? (
        <>
          <button type="button" disabled={busy} className="text-emerald-900 underline" onClick={() => {
            setSelected(''); setDetail(undefined); setAction(undefined);
          }}>العودة إلى الطلبات</button>
          {request && detail ? (
            <article className="space-y-4">
              <div className="rounded-lg bg-slate-100 p-4">
                <p className="text-sm text-slate-700">{citizenKinds[request.kind]} · {citizenStatuses[request.status]} · {citizenDate(request.createdAt)}</p>
                <p><bdi>{request.reference}</bdi></p>
                <h2 className="mt-2 text-lg font-bold break-words">{request.subject}</h2>
                <p className="whitespace-pre-wrap break-words">{request.details}</p>
                {request.location && <div className="mt-3 rounded-lg border border-emerald-200 bg-white p-3">
                  <h3 className="font-semibold">الموقع الذي شاركه مقدم الطلب</h3>
                  <p dir="ltr">{request.location.latitude.toFixed(6)}, {request.location.longitude.toFixed(6)}</p>
                  <p className="text-sm">الدقة التقريبية: {Math.ceil(request.location.accuracy)} متر. موقع مُرسل من الجهاز، وليس إثباتاً لعنوان الإقامة أو موقع الواقعة.</p>
                  <a className="font-semibold text-emerald-900 underline" href={'https://www.google.com/maps?q='+encodeURIComponent(request.location.latitude+','+request.location.longitude)} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">فتح الموقع في الخرائط (خدمة خارجية)</a>
                </div>}
                {request.assignedOfficeId && <p className="mt-2 font-semibold">{officeName(request.assignedOfficeId)}</p>}
              </div>
              {detail?.revealedPhone && <p>رقم جوال مقدم الطلب: <bdi>{detail.revealedPhone}</bdi></p>}
              {request.sensitive&&<form className="rounded border p-3 space-y-2" onSubmit={async e=>{e.preventDefault();const reason=new FormData(e.currentTarget).get('reason');setBusy(true);try{setDetail(await citizenApi<RequestDetail>('/requests/'+request.reference+'/reveal',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({reason})}));}catch(e){setError((e as Error).message);}finally{setBusy(false);}}}><p>تظهر افتراضياً نسخة محجوبة من بيانات التعريف. الاطلاع على الأصل يسجّل باسم المراجع وسببه.</p><label className="block">سبب الحاجة إلى النص الأصلي<input name="reason" required maxLength={500} className={citizenField}/></label><button disabled={busy} className={citizenButton}>كشف النص الأصلي وتسجيل السبب</button><button type="button" className="mr-3 underline" onClick={()=>setRefresh(v=>v+1)}>العودة إلى النسخة المحجوبة</button></form>}
              <CitizenResponsibility request={request}/>
              {request.sensitive&&<p className="rounded bg-amber-50 p-3 font-semibold">شكوى حساسة — الجهة المشكو منها: {officeName(request.complainedOfficeId!)}. الاطلاع محصور بالمراجعين المعينين بالاسم، وتُسجّل عمليات فتح الملف وتنزيل مرفقاته.</p>}
              <p>الفئة: {citizenCategories[request.category??'general']}</p>
              {request.kind==='suggestion'&&<div className="rounded bg-blue-50 p-3"><h3 className="font-bold">المقترح: {proposalStates[request.proposalState??'evaluation']}</h3><p>{request.proposalUpdate}</p>{request.proposalTask&&<><p>المهمة {request.proposalTask.id} · {request.proposalTask.officeName} · المسؤول: {request.proposalTask.ownerName}</p><p>الموعد: {citizenDate(request.proposalTask.dueAt)} · الحالة: {{open:'مفتوحة',working:'قيد التنفيذ',done:'أُنجزت بانتظار اعتماد النتيجة'}[request.proposalTask.status]}</p><p className="whitespace-pre-wrap">{request.proposalTask.note}</p></>}</div>}
              {!!detail.accessLog?.length&&<details><summary>سجل الاطلاع على الملف الحساس (آخر 100 عملية)</summary>{detail.accessLog.map((entry,i)=><p key={i}>{citizenDate(entry.at)} · {entry.actorUid} · {officeName(entry.officeId)} · {{open:'فتح الملف',list:'عرض في القائمة',download:'تنزيل الأصل',reveal:'كشف النص الأصلي',redacted_copy:'إنشاء نسخة محجوبة',redacted_download:'تنزيل نسخة محجوبة'}[entry.action]}</p>)}</details>}
              <CitizenFiles request={request} token={token} canUpload={user.role==='manager'||!!user.uid&&[request.assigneeUid,request.backupUid,request.proposalTask?.ownerUid].includes(user.uid)} governor={governor||!!request.sensitive} refresh={()=>setRefresh(v=>v+1)}/>
              {detail.events.length > 0 && <div>
                <h3 className="font-bold">سجل المعالجة الداخلي</h3>
                <ol className="mt-2 space-y-2">
                  {detail.events.map((entry, index) => <li key={index} className="rounded border border-slate-200 p-3">
                    <p className="font-semibold">{citizenActions[entry.action]}</p>
                    <p className="text-sm">{entry.actorName || entry.actorId} · {officeName(entry.officeId)} · {citizenDate(entry.at)}</p>
                    {entry.targetOfficeId && <p className="text-sm">المكتب المحال إليه {officeName(entry.targetOfficeId)}</p>}
                    {entry.text && <p className="whitespace-pre-wrap break-words">{entry.text}</p>}
                  </li>)}
                </ol>
              </div>}
              {request.reply && <div className="rounded-lg bg-emerald-50 p-4">
                <h3 className="font-bold">الرد المنشور</h3><p className="whitespace-pre-wrap break-words">{request.reply}</p>
              </div>}
              <div className="flex flex-wrap gap-2">
                {[...availableActions(request, governor, user.role === 'manager'), ...(user.role==='clerk'&&!!user.uid&&[request.assigneeUid,request.backupUid].includes(user.uid)&&!['closed','answered'].includes(request.status)?['note'] as CitizenAction[]:[]), ...(request.proposalTask?.officeId===user.officeId&&!['closed','answered'].includes(request.status)&&(user.role==='manager'||user.uid===request.proposalTask.ownerUid)?['task_update'] as CitizenAction[]:[]), ...(user.role==='manager'&&!['closed','answered'].includes(request.status)&&(request.sensitive||(request.assignedOfficeId??'governor_office')===user.officeId)?['assign','note'] as CitizenAction[]:[])].map(option => (
                  <button type="button" key={option} disabled={busy} aria-pressed={action === option}
                    onClick={() => setAction(option)} className="rounded-lg border border-emerald-800 px-3 py-2 font-semibold text-emerald-900 aria-pressed:bg-emerald-50">
                    {citizenActions[option]}
                  </button>
                ))}
              </div>
              {action && <form key={action} className="space-y-3 rounded-lg border border-slate-200 p-4" onSubmit={submitAction}>
                {action === 'proposal' && <ProposalFields request={request} token={token} offices={offices}/>}
                {action==='task_update'&&<label>حالة التنفيذ<select name="taskStatus" className={citizenField} required><option value="working">قيد التنفيذ</option><option value="done">منجز مع توثيق النتيجة</option></select></label>}
                {action === 'assign' && <CitizenAssignmentFields reference={request.reference} request={request} token={token}/>}
                {action === 'refer' && <label className="block">المكتب المختص<select className={citizenField} name="officeId" defaultValue="" required>
                  <option value="" disabled>اختر مكتبًا</option>
                  {offices.filter(office => office.id !== 'governor_office').map(office => <option key={office.id} value={office.id}>{office.nameAr}</option>)}
                </select></label>}
                {textLabel && <label className="block">{textLabel}<textarea className={citizenField} name="text" rows={5} required maxLength={5000} /></label>}
                {action === 'close' && <p className="text-sm">سيظهر الرد للمواطن مع خيار تأكيد الحل أو إعادة فتح الطلب. يبدأ احتساب مهلة التأكيد بعد النشر.</p>}
                <button className={citizenButton} disabled={busy}>{busy ? 'جارٍ الحفظ…' : citizenActions[action]}</button>
              </form>}
            </article>
          ) : !error && <p role="status">جارٍ تحميل الطلب…</p>}
        </>
      ) : (
        <>
          {user.canManageAccounts&&<><SensitiveReviewers token={token} offices={offices}/><CitizenMessageMonitor token={token}/></>}
          <CitizenOversight token={token} offices={offices}/>
          {governor && user.role==='manager' && <CitizenPolicyEditor token={token}/>}
          <div className="grid gap-3 sm:grid-cols-2">
            <label>النوع<select className={citizenField} value={kind} onChange={event => { setKind(event.target.value); setAfter(''); }}>
              <option value="">كل الأنواع</option>
              {Object.entries(citizenKinds).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
            </select></label>
            <label>الحالة<select className={citizenField} value={status} onChange={event => { setStatus(event.target.value); setAfter(''); }}>
              <option value="">كل الحالات</option>
              {Object.entries(citizenStatuses).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
            </select></label>
          </div>
          {!page && !error && <p role="status">جارٍ تحميل الطلبات…</p>}
          {page?.items.length === 0 && <p>لا توجد طلبات تطابق خيارات البحث.</p>}
          <ul className="divide-y divide-slate-200">
            {page?.items.map(item => <li key={item.reference}>
              <button type="button" onClick={() => setSelected(item.reference)} className="w-full py-3 text-right hover:bg-slate-50">
                {item.escalatedAt && !['closed','answered'].includes(item.status) && <span className="text-red-800 font-bold">متأخر — مصعّد للمتابعة</span>}
                <span className="block font-bold text-emerald-900 break-words">{item.sensitive?'🔒 ':''}{item.subject}</span>
                <span className="text-sm text-slate-600">{citizenKinds[item.kind]} · {citizenStatuses[item.status]} · {citizenDate(item.createdAt)}</span>
              </button>
            </li>)}
          </ul>
          <div className="flex gap-4">
            {after && <button type="button" className="underline" onClick={() => setAfter('')}>الصفحة الأولى</button>}
            {page?.next && <button type="button" className="underline" onClick={() => setAfter(page.next!)}>الصفحة التالية</button>}
          </div>
        </>
      )}
    </section>
  );
}
