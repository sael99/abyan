import { useState, type FormEvent } from 'react';
import type { CaseView } from '../../shared/cases';
import { useAuth } from '../context/AuthContext';

export function ArchiveGovernance({ view, letterId, refresh }: { view: CaseView; letterId: string; refresh: () => Promise<void> }) {
  const { token, user } = useAuth();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [action, setAction] = useState('');
  const [decision, setDecision] = useState('extend');
  const governor = user?.officeId === 'governor_office';
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setError('');
    setBusy(true);
    try {
      const response = await fetch('/api/letters/' + letterId + '/archive-governance', {
        method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...fields, action, decision, days: Number(fields.days) }),
      });
      if (!response.ok) throw new Error((await response.json()).error);
      setAction('');
      await refresh();
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }
  const field = 'block w-full rounded-lg border border-slate-300 p-2';
  return <details className="rounded-lg border border-slate-200 p-3">
    <summary className="cursor-pointer font-semibold">بيان الأرشيف ومراجعة الوثائق</summary>
    <ul className="space-y-2 text-sm">
      {view.archiveVersions?.map(version => <li key={version.id} className="rounded bg-slate-50 p-2">
        <p>{view.letters.find(letter => letter.id === version.id)?.referenceNumber} · إصدار <bdi>{version.revision}</bdi></p>
        <p className="break-all">SHA-256 <bdi>{version.sha256}</bdi></p>
        {version.attachments.map(file => <p key={file.id} className="break-all">{file.fileName} · <bdi>{file.sha256}</bdi></p>)}
      </li>)}
    </ul>
    {view.corrections?.map(item => <article key={item.id} className="mt-2 rounded border border-amber-200 p-2 text-sm">
      <p className="font-semibold">تصحيح {view.letters.find(letter => letter.id === item.documentId)?.referenceNumber} · {item.at.slice(0, 10)}</p>
      <p>{item.reason}</p><p className="whitespace-pre-wrap">{item.text}</p>
    </article>)}
    {view.retention?.hold && <p className="text-sm text-rose-800">حجز قائم · {view.retention.hold.reason}</p>}
    {view.retention?.recommendation && <p className="text-sm">التوصية · {view.retention.recommendation.action === 'extend' ? 'تمديد' : 'إتلاف'} · {view.retention.recommendation.reason}</p>}
    {view.retention?.decision && <p className="text-sm">القرار · {view.retention.decision.action === 'extend' ? 'تمديد' : 'اعتماد الإتلاف'} · {view.retention.decision.reason}</p>}
    {(view.canCorrect || (governor && user?.role !== 'reader')) && <form className="mt-3 space-y-2 text-sm" onSubmit={submit}>
      <label>الإجراء<select className={field} value={action} onChange={event => setAction(event.target.value)} required>
        <option value="">اختر إجراءً</option>
        {view.canCorrect && <option value="correct">تسجيل إصدار تصحيحي</option>}
        {governor && user?.role === 'clerk' && <option value="recommend">توصية الاحتفاظ</option>}
        {governor && user?.role === 'manager' && <>
          <option value="hold">حجز الملف</option><option value="release">رفع الحجز</option><option value="decide">البت في التوصية</option>
        </>}
      </select></label>
      {action === 'recommend' && <>
        <label>التوصية<select className={field} value={decision} onChange={event => setDecision(event.target.value)}>
          <option value="extend">تمديد</option><option value="dispose">إتلاف</option>
        </select></label>
        {decision === 'extend' && <label>أيام التمديد<input className={field} type="number" name="days" min={1} max={36500} required /></label>}
      </>}
      {action === 'correct' && <label>نص التصحيح<textarea className={field} name="text" maxLength={12000} required /></label>}
      {action && <>
        <label>السبب<textarea className={field} name="reason" maxLength={1000} required /></label>
        <button className="rounded bg-emerald-800 px-3 py-2 text-white" disabled={busy}>حفظ الإجراء</button>
      </>}
      {error && <p role="alert" className="text-rose-800">{error}</p>}
    </form>}
  </details>;
}

