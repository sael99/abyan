import { useState, type FormEvent } from 'react';
import { useAuth } from '../context/AuthContext';

export function PasswordForm({ accountId }: { accountId?: string }) {
  const { token, logout } = useAuth();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const field = 'block w-full rounded-lg border border-slate-300 p-2';
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const { currentPassword, password, confirmation, reason } = Object.fromEntries(new FormData(form));
    if (password !== confirmation) { setMessage('كلمتا المرور غير متطابقتين.'); return; }
    setBusy(true);
    setMessage('');
    try {
      const url = accountId ? '/api/admin/accounts/' + encodeURIComponent(accountId) + '/password' : '/api/auth/password';
      const response = await fetch(url, {
        method: 'PUT', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, password, reason }),
      });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || 'تعذر تغيير كلمة المرور.');
      form.reset();
      if (accountId) setMessage('تغيّرت كلمة المرور وانتهت جلسات الحساب.');
      else await logout();
    } catch (error) { setMessage((error as Error).message); }
    finally { setBusy(false); }
  }
  return <form onSubmit={submit} className="mx-auto max-w-2xl space-y-3 rounded-xl border bg-white p-5">
    <h2 className="font-bold">{accountId ? 'إعادة تعيين كلمة المرور' : 'تغيير كلمة المرور'}</h2>
    {accountId ? <label>السبب<textarea name="reason" required maxLength={1000} className={field}/></label>
      : <label>كلمة المرور الحالية<input name="currentPassword" type="password" autoComplete="current-password" required maxLength={128} className={field}/></label>}
    <label>كلمة المرور الجديدة<input name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={128} className={field}/></label>
    <label>تأكيد كلمة المرور<input name="confirmation" type="password" autoComplete="new-password" required minLength={12} maxLength={128} className={field}/></label>
    <button disabled={busy} className="rounded-lg bg-emerald-800 px-4 py-2 text-white">حفظ كلمة المرور</button>
    {message && <p role="status">{message}</p>}
  </form>;
}
