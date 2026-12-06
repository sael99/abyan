import React, { useState } from 'react';
import { handoverKeys } from './administration-model';
import { CheckCircle2 } from 'lucide-react';
import { formatDate, type Client } from './client';
import { Metric } from './incidents';
import { type Account, type Assignment, type Handover } from './model';
import { Form, Pending, useResource, value } from './ui';

type Weekly = { start: string; end: string; total: number; open: number; closed: number; byDistrict: [string, number][] };
export function Reports({ api }: { api: Client }) {
  const resource = useResource(() => api<Weekly>('/reports/weekly'), [api]);
  const report = resource.result;
  return <><div className="page-heading"><div><h1>التقرير الأسبوعي</h1><p>مؤشرات البلاغات المسجلة خلال آخر سبعة أيام.</p></div>
    <button className="ghost" onClick={resource.refresh}>تحديث التقرير</button></div>
    {!report ? <Pending error={resource.error} retry={resource.refresh} /> : <>
      <p className="muted">{formatDate(report.start)} ← {formatDate(report.end)}</p>
      <div className="metrics"><Metric label="إجمالي البلاغات" number={report.total} /><Metric label="مفتوحة" number={report.open} /><Metric label="مغلقة" number={report.closed} /></div>
      <section className="panel padded"><h2>البلاغات حسب المديرية</h2>{report.byDistrict.length
        ? report.byDistrict.map(([district, count]) => <div className="bar-row" key={district}><span>{district}</span>
          <progress value={count} max={report.total} aria-label={district} /><strong>{count}</strong></div>)
        : <p className="muted">لا توجد بلاغات في هذه الفترة.</p>}</section>
    </>}
  </>;
}

const assignmentStates = { open: 'بانتظار التنفيذ', returned: 'بانتظار الاستكمال', submitted: 'بانتظار اعتماد الإنجاز', closed: 'مغلق' };
type AssignmentView = Assignment & { actions: string[] };

export function Assignments({ api }: { api: Client }) {
  const resource = useResource(() => api<AssignmentView[]>('/assignments'), [api]);
  return <>
    <div className="page-heading"><div><h1>القرارات والتكليفات</h1></div>
      <button className="ghost" onClick={resource.refresh}>تحديث القائمة</button></div>
    {!resource.result ? <Pending error={resource.error} retry={resource.refresh} /> : resource.result.length ? resource.result.map(item =>
      <section className="panel padded" key={item.id}>
        <div className="section-heading compact"><h2>{item.title}</h2>
          <span className={'pill ' + (item.state === 'closed' ? 'green' : 'amber')}>{assignmentStates[item.state]}</span></div>
        <p className="muted">{item.assigneeName} · المهلة {formatDate(item.due)} · إصدار التعميم {item.circularVersion}</p>
        <p className="prewrap">{item.instruction}</p>
        {item.evidence && <><h3>إثبات الإنجاز</h3><p className="prewrap">{item.evidence}</p></>}
        {item.state === 'returned' && <p className="prewrap">سبب الاستكمال: {item.reviewNote}</p>}
        {item.actions.map(action => <Form key={action} label={action === 'submit' ? 'إرسال إثبات الإنجاز'
          : action === 'return' ? 'إعادة للاستكمال' : 'اعتماد الإنجاز وإغلاق التكليف'} submit={async data => {
          await api('/assignments/' + item.id + '/actions', 'POST', { action, revision: item.history.length, note: value(data, 'note') });
          resource.refresh();
        }}>{action !== 'approve' && <label>{action === 'submit' ? 'إثبات الإنجاز أو مرجعه' : 'سبب طلب الاستكمال'}
          <textarea name="note" maxLength={2000} required /></label>}</Form>)}
        <details><summary>سجل الإجراءات</summary><ol className="timeline">{item.history.slice().reverse().map((event, index) =>
          <li key={index}><strong>{event.text}</strong><small>{event.by}{event.delegationId && ' · بموجب إنابة'} · {formatDate(event.at)}</small>
            {(event.note || event.evidence) && <p className="prewrap">{event.note || event.evidence}</p>}</li>)}</ol></details>
      </section>) : <p className="panel empty">لا توجد تكليفات متاحة.</p>}
  </>;
}

