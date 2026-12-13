import { PasswordForm } from './components/PasswordForm';
import { HomepageAdminPage } from './pages/HomepageAdminPage';
import { ContentAdminPage } from './pages/ContentAdminPage';
import { LetterFollowup } from './components/LetterFollowup';
import { OfficesContext } from './context/OfficesContext';
import { OfficeAdminPage, TechnicalSettingsPage } from './pages/OfficeAdminPage';
import { AccountAdminPage } from './pages/AccountAdminPage';
import { BulletinAdminPage } from './pages/BulletinAdminPage';
import React, { useEffect, useState } from 'react';
import { LetterVerificationModal } from './components/LetterVerificationModal';
import { Navbar } from './components/Navbar';
import { ServiceStatusAlert } from './components/ServiceStatusAlert';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AnalyticsDashboardPage } from './pages/AnalyticsDashboardPage';
import { CaseArchivePage, WorkItemsPage } from './pages/CaseWorkspacePages';
import { ArchivePage } from './pages/ArchivePage';
import { AuditLogPage } from './pages/AuditLogPage';
import { InboxPage } from './pages/InboxPage';
import { LetterDetailsPage } from './pages/LetterDetailsPage';
import { LoginPage } from './pages/LoginPage';
import { NewLetterPage } from './pages/NewLetterPage';
import { OutboxPage } from './pages/OutboxPage';
import { Office } from './types';
import { CitizenDesk } from './pages/CitizenDesk';

