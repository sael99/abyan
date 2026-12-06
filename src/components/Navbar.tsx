import {
  Archive,
  BarChart3,
  Building2,
  BookOpen,
  ChevronDown,
  ClipboardList,
  FolderArchive,
  FileEdit,
  FileText,
  Inbox,
  KeyRound,
  ListTodo,
  Menu,
  LogOut,
  Newspaper,
  PanelsTopLeft,
  PanelRightClose,
  PanelRightOpen,
  QrCode,
  Send,
  Settings,
  Shield,
  ShieldAlert,
  Users,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import type { WorkItem } from '../../shared/cases';
import { useAuth } from '../context/AuthContext';
import { NotificationCenter } from './NotificationCenter';
import { OfficeBadge } from './OfficeBadge';

interface NavbarProps {
  children: React.ReactNode;
  currentTab: string;
  onSelectTab: (tab: string) => void;
  onSelectLetter: (letterId: string) => void;
  onOpenVerification: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  children,
  currentTab,
  onSelectTab,
  onSelectLetter,
  onOpenVerification,
}) => {
  const { user, token, logout } = useAuth();
  const menuToggle = useRef<HTMLButtonElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [due, setDue] = useState(0);
  useEffect(() => {
    if (!token || !user || user.role === 'reader') return;
    const controller = new AbortController();
    const refresh = async () => {
      try {
        const response = await fetch('/api/work-items', { headers: { Authorization: 'Bearer ' + token }, signal: controller.signal });
        if (!response.ok) return;
        const { items }: { items: WorkItem[] } = await response.json();
        const withinDay = Date.now() + 86_400_000;
        setDue(items.filter(item => item.deadline && Date.parse(item.deadline) <= withinDay).length);
      } catch {
        // The work queue shows its own request errors.
      }
    };
    void refresh();
    const timer = window.setInterval(refresh, 60_000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [token, user?.role, currentTab]);

  if (!user) return null;

  const roleLabels: Record<string, { label: string; badge: string }> = {
    manager: { label: 'مدير المكتب', badge: 'bg-amber-100 text-amber-900 border-amber-300' },
    clerk: { label: 'موظف مراسلات', badge: 'bg-blue-100 text-blue-900 border-blue-300' },
    reader: { label: 'مطّلع ومفتش', badge: 'bg-slate-100 text-slate-800 border-slate-300' },
  };

  const roleInfo = (user.canManageAccounts ? { label: 'مسؤول البوابة الرقمية', badge: 'bg-blue-100 text-blue-900' } : roleLabels[user.role]) || {
    label: user.role,
    badge: 'bg-slate-100 text-slate-800 border-slate-300',
  };

  const officeItems = [
    { tab: 'inbox', label: 'صندوق الوارد', icon: Inbox },
    { tab: 'outbox', label: 'صندوق الصادر', icon: Send },
    { tab: 'archive', label: 'أرشيف المكتب', icon: Archive },
    ...(user.role !== 'reader' ? [{ tab: 'work', label: 'مطلوب مني', icon: ListTodo }] : []),
    ...(user.canManageAccounts || user.role === 'manager' || user.role === 'clerk'
      ? [{ tab: 'citizen', label: 'طلبات المواطنين', icon: ClipboardList }] : []),
    { tab: 'case-archive', label: 'أرشيف المعاملات الإلكترونية', icon: FolderArchive },
    { tab: 'analytics', label: 'لوحة المؤشرات والتقارير', icon: BarChart3 },
    ...(user.role !== 'reader' && user.officeId !== 'governor_finance'
      ? [{ tab: 'new', label: 'تحرير مراسلة جديدة', icon: FileEdit }] : []),
    ...(user.role === 'manager' || user.canManageAccounts
      ? [{ tab: 'audit', label: 'سجل التدقيق والرقابة', icon: ShieldAlert }] : []),
  ];

  const accountItems = [
    { tab: 'password', label: 'تغيير كلمة المرور', icon: KeyRound },
    ...(user.canManageAccounts ? [
      { tab: 'offices', label: 'إدارة المكاتب والفروع', icon: Building2 },
      { tab: 'settings', label: 'الإعدادات التقنية', icon: Settings },
      { tab: 'homepage', label: 'تحرير الصفحة الرئيسية', icon: PanelsTopLeft },
      { tab: 'portal-directory', label: 'تحرير دليل الخدمات والجهات', icon: BookOpen },
      { tab: 'bulletins', label: 'الأخبار والإعلانات', icon: Newspaper },
      { tab: 'accounts', label: 'إدارة الحسابات', icon: Users },
    ] : []),
  ];

  const itemClass = (sidebarCollapsed ? 'lg:justify-center lg:px-0 ' : '') +
    'flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-start text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-emerald-700';
  const sidebarAction = sidebarCollapsed ? 'توسيع القائمة الجانبية' : 'طي القائمة الجانبية';
  const itemLabelClass = sidebarCollapsed ? 'lg:sr-only' : undefined;
  const renderItem = ({ tab, label, icon: Icon }: { tab: string; label: string; icon: typeof Inbox }) => (
    <button
      key={tab}
      type="button"
      title={sidebarCollapsed ? label : undefined}
      aria-current={currentTab === tab ? 'page' : undefined}
      onClick={() => {
        setMenuOpen(false);
        onSelectTab(tab);
        if (menuOpen) menuToggle.current?.focus();
      }}
      className={itemClass + (currentTab === tab
        ? ' bg-emerald-100 text-emerald-950'
        : ' text-slate-700 hover:bg-slate-100 hover:text-slate-950')}
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className={itemLabelClass}>{label}</span>
      {tab === 'work' && due > 0 && (
        <span className={'ms-auto rounded-full bg-amber-100 px-2 text-xs text-amber-900' + (sidebarCollapsed ? ' lg:sr-only' : '')} title="إجراءات متأخرة أو مستحقة خلال يوم">{due}</span>
      )}
    </button>
  );

  return (
    <>
      <header className="bg-white border-b border-slate-200 sticky top-0 z-40 shadow-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex min-h-18 items-center justify-between gap-2 py-2">
            {/* الشعار والهوية الرسمية لمحافظة أبين */}
            <div className="flex items-center gap-3">
              <div className="hidden sm:flex w-10 h-10 rounded-lg bg-emerald-800 text-amber-400 items-center justify-center font-bold text-lg shadow-sm border border-emerald-950">
                <FileText className="w-5 h-5 text-amber-300" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-base font-bold text-slate-900 leading-tight">
                    منصة أبين للمراسلات الحكومية
                  </h1>
                  <span className="hidden sm:inline text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.2 rounded font-medium border border-emerald-200">
                    رسمي
                  </span>
                </div>
                <p className="text-xs text-slate-500 font-medium">
                  الجمهورية اليمنية - السلطة المحلية بمحافظة أبين
                </p>
              </div>
            </div>

            {/* التنبيهات وبيانات المستخدم الحالي والمكتب والدور */}
            <div className="flex items-center gap-3">
              {/* زر التحقق السريع من الوثائق بالباركود */}
              <button
                onClick={onOpenVerification}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-emerald-50 hover:text-emerald-800 rounded-lg border border-slate-300 transition-colors cursor-pointer"
                title="فحص وثيقة رسمية"
              >
                <QrCode className="w-4 h-4 text-emerald-700" />
                <span className="hidden lg:inline">فحص وثيقة (QR)</span>
              </button>

              {/* مركز الإشعارات اللحظية */}
              <NotificationCenter onSelectLetter={onSelectLetter} />

              <div className="hidden lg:flex flex-col items-end">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-slate-900">{user.displayName}</span>
                  <span className={`text-[11px] px-2 py-0.5 rounded-full font-semibold border ${roleInfo.badge}`}>
                    {roleInfo.label}
                  </span>
                </div>
                <div className="mt-0.5">
                  <OfficeBadge officeId={user.officeId} variant="full" />
                </div>
              </div>

              <button
                onClick={logout}
                title="تسجيل الخروج"
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-red-50 hover:text-red-700 hover:border-red-200 rounded-lg border border-slate-300 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span className="hidden md:inline">خروج</span>
              </button>
            </div>
          </div>

        </div>
      </header>
      <div dir="rtl" className={'mx-auto w-full max-w-[100rem] flex-1 px-3 sm:px-6 lg:grid lg:items-start lg:gap-6 ' +
        (sidebarCollapsed ? 'lg:grid-cols-[4.5rem_minmax(0,1fr)]' : 'lg:grid-cols-[15rem_minmax(0,1fr)] xl:grid-cols-[17rem_minmax(0,1fr)]')}>
        <aside className="mt-4 rounded-xl border border-slate-200 bg-white shadow-xs lg:sticky lg:top-24 lg:mt-6 lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto">
          <button
            ref={menuToggle}
            type="button"
            aria-controls="workspace-navigation"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(open => !open)}
            className="flex w-full items-center gap-2 rounded-xl px-4 py-3 text-start text-sm font-bold text-emerald-950 focus-visible:outline-2 focus-visible:outline-emerald-700 lg:hidden"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
            قائمة التنقل
            <ChevronDown className={'ms-auto h-4 w-4 transition-transform' + (menuOpen ? ' rotate-180' : '')} aria-hidden="true" />
          </button>
          <div className="hidden border-b border-slate-100 p-2 lg:block">
            <button
              type="button"
              title={sidebarAction}
              aria-label={sidebarAction}
              onClick={() => setSidebarCollapsed(collapsed => !collapsed)}
              className={itemClass + ' text-emerald-900 hover:bg-emerald-50'}
            >
              {sidebarCollapsed
                ? <PanelRightOpen className="h-5 w-5 shrink-0" aria-hidden="true" />
                : <PanelRightClose className="h-5 w-5 shrink-0" aria-hidden="true" />}
              <span className={itemLabelClass}>{sidebarAction}</span>
            </button>
          </div>
          <nav id="workspace-navigation" aria-label="أقسام منصة المراسلات" className={(menuOpen ? 'block' : 'hidden') + ' p-2 lg:block'}>
            {officeItems.map(renderItem)}
            {(import.meta.env.VITE_ABYAN_OPERATIONS_URL || import.meta.env.DEV) && (
              <a href={import.meta.env.VITE_ABYAN_OPERATIONS_URL || 'http://127.0.0.1:3100'} title={sidebarCollapsed ? 'غرف العمليات' : undefined} className={itemClass + ' text-slate-700 hover:bg-slate-100'}>
                <Shield className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className={itemLabelClass}>غرف العمليات</span>
              </a>
            )}
            <div className="mt-2 border-t border-slate-200 pt-2">
              {accountItems.map(renderItem)}
            </div>
          </nav>
        </aside>
        {children}
      </div>
    </>
  );
};
