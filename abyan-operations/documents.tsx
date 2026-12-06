import { useScopeLabels } from './scope-labels';
import React, { useEffect, useState } from 'react';
import { Plus, QrCode } from 'lucide-react';
import QRCode from 'qrcode';
import { type Client, formatDate } from './client';
import { type Account, type Circular, type AssignmentPlan, type Permit, type Verification } from './model';
import { Form, Notice, Pending, useResource, value } from './ui';

type CircularView = Omit<Circular['versions'][number], 'acknowledged'> & {
  candidates?: Account[];
  delegatedApproval?: boolean;
  approval?: Circular['versions'][number]['approval'];
  approvedAssignments?: (AssignmentPlan & { name: string })[];
  id: string; owner: boolean; latest: boolean; acknowledged: boolean; recipients?: { name: string; acknowledged: boolean }[];
};
const circularStates = { draft: 'مسودة', review: 'قيد المراجعة', approved: 'معتمد', published: 'منشور' };
const circularNext = { draft: ['review', 'إحالة للمراجعة'], review: ['approve', 'اعتماد'], approved: ['publish', 'نشر'] };

function ApproveCircular({ item, rooms, submit }: {
  item: CircularView; rooms: Record<string, string>;
  submit: (assignments: AssignmentPlan[]) => Promise<void>;
}) {
  const [selected, setSelected] = useState<Record<string, string>>({});
  return <Form label="اعتماد التعميم" submit={async data => {
    await submit(item.rooms.filter(room => selected[room]).map(room => ({
      room, assignee: selected[room],
      due: new Date(value(data, room + '-due')).toISOString(),
      instruction: value(data, room + '-instruction'),
    })));
  }}>
    <h3>تكليفات الجهات المستلمة</h3>
    {item.rooms.map(room => <div key={room}>
      <label>{rooms[room] ?? room}<select value={selected[room] ?? ''}
        onChange={event => setSelected({ ...selected, [room]: event.target.value })}>
        <option value="">دون تكليف</option>
        {item.candidates?.filter(account => account.room === room).map(account =>
          <option key={account.id} value={account.id}>{account.name}</option>)}
      </select></label>
      {selected[room] && <>
        <label>المهلة بالتوقيت المحلي للجهاز<input type="datetime-local" name={room + '-due'} required /></label>
        <label>الإجراء المطلوب<textarea name={room + '-instruction'} required maxLength={2000} /></label>
      </>}
    </div>)}
  </Form>;
}