const AppContent: React.FC = () => {
  const { user, loading, token, statusInfo } = useAuth();
  const [currentTab, setCurrentTab] = useState<string>(() => new URLSearchParams(location.search).has('citizen') ? 'citizen' : 'inbox');
  const [selectedLetterId, setSelectedLetterId] = useState<string | null>(() => {
    const id = new URLSearchParams(location.search).get('letter');
    return id && /^[A-Za-z0-9_-]{1,160}$/.test(id) ? id : null;
  });
  useEffect(() => {
    const url = new URL(location.href);
    if (!url.searchParams.has('letter')) return;
    if (selectedLetterId) url.searchParams.set('letter', selectedLetterId);
    else url.searchParams.delete('letter');
    history.replaceState(history.state, '', url);
  }, [selectedLetterId]);
  const [offices, setOffices] = useState<Office[]>([]);
  const [showVerificationModal, setShowVerificationModal] = useState<boolean>(false);
  const [verificationRef, setVerificationRef] = useState<string>('');

  const refreshOffices = async () => {
    const response = await fetch('/api/offices');
    if (!response.ok) throw new Error('تعذر تحميل المكاتب');
    setOffices((await response.json()).offices);
  };
  useEffect(() => {
    const refresh = () => { void refreshOffices().catch(console.warn); };
    window.addEventListener('focus', refresh);
    const timer = window.setInterval(refresh, 5000);
    return () => { window.removeEventListener('focus', refresh); window.clearInterval(timer); };
  }, []);
  // Fetch offices registry once
  useEffect(() => {
    fetch('/api/offices')
      .then((res) => res.json())
      .then((data) => {
        if (data.offices) setOffices(data.offices);
      })
      .catch((err) => console.warn('Failed to fetch offices:', err));

    // Check if URL has ?verify=ABY-000001
    const params = new URLSearchParams(window.location.search);
    const verifyParam = params.get('verify');
    if (verifyParam) {
      setVerificationRef(verifyParam);
      setShowVerificationModal(true);
    }
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-100 flex flex-col items-center justify-center p-4">
        <div className="w-12 h-12 border-4 border-emerald-800 border-t-transparent rounded-full animate-spin mb-4"></div>
        <h2 className="text-sm font-bold text-slate-800">جاري تحميل منصة أبين للمراسلات الحكومية...</h2>
        <p className="text-xs text-slate-500 mt-1">التحقق من جلسة الدخول وتوافق الخدمات السحابية</p>
      </div>
    );
  }

  // If user is not logged in, but opened a verify link, allow public verification modal over login
  if (!user) {
    return (
      <>
        {showVerificationModal && (
          <LetterVerificationModal
            initialRef={verificationRef}
            onClose={() => setShowVerificationModal(false)}
          />
        )}
        <LoginPage />
      </>
    );
  }

  if (user.mustChangePassword) {
    return <main dir="rtl" className="correspondence-gate min-h-screen space-y-4 bg-slate-100 p-5">
      <p className="mx-auto max-w-2xl rounded-lg bg-amber-50 p-4 text-amber-900">غيّر كلمة المرور الأولية قبل استخدام المنصة. ستسجّل الدخول مرة أخرى بكلمة المرور الجديدة.</p>
      <PasswordForm />
    </main>;
  }

  const handleSelectLetter = (letterId: string) => {
    setSelectedLetterId(letterId);
  };

  const handleBackToList = () => {
    setSelectedLetterId(null);
  };

  const handleCreatedLetter = (letterId: string) => {
    setSelectedLetterId(letterId);
  };

  return (
    <OfficesContext.Provider value={offices}><div className="correspondence-glass min-h-screen bg-slate-100/70 text-slate-900 flex flex-col font-sans selection:bg-emerald-600 selection:text-white">
      <ServiceStatusAlert />

      {/* Public / Private letter verification modal */}
      {showVerificationModal && (
        <LetterVerificationModal
          initialRef={verificationRef}
          onClose={() => {
            setShowVerificationModal(false);
            setVerificationRef('');
          }}
        />
      )}

      <Navbar
        currentTab={selectedLetterId ? '' : currentTab}
        onSelectTab={(tab) => {
          setSelectedLetterId(null);
          setCurrentTab(tab);
        }}
        onSelectLetter={handleSelectLetter}
        onOpenVerification={() => {
          setVerificationRef('');
          setShowVerificationModal(true);
        }}
      >
        <main className="correspondence-main min-w-0 w-full py-6">
          {selectedLetterId ? (
            <>
              {statusInfo?.firestoreDatabaseId === 'PostgreSQL' && <LetterFollowup key={selectedLetterId} letterId={selectedLetterId} />}
            <LetterDetailsPage
              key={selectedLetterId}
              letterId={selectedLetterId}
              onOpenLetter={handleSelectLetter}
              offices={offices}
              onBack={handleBackToList}
            />
            </>
          ) : (
            <>
              {currentTab === 'inbox' && <InboxPage onSelectLetter={handleSelectLetter} />}
              {currentTab === 'outbox' && (
                <OutboxPage
                  onSelectLetter={handleSelectLetter}
                  onNewLetter={() => setCurrentTab('new')}
                />
              )}
              {currentTab === 'work' && <WorkItemsPage offices={offices} onOpenLetter={handleSelectLetter} />}
              {currentTab === 'case-archive' && <CaseArchivePage offices={offices} onOpenLetter={handleSelectLetter} />}
              {currentTab === 'archive' && <ArchivePage onSelectLetter={handleSelectLetter} />}
              {currentTab === 'analytics' && (
                <AnalyticsDashboardPage offices={offices} onSelectLetter={handleSelectLetter} />
              )}
              {currentTab === 'new' && (
                <NewLetterPage
                  offices={offices}
                  onCreated={handleCreatedLetter}
                  onCancel={() => setCurrentTab('outbox')}
                />
              )}
              {currentTab === 'offices' && user.canManageAccounts && <OfficeAdminPage offices={offices} onSaved={refreshOffices} />}
              {currentTab === 'settings' && user.canManageAccounts && <TechnicalSettingsPage />}
              {currentTab === 'password' && <PasswordForm />}
              {currentTab === 'accounts' && user.canManageAccounts && <AccountAdminPage offices={offices} />}
              {currentTab === 'homepage' && user.canManageAccounts && <HomepageAdminPage />}
              {currentTab === 'portal-directory' && user.canManageAccounts && <ContentAdminPage offices={offices} />}
              {currentTab === 'bulletins' && (user.canDelegatePublishing || user.canPublishBulletins) && token && <BulletinAdminPage token={token} />}
              {currentTab === 'audit' && <AuditLogPage />}
              {currentTab === 'citizen' && token && <CitizenDesk user={user} token={token} offices={offices} />}
            </>
          )}
        </main>
      </Navbar>

      <footer className="bg-white border-t border-slate-200 py-4 text-center text-xs text-slate-500">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <p>
            منظومة المراسلات الحكومية الموحدة • ديوان عام محافظة أبين • الجمهورية اليمنية
          </p>
          <div className="flex items-center gap-4 text-[11px] text-slate-400">
            <span>نطاق الربط: ديوان المحافظة والمكاتب التنفيذية والمديريات الـ 11</span>
            <span>•</span>
            <button
              onClick={() => {
                setVerificationRef('');
                setShowVerificationModal(true);
              }}
              className="text-emerald-700 hover:underline cursor-pointer"
            >
              التحقق من صحة وثيقة رسمية
            </button>
          </div>
        </div>
      </footer>
    </div></OfficesContext.Provider>
  );
};

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}
