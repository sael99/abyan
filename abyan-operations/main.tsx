import {notifyAndroid} from './androidAccount';
import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpLeft, Bell, ClipboardList, FileCheck2, FileText, LayoutDashboard, LogOut, Map, Repeat2, Shield, ChartNoAxesColumn } from 'lucide-react';
import { createRoot } from 'react-dom/client';
import { client, type Session } from './client';
import { AccountAdmin } from './account-admin';
import { AccessReviews, Delegations, Exceptions, Letters } from './administration';
import { Circulars, Permits, Verify } from './documents';
import { Assignments, Handovers, Reports } from './coordination';
import { OperationsMap } from './offline-map';
import { IncidentDetails, Incidents } from './incidents';
import { roles, scopeLabels, type Account, type Unit } from './model';
import { Form, Pending, useResource, value } from './ui';
import './style.css';
import { ScopeLabels } from './scope-labels';

const nav = [
  ['tasks', 'صندوق المهام', LayoutDashboard], ['incidents', 'البلاغات', ClipboardList],
  ['assignments', 'التكليفات', FileCheck2],
  ['circulars', 'التعاميم', FileText], ['permits', 'التصاريح', FileCheck2],
  ['letters', 'الوارد والصادر', FileText], ['delegations', 'الإنابة', Shield],
  ['exceptions', 'الاستثناءات', ClipboardList], ['access-reviews', 'مراجعة الصلاحيات', Shield],
  ['map', 'الخريطة', Map], ['reports', 'التقارير', ChartNoAxesColumn], ['handovers', 'المناوبات', Repeat2],
] as const;
const adminNav = [['users', 'إدارة المستخدمين', Shield], ['access-reviews', 'طلبات سحب الصلاحيات', ClipboardList]] as const;
const portal = import.meta.env.VITE_ABYAN_PORTAL_URL || 'http://127.0.0.1:3000';
const basePath = import.meta.env.BASE_URL.slice(0, -1);
const readRoute = () => window.location.pathname.slice(basePath.length) || '/';
const sessionKey = 'abyan-operations-session';
const publicApi = client();
function SignIn({ done }: { done: (session: Session) => void }) {
  const options = useResource(() => publicApi<{ demoLogin: boolean; accounts: Pick<Account, 'id' | 'name'>[] }>('/login-options'), []);
  return <main className="login">
    <div className="login-brand"><div className="mark"><Shield size={28} /></div><div><strong>بوابة أبين الرقمية</strong><small>غرف العمليات</small></div></div>
    <section className="panel login-panel"><span className="pill amber">بيئة تجريبية</span>
      <h1>تسجيل الدخول</h1><p className="muted">أدخل بيانات حسابك للوصول إلى مساحة غرف العمليات.</p>
      {options.result ? <Form label="تسجيل الدخول" submit={async data => {
        done(await publicApi<Session>('/session', 'POST', { username: value(data, 'username'), password: value(data, 'password') }));
      }}>
        {options.result.demoLogin ? <label>الحساب<select name="username" autoComplete="username" defaultValue="" required>
          <option value="" disabled>اختر حسابًا</option>
          {options.result.accounts.map(account => <option key={account.id} value={account.id}>{account.name} · {account.id}</option>)}
        </select></label> : <label>اسم المستخدم<input name="username" autoComplete="username" dir="ltr" maxLength={60} required /></label>}
        {options.result.demoLogin && <p className="muted">كلمة المرور التجريبية لجميع الحسابات <bdi>12345</bdi></p>}
        <label>كلمة المرور<input name="password" type="password" autoComplete="current-password" dir="ltr" maxLength={128} required /></label>
      </Form> : <Pending error={options.error} retry={options.refresh} />}
    </section>
    <a className="portal-link" href={portal}>العودة إلى بوابة أبين الرقمية <ArrowUpLeft size={15} /></a>
  </main>;
}

