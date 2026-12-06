import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../context/AuthContext';
import type { Office } from '../types';

const field = 'block w-full rounded-lg border border-slate-300 p-2';
export function OfficeAdminPage({ offices, onSaved }: { offices: Office[]; onSaved: () => Promise<void> }) {
  const { token } = useAuth();
  const [selected, setSelected] = useState('');
  const [kind, setKind] = useState('office');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const office = offices.find(item => item.id === selected);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/admin/offices', { method: 'PUT', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...values, kind, ...(office ? { id: office.id } : {}) }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      await onSaved(); setSelected(''); setMessage('تم حفظ المكتب وتحديث القوائم.');
    } catch (error) { setMessage((error as Error).message); }
    finally { setBusy(false); }
  }
  return <section className="mx-auto max-w-3xl space-y-4 rounded-xl border bg-white p-5">
    <h2 className="text-lg font-bold">إدارة المكاتب والفروع</h2>
    <div className="flex gap-3"><button onClick={() => { setSelected(''); setKind('office'); }}>إضافة مكتب</button>
      <button onClick={() => { setSelected(''); setKind('branch'); }}>إضافة فرع في مديرية</button></div>
    <label>تعديل جهة قائمة<select className={field} value={selected} onChange={event => {
      setSelected(event.target.value); setKind(offices.find(item => item.id === event.target.value)?.kind ?? 'office'); setMessage('');
    }}><option value="">جهة جديدة</option>{offices.map(item => <option key={item.id} value={item.id}>{item.nameAr}</option>)}</select></label>
    <form key={selected + kind} onSubmit={save} className="grid gap-3 sm:grid-cols-2">
      <label>الاسم<input className={field} name="nameAr" required maxLength={150} defaultValue={office?.nameAr} /></label>
      <label>الرمز (حروف لاتينية وأرقام وشرطة)<input className={field} name="code" required pattern="[A-Za-z0-9-]{2,24}" defaultValue={office?.code} /></label>
      {kind === 'branch' && <>
        <label>المكتب الرئيسي<select className={field} name="parentOfficeId" required defaultValue={office?.parentOfficeId ?? ''}>
          <option value="">اختر المكتب</option>{offices.filter(item => item.kind !== 'branch' && item.category !== 'directorate').map(item => <option key={item.id} value={item.id}>{item.nameAr}</option>)}
        </select></label>
        <label>المديرية<select className={field} name="districtId" required defaultValue={office?.districtId ?? ''}>
          <option value="">اختر المديرية</option>{offices.filter(item => item.category === 'directorate').map(item => <option key={item.id} value={item.id}>{item.nameAr}</option>)}
        </select></label>
      </>}
      <label className="sm:col-span-2">سبب التغيير<textarea className={field} name="reason" required maxLength={1000} /></label>
      <button disabled={busy} className="rounded-lg bg-emerald-800 p-2 text-white">حفظ {kind === 'branch' ? 'الفرع' : 'المكتب'}</button>
    </form><p role="status">{message}</p>
    <table className="w-full text-right"><thead><tr><th>الجهة</th><th>المكتب الرئيسي</th><th>المديرية</th></tr></thead>
      <tbody>{offices.map(item => <tr key={item.id}><td>{item.nameAr}</td><td>{offices.find(parent => parent.id === item.parentOfficeId)?.nameAr ?? '—'}</td><td>{offices.find(district => district.id === item.districtId)?.nameAr ?? '—'}</td></tr>)}</tbody></table>
  </section>;
}

export function TechnicalSettingsPage() {
  const { token } = useAuth();
  const [settings, setSettings] = useState<{supportContact: string; loginNotice: string}>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
  useEffect(() => { fetch('/api/admin/settings', { headers }).then(async res => {
    const data = await res.json(); if (!res.ok) throw new Error(data.error); setSettings(data);
  }).catch(error => setMessage(error.message)); }, [token]);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const values = Object.fromEntries(new FormData(event.currentTarget)); setBusy(true);
    try { const response = await fetch('/api/admin/settings', { method: 'PUT', headers, body: JSON.stringify(values) });
      if (!response.ok) throw new Error((await response.json()).error); setMessage('تم حفظ الإعدادات وتسجيل التغيير.');
    } catch (error) { setMessage((error as Error).message); } finally { setBusy(false); }
  }
  return <section className="mx-auto max-w-2xl rounded-xl border bg-white p-5"><h2 className="text-lg font-bold">الإعدادات التقنية</h2>
    {settings && <form onSubmit={save} className="grid gap-3">
      <label>وسيلة التواصل مع الدعم<input className={field} name="supportContact" maxLength={200} defaultValue={settings.supportContact} /></label>
      <label>إشعار صفحة الدخول<textarea className={field} name="loginNotice" maxLength={1000} defaultValue={settings.loginNotice} /></label>
      <label>سبب التغيير<textarea className={field} name="reason" required maxLength={1000} /></label>
      <button disabled={busy} className="rounded-lg bg-emerald-800 p-2 text-white">حفظ الإعدادات</button>
    </form>}<p role="status">{message}</p></section>;
}