function HandoverItem({ handover, itemKey, label, user, api, refresh }: {
  handover: Handover; itemKey: string; label: string; user: Account; api: Client; refresh: () => void;
}) {
  const response = handover.responses?.[itemKey];
  return <li>
    <p>{label} · {handover.acceptedAt || response?.received ? 'تم الاستلام' : response ? 'يحتاج إلى توضيح' : 'بانتظار الاستلام'}</p>
    {response && <p className="muted prewrap">{response.note && response.note + ' · '}{response.by} · {formatDate(response.at)}</p>}
    {response?.clarification && <p className="prewrap">رد المرسل: {response.clarification.note} · {response.clarification.by}</p>}
    {handover.by === user.id && response?.note && !response.received && !response.clarification &&
      <Form label="إرسال التوضيح" submit={async data => {
        await api('/handovers/' + handover.id + '/clarify', 'POST', { key: itemKey, note: value(data, 'note') });
        refresh();
      }}><label>التوضيح<textarea name="note" required maxLength={2000} /></label></Form>}
    {handover.to === user.id && !handover.acceptedAt && !response?.received &&
      <details><summary>تحديث البند</summary><Form label="حفظ حالة البند" submit={async data => {
        await api('/handovers/' + handover.id + '/item', 'POST', {
          key: itemKey, received: value(data, 'received') === 'yes', note: value(data, 'note'),
        });
        refresh();
      }}>
        <label>الحالة<select name="received"><option value="yes">تم الاستلام</option><option value="no">طلب توضيح</option></select></label>
        <label>التوضيح المطلوب عند طلبه<textarea name="note" maxLength={2000} /></label>
      </Form></details>}
  </li>;
}

export function Handovers({ api, user }: { api: Client; user: Account }) {
  const resource = useResource(() => api<Handover[]>('/handovers'), [api]);
  const accounts = useResource(() => api<Account[]>('/accounts'), [api]);
  const eligibleRoles = ['officer', 'supervisor', 'coordinator'];
  const peers = accounts.result?.filter(account => account.id !== user.id && account.room === user.room && eligibleRoles.includes(account.role)) ?? [];
  const [creating, setCreating] = useState(false);
  return <>
    <div className="page-heading"><div><h1>تسليم المناوبة</h1><p>أرسل ملخص المهام المفتوحة وتابع تأكيد الاستلام.</p></div>
      {!!peers.length && eligibleRoles.includes(user.role) && <button onClick={() => setCreating(!creating)}>إعداد ملخص</button>}</div>
    {creating && <section className="panel padded"><h2>ملخص المناوبة</h2><Form label="إرسال الملخص" submit={async data => {
      await api('/handovers', 'POST', { to: value(data, 'to'), note: value(data, 'note') });
      setCreating(false); resource.refresh();
    }}><label>المستلم<select name="to" required>{peers.map(peer => <option key={peer.id} value={peer.id}>{peer.name}</option>)}</select></label>
      <label>الملاحظات<textarea name="note" maxLength={2000} required /></label></Form></section>}
    {!resource.result ? <Pending error={resource.error} retry={resource.refresh} /> : resource.result.length ? resource.result.map(item =>
      <section className="panel padded" key={item.id}>
        <div className="section-heading compact"><h2>{item.sender}</h2><span className={'pill ' + (item.acceptedAt ? 'green' : 'amber')}>
          {item.acceptedAt && <CheckCircle2 size={15} />}{item.acceptedAt ? 'تم الاستلام' : 'بانتظار الاستلام'}
        </span></div>
        <p className="muted">{formatDate(item.at)}</p><p className="prewrap">{item.note}</p>
        {item.overview ? <p>البنود المستلمة {item.overview.received} من {item.overview.total}</p> : <>
          <h3>مهام المناوبة ({item.items.length})</h3><ul>{item.items.map(task =>
            <HandoverItem key={task.ref} handover={item} itemKey={'incident:' + task.ref} user={user} api={api} refresh={resource.refresh}
              label={task.ref + ' · ' + formatDate(task.due)} />)}</ul>
        {!!item.assignments?.length && <><h3>التكليفات المعلقة عند التسليم</h3>
          <ul>{item.assignments.map(task => <HandoverItem key={task.id} handover={item} itemKey={'assignment:' + task.id}
            user={user} api={api} refresh={resource.refresh}
            label={[task.title, task.assigneeName, formatDate(task.due), assignmentStates[task.state]].join(' · ')} />)}</ul></>}
        </>}
        {item.to === user.id && !item.acceptedAt && handoverKeys(item).every(key => item.responses?.[key]?.received) && <Form label="تأكيد الاستلام" submit={async () => {
          await api('/handovers/' + item.id + '/accept', 'POST'); resource.refresh();
        }} />}
      </section>) : <p className="panel empty">لا توجد ملخصات مناوبة.</p>}
  </>;
}