export function Circulars({ api, user }: { api: Client; user: Account }) {
  const rooms = useScopeLabels();
  const resource = useResource(() => api<CircularView[]>('/circulars'), [api]);
  const [draft, setDraft] = useState<CircularView | true>();
  return <>
    <div className="page-heading"><div><h1>التعاميم</h1><p>إصدارات التعاميم وتأكيد الاطلاع عليها.</p></div>
      {user.role === 'supervisor' && <button onClick={() => setDraft(true)}><Plus size={18} /> تعميم جديد</button>}
    </div>
    {draft && <section className="panel padded">
      <div className="section-heading compact"><h2>{draft === true ? 'تعميم جديد' : 'إصدار جديد'}</h2><button className="ghost" onClick={() => setDraft(undefined)}>إلغاء</button></div>
      <Form label="حفظ المسودة" submit={async data => {
        await api('/circulars/actions', 'POST', { action: 'draft', ...(draft !== true ? { id: draft.id, version: draft.version } : {}),
          title: value(data, 'title'), body: value(data, 'body'), rooms: data.getAll('room') });
        setDraft(undefined); resource.refresh();
      }}>
        <label>العنوان<input name="title" required maxLength={140} defaultValue={draft === true ? '' : draft.title} /></label>
        <label>النص<textarea name="body" required maxLength={2000} defaultValue={draft === true ? '' : draft.body} /></label>
        <div><h3>الغرف المستلمة</h3>{Object.entries(rooms).map(([id, name]) => <label className="check" key={id}>
          <input type="checkbox" name="room" value={id} defaultChecked={draft === true ? id === user.room : draft.rooms.some(room => room === id)} />{name}
        </label>)}</div>
      </Form>
    </section>}
    {!resource.result ? <Pending error={resource.error} retry={resource.refresh} /> : resource.result.length ? resource.result.map(item => {
      const next = item.state === 'published' ? undefined : circularNext[item.state];
      const change = async (action: string, assignments?: AssignmentPlan[]) => {
        await api('/circulars/actions', 'POST', { id: item.id, version: item.version, action, assignments }); resource.refresh();
      };
      return <section className="panel padded" key={item.id + '/' + item.version}>
        <div className="section-heading compact"><h2>{item.title}</h2><span className="pill">إصدار {item.version} · {circularStates[item.state]}</span></div>
        <p className="prewrap">{item.body}</p>
        {item.state === 'published' && item.rooms.includes(user.room) && (item.acknowledged
          ? <span className="pill green">تم تأكيد الاطلاع</span>
          : <Form label="تأكيد الاطلاع" submit={() => change('ack')} />)}
        {!!item.approvedAssignments?.length && <><h3>التكليفات المقرر إصدارها</h3><ul>
          {item.approvedAssignments.map(plan => <li key={plan.room}>
            <strong>{rooms[plan.room] ?? plan.room} · {plan.name} · {formatDate(plan.due)}</strong>
            <p className="prewrap">{plan.instruction}</p>
          </li>)}
        </ul></>}
        {item.approval && <p className="muted">اعتمده {item.approval.by} {item.approval.delegationId ? 'بموجب إنابة' : ''} · {formatDate(item.approval.at)}</p>}
        {(item.owner || item.delegatedApproval) && item.latest && (item.state === 'review'
          ? <ApproveCircular item={item} rooms={rooms} submit={assignments => change('approve', assignments)} />
          : next ? <Form label={next[1]} submit={() => change(next[0])} />
          : <button className="ghost" onClick={() => setDraft(item)}>إعداد إصدار جديد</button>)}
        {item.owner && item.latest && item.state === 'approved' &&
          <Form label="إعادة للمراجعة" submit={() => change('revise')} />}
        {item.recipients && item.state === 'published' && <details><summary>متابعة تأكيد الاطلاع</summary>
          <ul>{item.recipients.map((recipient, index) => <li key={index}>{recipient.name} · {recipient.acknowledged ? 'أكد الاطلاع' : 'بانتظار التأكيد'}</li>)}</ul></details>}
      </section>;
    }) : <p className="panel empty">لا توجد تعاميم متاحة.</p>}
  </>;
}

const permitStates = { submitted: 'مقدم', supplements: 'بانتظار الاستكمال', reviewed: 'مدقق', issued: 'صادر', rejected: 'مرفوض', revoked: 'ملغى' };

