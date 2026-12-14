import { PasswordForm } from '../components/PasswordForm';
import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../context/AuthContext';
import type { AppUser, Office } from '../types';

export function AccountAdminPage({ offices }: { offices: Office[] }) {
  const { token, user } = useAuth();
  const [accounts, setAccounts] = useState<AppUser[]>([]);
  const [selected, setSelected] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const account = accounts.find(entry => entry.uid === selected);
  const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
  async function load() {
    const response = await fetch('/api/admin/accounts', { headers });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    setAccounts(result.accounts);
  }
  useEffect(() => { if (token) void load().catch(error => setMessage(error.message)); }, [token]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/admin/accounts', {
        method: 'PUT', headers,
        body: JSON.stringify({ ...values, ...(account ? { uid: account.uid } : {}), isActive: values.isActive === 'true' }),
      });
      if (!response.ok) throw new Error((await response.json()).error);
      if (!account) form.reset();
      await load();
      setSelected('');
      setMessage('تم حفظ الحساب وتسجيل سبب التغيير.');
    } catch (error) { setMessage((error as Error).message); }
    finally { setBusy(false); }
  }

  const field = 'block w-full rounded-lg border border-slate-300 p-2';
  return <section className="mx-auto max-w-2xl space-y-4 rounded-xl border border-slate-200 bg-white p-5">
    <h2 className="text-lg font-bold">إدارة الحسابات</h2>
    <label>الحساب<select className={field} disabled={busy} value={selected} onChange={event => { setSelected(event.target.value); setMessage(''); }}>
      <option value="">إنشاء حساب جديد</option>
      {accounts.map(entry => <option key={entry.uid} value={entry.uid}>{entry.uid === user?.uid ? 'مسؤول البوابة (محمي) — ' : ''}{entry.displayName} · {entry.email}</option>)}
    </select></label>
    {account?.isActive && user?.canDelegatePublishing && account.uid !== user.uid && <label className="flex gap-2">
      <input type="checkbox" disabled={busy} checked={account.canPublishBulletins === true} onChange={async event => {
        const enabled = event.target.checked;
        setBusy(true);
        try {
          const response = await fetch('/api/admin/accounts/' + encodeURIComponent(account.uid) + '/publishing', {
            method:'PUT', headers, body:JSON.stringify({enabled})
          });
          if (!response.ok) throw new Error('تعذر تعديل صلاحية النشر');
          await load();
          setMessage(enabled ? 'تم منح صلاحية النشر.' : 'تم سحب صلاحية النشر.');
        } catch(error) {setMessage((error as Error).message);} finally {setBusy(false);}
      }}/>نشر الأخبار والإعلانات</label>}
    {account?.uid === user?.uid ? <p>حساب مسؤول البوابة محمي من التعطيل وتغيير الصلاحية من هذه الشاشة.</p> : <form key={'account-' + selected} onSubmit={save} className="grid gap-3 sm:grid-cols-2">
      {!account && <>
        <label>الاسم<input name="displayName" required maxLength={120} className={field} /></label>
        <label>البريد الإلكتروني<input name="email" required type="email" className={field} /></label>
        <label>كلمة المرور الأولية<input name="password" required minLength={12} type="password" autoComplete="new-password" className={field} /></label>
      </>}
      <label>المكتب<select name="officeId" required defaultValue={account?.officeId ?? ''} className={field}>
        <option value="">اختر المكتب</option>{offices.map(office => <option key={office.id} value={office.id}>{office.nameAr}</option>)}
      </select></label>
      <label>الدور<select name="role" defaultValue={account?.role ?? 'clerk'} className={field}>
        <option value="clerk">موظف مراسلات</option><option value="manager">مدير</option><option value="reader">مطّلع</option>
      </select></label>
      <label>الحالة<select name="isActive" defaultValue={String(account?.isActive ?? false)} className={field}>
        <option value="false">معطّل</option><option value="true">نشط</option>
      </select></label>
      <label className="sm:col-span-2">سبب التغيير<textarea name="reason" required maxLength={1000} className={field} /></label>
      <button disabled={busy} className="rounded-lg bg-emerald-800 p-2 text-white disabled:opacity-50">حفظ الحساب</button>
    </form>}
    {account && account.uid !== user?.uid && <PasswordForm key={'password-' + account.uid} accountId={account.uid} />}
    {message && <p role="status">{message}</p>}
  </section>;
}

