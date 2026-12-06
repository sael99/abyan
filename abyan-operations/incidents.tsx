import { useScopeLabels } from './scope-labels';
import React, { useRef, useState } from 'react';
import { ArrowRight, ChevronLeft, Download, FileText, Plus, Search } from 'lucide-react';
import { formatDate, type Client } from './client';
import { actions, districts, statuses, type Account, type Action, type IncidentView } from './model';
import { Form, Notice, Pending, useResource, value } from './ui';

export function Status({ record }: { record: IncidentView }) {
  return <span className={'pill ' + (record.status === 'closed' ? 'green' : record.status === 'supplements' ? 'amber' : '')}>{statuses[record.status]}</span>;
}
export function IncidentList({ records, open }: { records: IncidentView[]; open: (id: string) => void }) {
  const rooms = useScopeLabels();
  return records.length ? <div className="table-scroll"><table>
    <thead><tr><th>البلاغ</th><th>الجهة المالكة</th><th>الحالة</th><th>الموعد</th><th aria-label="فتح البلاغ" /></tr></thead>
    <tbody>{records.map(record => <tr key={record.id}>
      <td><button className="text-button" onClick={() => open(record.id)}>{record.title}</button><small className="reference">{record.ref}</small></td>
      <td>{rooms[record.owner]}</td><td><Status record={record} /></td><td>{formatDate(record.due)}</td>
      <td><button className="icon ghost" aria-label={'فتح ' + record.ref} onClick={() => open(record.id)}><ChevronLeft size={17} /></button></td>
    </tr>)}</tbody>
  </table></div> : <p className="empty">لا توجد بلاغات في هذه القائمة.</p>;
}

export function Incidents({ api, user, tasks, open, initialQuery }: { api: Client; user: Account; tasks: boolean; initialQuery: string; open: (id: string) => void }) {
  const [query, setQuery] = useState(initialQuery);
  const [creating, setCreating] = useState(false);
  const request = useRef('');
  const canCreate = user.role === 'officer' || user.role === 'supervisor';
  const list = useResource(() => api<IncidentView[]>(tasks ? '/tasks' : '/incidents?q=' + encodeURIComponent(query)), [api, tasks, query]);
  const records = list.result;
  return <>
    <div className="page-heading"><div><h1>{tasks ? 'صندوق المهام' : 'البلاغات'}</h1>
      <p>{tasks ? 'تابع البلاغات التي تتطلب إجراءً من حسابك.' : 'ابحث عن البلاغات المسجلة ضمن نطاق صلاحياتك.'}</p></div>
      {canCreate && <button onClick={() => { request.current = crypto.randomUUID(); setCreating(true); }}><Plus size={18} /> تسجيل بلاغ</button>}
    </div>
    {creating && <section className="panel form-panel">
      <div className="section-heading"><h2>بلاغ جديد</h2><button className="ghost" onClick={() => setCreating(false)}>إلغاء</button></div>
      <Form label="تسجيل البلاغ" submit={async data => {
        const record = await api<IncidentView>('/incidents', 'POST', Object.fromEntries(data), { 'Idempotency-Key': request.current });
        open(record.id);
      }}>
        <label>عنوان البلاغ<input name="title" maxLength={140} required /></label>
        <label>المديرية<select name="district" required>{districts.map(name => <option key={name}>{name}</option>)}</select></label>
        <label>الوصف الداخلي<textarea name="detail" maxLength={2000} required /></label>
      </Form>
    </section>}
    {tasks && records && <div className="metrics">
      <Metric label="المهام المفتوحة" number={records.length} />
      <Metric label="بانتظار الاستكمال" number={records.filter(item => item.status === 'supplements').length} />
      <Metric label="تجاوزت الموعد" number={records.filter(item => Date.parse(item.due) < Date.now()).length} />
    </div>}
    <section className="panel">
      <div className="section-heading"><h2>{tasks ? 'المهام الحالية' : 'سجل البلاغات'}</h2>
        {!tasks && <label className="search"><Search size={17} /><input aria-label="البحث في البلاغات" placeholder="ابحث بالعنوان أو الرقم المرجعي" value={query} onChange={event => setQuery(event.target.value)} /></label>}
      </div>
      {records ? <IncidentList records={records} open={open} /> : <Pending error={list.error} retry={list.refresh} />}
    </section>
  </>;
}
export function Metric({ label, number }: { label: string; number: number }) {
  return <div className="panel metric"><span>{label}</span><strong>{new Intl.NumberFormat('ar').format(number)}</strong></div>;
}