function PermitCard({ permit, user, change }: { permit: Permit; user: Account; change: (action: string, note?: string) => Promise<void> }) {
  const [action, setAction] = useState('');
  const [showQR, setShowQR] = useState(false);
  const [qr, setQR] = useState('');
  const [qrError, setQRError] = useState('');
  const link = window.location.origin + import.meta.env.BASE_URL + 'verify/' + permit.token;
  useEffect(() => {
    if (!showQR) return;
    let active = true;
    QRCode.toDataURL(link, { width: 240 }).then(result => { if (active) setQR(result); }, () => { if (active) setQRError('تعذر إنشاء الرمز'); });
    return () => { active = false; };
  }, [link, showQR]);
  const options: [string, string][] = [];
  if (user.role === 'reviewer' && permit.state === 'submitted') options.push(['review', 'إتمام التدقيق'], ['request', 'طلب استكمال']);
  if (user.role === 'officer' && permit.state === 'supplements') options.push(['respond', 'إرسال الاستكمال']);
  if (user.role === 'approver' && permit.state === 'reviewed') options.push(['issue', 'اعتماد وإصدار'], ['reject', 'رفض الطلب']);
  if (user.role === 'approver' && permit.state === 'issued') options.push(['revoke', 'إلغاء التصريح']);
  return <section className="panel padded">
    <div className="section-heading compact"><div><div className="reference">{permit.ref}</div><h2>{permit.subject}</h2></div>
      <span className="pill">{permit.state === 'issued' && Date.parse(permit.expires) <= Date.now() ? 'منتهي' : permitStates[permit.state]}</span></div>
    <p className="muted">تاريخ انتهاء الصلاحية · {formatDate(permit.expires)}</p>
    <div className="action-list">{options.map(([key, label]) => <button className="ghost" key={key} onClick={() => setAction(key)}>{label}</button>)}
      {['issued', 'revoked'].includes(permit.state) && <button className="ghost" onClick={() => setShowQR(!showQR)}><QrCode size={17} /> رمز التحقق</button>}
    </div>
    {action && options.some(([key]) => key === action) && <Form key={action} label="تأكيد الإجراء" submit={async data => {
      await change(action, value(data, 'note')); setAction('');
    }}>
      {!['issue', 'review'].includes(action) && <label>الملاحظات<textarea name="note" required maxLength={2000} /></label>}
    </Form>}
    {showQR && <div className="qr"><Notice error={qrError} />{qr && <img src={qr} alt="رمز التحقق من التصريح" width={180} height={180} />}
      <a href={link} target="_blank" rel="noreferrer">فتح صفحة التحقق</a></div>}
    <details><summary>سجل الإجراءات</summary><ol className="timeline">
      {permit.history.slice().reverse().map((event, index) => <li key={index}><strong>{event.text}</strong><small>{event.by} · {formatDate(event.at)}</small></li>)}
    </ol></details>
  </section>;
}
export function Permits({ api, user }: { api: Client; user: Account }) {
  const resource = useResource(() => api<Permit[]>('/permits'), [api]);
  const [creating, setCreating] = useState(false);
  return <>
    <div className="page-heading"><div><h1>التصاريح</h1><p>طلبات تصاريح الزيارة التجريبية وقرارات إصدارها.</p></div>
      {user.role === 'officer' && <button onClick={() => setCreating(!creating)}><Plus size={18} /> طلب تصريح</button>}
    </div>
    {creating && <section className="panel padded"><h2>طلب تصريح زيارة</h2><Form label="تقديم الطلب" submit={async data => {
      const day = value(data, 'expires');
      await api('/permits/actions', 'POST', { action: 'submit', subject: value(data, 'subject'), expires: day + 'T23:59:59+03:00' });
      setCreating(false); resource.refresh();
    }}>
      <label>غرض الزيارة<input name="subject" maxLength={140} required /></label>
      <label>تاريخ الانتهاء<input name="expires" type="date" required /></label>
    </Form></section>}
    {!resource.result ? <Pending error={resource.error} retry={resource.refresh} /> : resource.result.length ? resource.result.map(permit => <PermitCard key={permit.id}
      permit={permit} user={user} change={async (action, note) => {
        await api('/permits/actions', 'POST', { id: permit.id, action, note }); resource.refresh();
      }} />) : <p className="panel empty">لا توجد تصاريح متاحة.</p>}
  </>;
}
export function Verify({ api, token }: { api: Client; token: string }) {
  const resource = useResource(() => api<Verification>('/verify/' + encodeURIComponent(token)), [api, token]);
  return <main className="standalone panel padded"><h1>التحقق من التصريح</h1><p className="muted">تصاريح تجريبية · بوابة أبين الرقمية</p>
    {resource.result ? <><span className={'pill ' + (resource.result.status === 'ساري' ? 'green' : 'amber')}>{resource.result.status}</span>
      <p>انتهاء الصلاحية · {formatDate(resource.result.expires)}</p><button className="ghost" onClick={resource.refresh}>تحديث الحالة</button></>
      : <Pending error={resource.error} retry={resource.refresh} />}
  </main>;
}