function App() {
  const [route, setRoute] = useState(readRoute);
  const [query, setQuery] = useState(window.location.search);
  const [token, setToken] = useState(() => sessionStorage.getItem(sessionKey) ?? '');
  const [user, setUser] = useState<Account>();
  const api = useMemo(() => client(token), [token]);
  useEffect(() => {
    const sync = () => { setRoute(readRoute()); setQuery(window.location.search); };
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);
  useEffect(() => {
    if (!token) return;
    let active = true;
    api<Account>('/session').then(account => { if (active) { setUser(account); notifyAndroid({channel:'operations',session:token}); } }, () => { if (active) clearSession(); });
    return () => { active = false; };
  }, [api, token]);
  function go(path: string) {
    window.history.pushState(null, '', basePath + path);
    setRoute(readRoute());
    setQuery(window.location.search);
  }
  function clearSession() {
    notifyAndroid({channel:'operations',logout:true});
    sessionStorage.removeItem(sessionKey);
    setUser(undefined);
    setToken('');
  }
  const directory = useResource(() => token ? api<Unit[]>('/organization') : Promise.resolve([]), [api, token]);
  const labels = scopeLabels(directory.result ?? []);
  if (route.startsWith('/verify/')) return <Verify api={publicApi} token={route.slice('/verify/'.length)} />;
  if (!token) return <SignIn done={session => {
    sessionStorage.setItem(sessionKey, session.token); setUser(session.user); setToken(session.token);
  }} />;
  if (!user) return <main className="standalone"><Pending error="" retry={() => undefined} /></main>;
  const requested = route.split('/')[1];
  const section = user.role === 'admin' ? (requested === 'access-reviews' ? requested : 'users') : requested || 'tasks';
  const id = route.split('/')[2];
  const open = (incident: string) => go('/incidents/' + incident);
  const district = new URLSearchParams(query).get('q') ?? '';
  return <ScopeLabels.Provider value={labels}><div className="shell">
    <aside className="sidebar">
      <a href={portal} className="brand"><div className="mark"><Shield size={23} /></div><div><strong>بوابة أبين الرقمية</strong><small>غرف العمليات</small></div></a>
      <nav aria-label="وحدات غرف العمليات">{(user.role === 'admin' ? adminNav : nav.filter(([name]) => name !== 'access-reviews' || user.role === 'supervisor')).map(([name, label, Icon]) => <a key={name} href={'/' + name} aria-current={section === name ? 'page' : undefined}
        onClick={event => { if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) { event.preventDefault(); go('/' + name); } }}>
        <Icon size={19} /> {label}
      </a>)}</nav>
      <a className="sidebar-portal" href={portal}>بوابة أبين الرقمية <ArrowUpLeft size={16} /></a>
    </aside>
    <div className="workspace">
      <header className="topbar"><div className="top-context"><Bell size={17} /> {user.role === 'admin' ? 'إدارة النظام' : labels[user.room] ?? user.room} <span className="pill amber">بيانات تجريبية</span></div>
        <div className="profile"><div><strong>{user.name}</strong><small>{roles[user.role]}</small></div>
          <button className="ghost" onClick={async () => {
            try { await api('/session', 'DELETE'); } finally { clearSession(); }
          }}><LogOut size={16} /> خروج</button></div>
      </header>
      <main className="content">
        {section === 'access-reviews' && (user.role === 'admin' || user.role === 'supervisor')
          ? <AccessReviews api={api} admin={user.role === 'admin'} />
          : user.role === 'admin' ? <AccountAdmin api={api} />
          : section === 'incidents' && id ? <IncidentDetails key={id} id={id} api={api} back={() => go('/incidents')} />
          : section === 'circulars' ? <Circulars api={api} user={user} />
          : section === 'permits' ? <Permits api={api} user={user} />
          : section === 'map' ? <OperationsMap key={user.id} accountId={user.id} api={api} />
          : section === 'reports' ? <Reports api={api} />
          : section === 'letters' ? <Letters api={api} user={user} />
          : section === 'delegations' ? <Delegations api={api} user={user} />
          : section === 'exceptions' ? <Exceptions api={api} user={user} />
          : section === 'assignments' ? <Assignments api={api} />
          : section === 'handovers' ? <Handovers api={api} user={user} />
          : <Incidents key={section + query} api={api} user={user} tasks={section !== 'incidents'} open={open} initialQuery={district} />}
      </main>
    </div>
  </div></ScopeLabels.Provider>;
}

createRoot(document.getElementById('root')!).render(<App />);





