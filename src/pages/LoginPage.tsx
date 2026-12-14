const citizenPortalUrl = import.meta.env.VITE_ABYAN_CITIZEN_URL || (import.meta.env.DEV ? 'http://127.0.0.1:5174/citizen' : '/citizen/');

import { ArrowRight, CheckCircle2, FileText, Info, Lock, Mail, Shield } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { emulatorDemoPin } from '../firebaseClient';
import type { Office } from '../types';

const staffEmail = (officeId: string, role: 'manager' | 'secretary') =>
  officeId.replaceAll('_', '-') + '.' + role + '@abyan.example';

export const LoginPage: React.FC = () => {
  const { login, loginByOffice, postgresAuth, demoMode } = useAuth();
  const [offices, setOffices] = useState<Office[]>([]);
  const [officeId, setOfficeId] = useState('');
  const [officeRole, setOfficeRole] = useState<'manager' | 'clerk' | ''>('');
  const [loginWithEmail, setLoginWithEmail] = useState(false);
  const [selectedAccount, setSelectedAccount] = useState('');
  const [officesError, setOfficesError] = useState('');
  const listedOffices = offices.filter(office => !['digital_portal', 'sensitive_complaints'].includes(office.id));
  const useOfficeLogin = postgresAuth && !loginWithEmail;

  useEffect(() => {
    if (!postgresAuth) return;
    const controller = new AbortController();
    fetch('/api/offices', { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error();
        const data: { offices: Office[] } = await response.json();
        setOffices(data.offices.sort((a, b) => a.nameAr.localeCompare(b.nameAr, 'ar')));
      })
      .catch(() => {
        if (!controller.signal.aborted) setOfficesError('تعذّر تحميل المكاتب. يمكنك تسجيل الدخول بالبريد الإلكتروني.');
      });
    return () => controller.abort();
  }, [postgresAuth]);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const showDemoAccounts = demoMode || emulatorDemoPin;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password || (useOfficeLogin ? !officeId || !officeRole : !email)) {
      setError(useOfficeLogin ? 'اختر المكتب ونوع الحساب وأدخل كلمة المرور.' : 'يرجى إدخال البريد الإلكتروني وكلمة المرور.');
      return;
    }

    setError(null);
    setLoading(true);
    try {
      if (useOfficeLogin && officeRole) await loginByOffice({ officeId, role: officeRole }, password);
      else await login(email, password);
    } catch (err: unknown) {
      const e = err as Error;
      setError(e.message || 'فشل تسجيل الدخول');
    } finally {
      setLoading(false);
    }
  };

  const [demoAccounts, setDemoAccounts] = useState<{ email: string; name: string; office: string; role: string }[]>([]);
  const [publicSettings, setPublicSettings] = useState({ supportContact: '', loginNotice: '' });
  useEffect(() => { fetch('/api/public-settings').then(res => res.ok ? res.json() : null).then(data => { if (data) setPublicSettings(data); }).catch(() => {}); }, []);
  const [accountsError, setAccountsError] = useState('');
  const roles: Record<string, string> = { platform_admin: 'مسؤول البوابة الرقمية', manager: 'مدير', clerk: 'موظف مراسلات', reader: 'مطّلع' };
  useEffect(() => {
    if (!showDemoAccounts) return;
    const controller = new AbortController();
    const refresh = async () => {
      try {
        const response = await fetch('/api/demo/users-list', { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error('تعذّر تحميل قائمة الحسابات.');
        setDemoAccounts((await response.json()).users);
        setAccountsError('');
      } catch (error) {
        if (!controller.signal.aborted) setAccountsError((error as Error).message);
      }
    };
    void refresh();
    const timer = window.setInterval(refresh, 5000);
    window.addEventListener('focus', refresh);
    return () => { controller.abort(); window.clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, [showDemoAccounts]);
  const demoOffices = [...new Set(demoAccounts.map(account => account.office))];

  return (
    <div className="correspondence-login min-h-screen bg-linear-to-b from-slate-100 via-slate-50 to-slate-200 flex flex-col justify-center py-12 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        {publicSettings.loginNotice && <p className="p-3 text-center" role="status">{publicSettings.loginNotice}</p>}
        {publicSettings.supportContact && <p className="text-center">الدعم: {publicSettings.supportContact}</p>}
        {/* الشعار والختم الرسمي */}
        <div className="flex justify-center">
          <div className="w-16 h-16 rounded-2xl bg-emerald-800 text-amber-300 flex items-center justify-center shadow-lg border-2 border-emerald-950">
            <FileText className="w-9 h-9" />
          </div>
        </div>
        <h2 className="mt-4 text-center text-2xl font-extrabold text-slate-900 tracking-tight font-serif">
          منصة أبين للمراسلات الحكومية
        </h2>
        <p className="mt-1 text-center text-xs font-semibold text-slate-600">
          الجمهورية اليمنية - السلطة المحلية بمحافظة أبين
        </p>
        <p className="mt-0.5 text-center text-[11px] text-slate-500">
          البوابة الرسمية لتداول المخاطبات والمذكرات الإدارية بين مكاتب المحافظة
        </p>
      </div>

      <div className="mt-6 sm:mx-auto sm:w-full sm:max-w-md px-4">
        <div className="correspondence-login-card bg-white py-8 px-6 shadow-xl rounded-2xl border border-slate-200 sm:px-10">
          {accountsError && <p role="status" className="mb-3 text-sm text-rose-800">{accountsError}</p>}
          {error && (
            <div className="mb-5 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-medium flex items-start gap-2">
              <Shield className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
              <p>{error}</p>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            {useOfficeLogin ? <>
              <div>
                <label htmlFor="login-office" className="mb-1.5 block text-xs font-bold text-slate-800">المكتب أو الجهة</label>
                <select id="login-office" required value={officeId} onChange={event => {
                  setOfficeId(event.target.value);
                  setOfficeRole('');
                  setError(null);
                }} className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                  <option value="">{offices.length ? 'اختر المكتب أو الجهة' : 'جارٍ تحميل دليل المكاتب…'}</option>
                  {offices.map(office => <option key={office.id} value={office.id}>{office.nameAr}</option>)}
                </select>
                {officesError && <p role="status" className="mt-1 text-xs text-rose-800">{officesError}</p>}
              </div>
              <div>
                <label htmlFor="login-office-role" className="mb-1.5 block text-xs font-bold text-slate-800">نوع الحساب</label>
                <select id="login-office-role" required disabled={!officeId} value={officeRole}
                  onChange={event => setOfficeRole(event.target.value as 'manager' | 'clerk' | '')}
                  className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-50">
                  <option value="">اختر نوع الحساب</option>
                  <option value="manager">مدير المكتب</option>
                  <option value="clerk">السكرتير</option>
                </select>
              </div>
            </> : <>
            {postgresAuth && !showDemoAccounts && <div>
              <label htmlFor="login-staff-account" className="mb-1.5 block text-xs font-bold text-slate-800">اختر حساب الموظف</label>
              <select id="login-staff-account" value={selectedAccount} disabled={loading || !listedOffices.length}
                onChange={event => {
                  setSelectedAccount(event.target.value);
                  setEmail(event.target.value);
                  setPassword('');
                  setError(null);
                }} className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                <option value="">{listedOffices.length ? 'اختر حسابًا من القائمة' : officesError ? 'قائمة الحسابات غير متاحة' : 'جارٍ تحميل قائمة الحسابات…'}</option>
                <option value="governor@abyan.example">المحافظ</option>
                {listedOffices.map(office => <optgroup key={office.id} label={office.nameAr}>
                  <option value={staffEmail(office.id, 'manager')}>مدير — {office.nameAr}</option>
                  <option value={staffEmail(office.id, 'secretary')}>سكرتير — {office.nameAr}</option>
                </optgroup>)}
              </select>
              {officesError && <p role="status" className="mt-1 text-xs text-rose-800">{officesError}</p>}
            </div>}
            <div>
              <label htmlFor="login-account" className="mb-1.5 block text-xs font-bold text-slate-800">
                {showDemoAccounts ? 'حساب الموظف' : 'البريد الإلكتروني'}
              </label>
              {showDemoAccounts ? (
                <select
                  id="login-account"
                  value={email}
                  onChange={event => setEmail(event.target.value)}
                  required
                  className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">{demoAccounts.length ? 'اختر الحساب' : 'لا توجد حسابات معروضة'}</option>
                  {demoOffices.map(office => (
                    <optgroup key={office} label={office}>
                      {demoAccounts.filter(account => account.office === office).map(account => (
                        <option key={account.email} value={account.email}>{roles[account.role] ?? account.role} — {account.name} · {account.email}</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              ) : (
                <div className="relative rounded-md shadow-xs">
                  <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
                    <Mail className="h-4 w-4 text-slate-400" />
                  </div>
                  <input id="login-account" type="email" dir="ltr" value={email}
                    onChange={event => { setEmail(event.target.value); setSelectedAccount(''); setPassword(''); setError(null); }} autoComplete="username" placeholder="name@abyan.example" required
                    className="block w-full rounded-lg border border-slate-300 py-2 pl-3 pr-10 text-sm" />
                </div>
              )}
            </div>
            </>}
            {postgresAuth && <button type="button" disabled={loading} onClick={() => {
              setLoginWithEmail(value => !value);
              setError(null);
              setPassword('');
            }} className="text-xs font-semibold text-emerald-800 underline">
              {useOfficeLogin ? 'الدخول بالبريد الإلكتروني' : 'الدخول باختيار المكتب'}
            </button>}

            <div>
              <label htmlFor="login-password" className="block text-xs font-bold text-slate-800 mb-1.5">{emulatorDemoPin ? 'رمز الدخول' : 'كلمة المرور الرسمية'}</label>
              <div className="relative rounded-md shadow-xs">
                <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-slate-400">
                  <Lock className="h-4 w-4" />
                </div>
                <input
                  id="login-password"
                  autoComplete="current-password"
                  type="password"
                  inputMode={emulatorDemoPin ? 'numeric' : undefined}
                  dir="ltr"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  required
                  className="block w-full pr-10 pl-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-emerald-600 focus:border-emerald-600 transition"
                />
              </div>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 border border-transparent rounded-lg shadow-sm text-sm font-bold text-white bg-emerald-800 hover:bg-emerald-900 focus:outline-hidden focus:ring-2 focus:ring-offset-2 focus:ring-emerald-600 disabled:opacity-50 cursor-pointer transition"
              >
                {loading ? 'جاري التحقق من الهوية...' : 'تسجيل الدخول إلى المنظومة'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </form>

          {citizenPortalUrl && <a href={citizenPortalUrl} className="mt-5 block text-center text-sm font-semibold text-emerald-900 underline">
            الشكاوى والمقترحات
          </a>}
          <div className="mt-6 pt-5 border-t border-slate-100 text-[11px] text-slate-500 space-y-2">
            <div className="flex items-start gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
              <p>يتم التحقق الصارم من توكن الجلسة وملف المستخدم الفعال الصادر من المشغّل مع كل طلب.</p>
            </div>
            <div className="flex items-start gap-1.5">
              <Info className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
              <p>استخدم بيانات الدخول التي سلّمها لك مسؤول المنصة.</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