export function IncidentDetails({ api, id, back }: { api: Client; id: string; back: () => void }) {
  const rooms = useScopeLabels();
  const detail = useResource(() => api<IncidentView>('/incidents/' + id), [api, id]);
  const accounts = useResource(() => api<Account[]>('/accounts'), [api]);
  const [action, setAction] = useState<Action>();
  const [fileError, setFileError] = useState('');
  const record = detail.result;
  async function download(file: IncidentView['attachments'][number]) {
    setFileError('');
    try {
      const blob = await api<Blob>('/incidents/' + id + '/files/' + file.id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = file.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) { setFileError((error as Error).message); }
  }
  return <>
    <button className="ghost back" onClick={back}><ArrowRight size={16} /> العودة إلى القائمة</button>
    {!record ? <Pending error={detail.error} retry={detail.refresh} /> : <>
      <div className="page-heading"><div><div className="reference">{record.ref}</div><h1>{record.title}</h1>
        <p>{rooms[record.owner]} {record.district && ' · ' + record.district}</p></div><Status record={record} /></div>
      <div className="detail-grid"><section className="panel padded">
        <h2>{record.shared ? 'ملخص الإحالة' : 'تفاصيل البلاغ'}</h2>
        <p className="prewrap">{record.detail}</p><p className="muted">موعد المتابعة · {formatDate(record.due)}</p>
        <h3>المرفقات</h3>
        {record.attachments.length ? record.attachments.map(file => <button className="file ghost" key={file.id} onClick={() => void download(file)}>
          <FileText size={17} />{file.name}<Download size={16} />
        </button>) : <p className="muted">لا توجد مرفقات متاحة.</p>}
        <Notice error={fileError} />
      </section><section className="panel padded"><div className="section-heading compact"><h2>الإجراءات</h2>
        <button className="ghost" onClick={detail.refresh}>تحديث</button></div>
        {record.allowed.length ? <div className="action-list">{record.allowed.map(item => <button className={item === action ? '' : 'ghost'} key={item} onClick={() => setAction(item)}>{actions[item]}</button>)}</div>
          : <p className="muted">لا توجد إجراءات متاحة حاليًا.</p>}
        {action && record.allowed.includes(action) && <Form key={action} label={actions[action]} submit={async data => {
          await api('/incidents/' + id + '/actions', 'POST', { action, version: record.version, assignee: value(data, 'assignee'),
            note: value(data, 'note'), attachmentIds: data.getAll('file') });
          setAction(undefined);
          detail.refresh();
        }}>
          {action === 'assign' ? <label>الموظف<select name="assignee" required>
            {accounts.result?.filter(item => item.room === record.owner && item.role === 'officer').map(item => <option value={item.id} key={item.id}>{item.name}</option>)}
          </select></label> : <label>{action === 'refer' ? 'الملخص المشارك' : action === 'edit' ? 'الوصف الداخلي' : 'الملاحظات'}
            <textarea name="note" required maxLength={2000} defaultValue={action === 'edit' ? record.detail : ''} /></label>}
          {(action === 'refer' || action === 'respond') && record.attachments.length > 0 && <div><h3>{action === 'refer' ? 'المرفقات المشمولة بالإحالة' : 'مرفقات إضافية للغرفة المشتركة'}</h3>{record.attachments.map(file =>
            <label className="check" key={file.id}><input type="checkbox" name="file" value={file.id} />{file.name}</label>)}</div>}
        </Form>}
      </section></div>
      <section className="panel padded"><h2>سجل الإجراءات</h2><ol className="timeline">
        {record.history.slice().reverse().map((event, index) => <li key={index}><strong>{event.text}</strong><small>{event.by} · {formatDate(event.at)}</small></li>)}
      </ol></section>
    </>}
  </>;
}


