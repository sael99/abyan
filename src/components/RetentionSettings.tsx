import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../context/AuthContext';
import type { ConfidentialityLevel } from '../types';

const labels: Record<ConfidentialityLevel, string> = {
  normal: 'عادي', confidential: 'سري', top_secret: 'سري للغاية',
};

export function RetentionSettings({ onSaved }: { onSaved: () => void }) {
  const { token } = useAuth();
  const [fields, setFields] = useState<Partial<Record<ConfidentialityLevel, number>>>();
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    fetch('/api/archive-retention', { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('تعذّر تحميل سياسة الاحتفاظ');
        setFields((await response.json()).policy);
      })
      .catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [token]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSaving(true);
    setSaved(false);
    try {
      const response = await fetch('/api/archive-retention', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ policy: fields }),
      });
      if (!response.ok) throw new Error((await response.json()).error);
      setSaved(true);
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return <details className="rounded-xl border border-slate-200 bg-white p-4">
    <summary className="cursor-pointer font-semibold">سياسة الاحتفاظ بالأرشيف</summary>
    <p className="my-2 text-sm text-slate-600">تبدأ المدة عند الأرشفة. بلوغ الموعد يحدد الملفات المطلوب مراجعتها. اترك الحقل فارغًا لإلغاء موعد المراجعة لهذا التصنيف.</p>
    {error && <p role="alert" className="text-sm text-rose-800">{error}</p>}
    {saved && <p role="status" className="text-sm text-emerald-800">حُفظت مدد المراجعة.</p>}
    {fields && <form className="mt-2 flex flex-wrap items-end gap-3" onSubmit={save}>
      {(Object.keys(labels) as ConfidentialityLevel[]).map(level => <label key={level} className="text-sm">{labels[level]} · بالأيام
        <input type="number" min={1} max={36500} step={1} className="block w-32 rounded border border-slate-300 p-2"
          value={fields[level] ?? ''} onChange={event => setFields({
            ...fields, [level]: event.target.value ? event.target.valueAsNumber : undefined,
          })} />
      </label>)}
      <button type="submit" disabled={saving} className="rounded bg-emerald-800 px-3 py-2 text-sm text-white disabled:opacity-50">حفظ المدد</button>
    </form>}
  </details>;
}

