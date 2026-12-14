import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../context/AuthContext';

interface DelegationSettings {
  candidates: { uid: string; displayName: string }[];
  active?: { delegateUid: string; delegateName: string; expiresAt: string };
}

export function ApprovalDelegation() {
  const { token } = useAuth();
  const [settings, setSettings] = useState<DelegationSettings>();
  const [delegateUid, setDelegateUid] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const endpoint = '/api/approval-delegation';

  async function load() {
    const response = await fetch(endpoint, { headers: { Authorization: `Bearer ${token}` } });
    if (!response.ok) throw new Error('تعذّر تحميل التفويض');
    setSettings(await response.json());
  }

  useEffect(() => {
    if (token) void load().catch(err => setError(err.message));
  }, [token]);

  const todayInAden = () => new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);

  async function save(revoke: boolean) {
    if (!revoke && !(Date.parse(expiresAt + 'T20:59:59.999Z') > Date.now())) {
      setError('اختر اليوم أو تاريخًا لاحقًا بتوقيت عدن.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const response = await fetch(endpoint, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(revoke ? { delegateUid: null } : {
          delegateUid, expiresAt: new Date(expiresAt + 'T20:59:59.999Z').toISOString(),
        }),
      });
      if (!response.ok) throw new Error((await response.json()).error);
      setDelegateUid('');
      setExpiresAt('');
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void save(false);
  }

  return (
    <details className="rounded-xl border border-slate-200 bg-white p-4">
      <summary className="cursor-pointer font-semibold">تفويض الاعتماد</summary>
      {error && <p role="alert" className="mt-2 text-sm text-rose-800">{error}</p>}
      {settings?.active && <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
        <p>المفوّض الحالي {settings.active.delegateName} حتى {new Date(settings.active.expiresAt).toLocaleDateString('ar-YE', { timeZone: 'Asia/Aden' })}</p>
        <button type="button" disabled={saving} onClick={() => save(true)} className="rounded border border-rose-300 px-3 py-1 text-rose-800">إلغاء التفويض</button>
      </div>}
      {settings && <form className="mt-4 flex flex-wrap items-end gap-3" onSubmit={submit}>
        <label className="text-sm">موظف المراسلات
          <select className="block rounded border border-slate-300 p-2" required value={delegateUid} onChange={event => setDelegateUid(event.target.value)}>
            <option value="">اختر موظفًا من مكتبك</option>
            {settings.candidates.map(item => <option key={item.uid} value={item.uid}>{item.displayName}</option>)}
          </select>
        </label>
        <label className="text-sm">آخر يوم للتفويض
          <input className="block rounded border border-slate-300 p-2" required type="date" min={todayInAden()} value={expiresAt} onChange={event => setExpiresAt(event.target.value)} />
        </label>
        <button type="submit" disabled={saving || !settings.candidates.length} className="rounded bg-emerald-800 px-3 py-2 text-sm text-white disabled:opacity-50">حفظ التفويض</button>
      </form>}
    </details>
  );
}

