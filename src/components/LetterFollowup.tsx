import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';

interface Followup {
  assignment?: { uid: string; displayName: string };
  read?: { firstReadAt: string };
  people: { uid: string; displayName: string }[];
}

export function LetterFollowup({ letterId }: { letterId: string }) {
  const { token } = useAuth();
  const [result, setResult] = useState<Followup>();
  const [person, setPerson] = useState('');
  const [status, setStatus] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const headers = { Authorization: 'Bearer ' + token };
    const url = '/api/letters/' + letterId;
    async function load() {
      await fetch(url + '/read', { method: 'POST', headers, signal: controller.signal });
      const response = await fetch(url + '/followup', { headers, signal: controller.signal });
      if (!response.ok) return;
      const value = await response.json() as Followup;
      if (!controller.signal.aborted) {
        setResult(value);
        setPerson(value.assignment?.uid ?? '');
      }
    }
    void load().catch(() => undefined);
    return () => controller.abort();
  }, [letterId, token]);

  async function save() {
    setSaving(true);
    setStatus('');
    try {
      const response = await fetch('/api/letters/' + letterId + '/assignment', {
        method: 'PUT', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid: person }),
      });
      if (!response.ok) throw new Error('تعذر حفظ مسؤول المتابعة.');
      const { assignment } = await response.json();
      setResult(previous => previous ? { ...previous, assignment } : previous);
      setStatus('تم حفظ التكليف.');
    } catch (error) { setStatus((error as Error).message); }
    finally { setSaving(false); }
  }

  if (!result) return null;
  return <section className="mb-4 min-w-0 space-y-2 rounded-lg border bg-white p-4">
    <h2 className="font-bold">الاطلاع ومسؤول المتابعة</h2>
    {result.read && <p>أول اطلاع لك: {new Date(result.read.firstReadAt).toLocaleString('ar-YE', { timeZone: 'Asia/Aden' })}</p>}
    <p>المسؤول: {result.assignment?.displayName ?? 'لم يُعيّن مسؤول بعد'}</p>
    {!!result.people.length && <div className="flex min-w-0 flex-col items-start gap-2 sm:flex-row sm:items-end">
      <label className="flex w-full min-w-0 flex-col gap-1 sm:flex-1">مسؤول المتابعة<select className="w-full min-w-0 max-w-full rounded border p-1" value={person} onChange={event => setPerson(event.target.value)}>
        <option value="">بدون تكليف</option>{result.people.map(item => <option key={item.uid} value={item.uid}>{item.displayName}</option>)}
      </select></label>
      <button type="button" className="rounded border px-3 py-1" disabled={saving} onClick={() => void save()}>حفظ التكليف</button>
    </div>}
    {status && <p role="status">{status}</p>}
  </section>;
}
