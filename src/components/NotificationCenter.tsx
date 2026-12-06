import { AlertCircle, Bell, Check, Clock, FileText, Send } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { AppNotification } from '../types';

interface NotificationCenterProps {
  onSelectLetter: (letterId: string) => void;
}

export const NotificationCenter: React.FC<NotificationCenterProps> = ({ onSelectLetter }) => {
  const { user, token, statusInfo } = useAuth();
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const fetchNotifications = async () => {
    if (!token) return;
    try {
      setLoading(true);
      const res = await fetch('/api/notifications', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setNotifications(data.notifications || []);
      }
    } catch (err) {
      console.warn('Failed to fetch notifications:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!token) return;
    if (statusInfo?.firestoreDatabaseId !== 'PostgreSQL') {
      void fetchNotifications();
      const interval = setInterval(fetchNotifications, 15000);
      return () => clearInterval(interval);
    }
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function subscribe() {
      let nextDelay = 300;
      try {
        const response = await fetch('/api/notifications/stream', {
          headers: { Authorization: 'Bearer ' + token }, signal: controller.signal,
        });
        if (!response.ok || !response.body) throw new Error('Notification stream unavailable');
        const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = '';
        try {
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += value;
            const events = buffer.split('\n\n');
            buffer = events.pop() ?? '';
            for (const event of events) {
              if (event.startsWith('data: ') && !controller.signal.aborted) {
                setNotifications(JSON.parse(event.slice(6)).notifications);
              }
            }
          }
        } finally { reader.releaseLock(); }
      } catch {
        nextDelay = 5000;
        if (!controller.signal.aborted) void fetchNotifications();
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(subscribe, nextDelay);
      }
    }
    void subscribe();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [token, user?.officeId, statusInfo?.firestoreDatabaseId]);

  // Close when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleMarkAsRead = async (notif: AppNotification) => {
    if (!notif.isRead && token) {
      try {
        const response = await fetch(`/api/notifications/${notif.id}/read`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) throw new Error('Could not mark notification read');
        setNotifications(prev =>
          prev.map(n => (n.id === notif.id ? { ...n, isRead: true } : n))
        );
      } catch (err) {
        console.warn('Failed to mark read:', err);
      }
    }
    setIsOpen(false);
    if (notif.citizenReference) {
      const url = new URL(location.href);
      url.search = '';
      url.searchParams.set('citizen', notif.citizenReference);
      location.assign(url);
    } else {
      onSelectLetter(notif.letterId);
    }
  };

  const unreadCount = notifications.filter(n => !n.isRead).length;

  return (
    <div className="relative" ref={containerRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="relative p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors focus:outline-none"
        title="مركز الإشعارات اللحظية"
        aria-label="الإشعارات"
      >
        <Bell className="w-5 h-5" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-red-600 text-[10px] font-bold text-white shadow-md animate-bounce">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="absolute left-0 mt-2 w-80 sm:w-96 rounded-xl bg-white shadow-2xl border border-slate-200 z-50 overflow-hidden text-right">
          <div className="flex items-center justify-between px-4 py-3 bg-slate-900 text-white border-b border-slate-800">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-emerald-400" />
              <span className="font-bold text-sm">مركز التنبيهات الرسمية</span>
            </div>
            <span className="text-xs text-slate-300 bg-slate-800 px-2 py-0.5 rounded">
              {unreadCount} غير مقروء
            </span>
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
            {loading && notifications.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-500">جاري تحميل الإشعارات...</div>
            ) : notifications.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-500 flex flex-col items-center gap-2">
                <Check className="w-8 h-8 text-emerald-500" />
                <span>لا توجد إشعارات جديدة لمكتبك</span>
              </div>
            ) : (
              notifications.map((notif) => (
                <div
                  key={notif.id}
                  onClick={() => handleMarkAsRead(notif)}
                  className={`p-3 hover:bg-slate-50 cursor-pointer transition-colors flex items-start gap-3 ${
                    !notif.isRead ? 'bg-emerald-50/50' : ''
                  }`}
                >
                  <div className="mt-1">
                    {notif.type === 'urgent' ? (
                      <span className="p-1.5 rounded-full bg-rose-100 text-rose-600 inline-block">
                        <AlertCircle className="w-4 h-4" />
                      </span>
                    ) : notif.type === 'directive' ? (
                      <span className="p-1.5 rounded-full bg-amber-100 text-amber-600 inline-block">
                        <FileText className="w-4 h-4" />
                      </span>
                    ) : (
                      <span className="p-1.5 rounded-full bg-sky-100 text-sky-600 inline-block">
                        <Send className="w-4 h-4" />
                      </span>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-xs text-slate-900 truncate">
                        {notif.title}
                      </span>
                      <span className="text-[10px] text-slate-400 flex items-center gap-0.5">
                        <Clock className="w-3 h-3" />
                        {new Date(notif.createdAt).toLocaleTimeString('ar-YE', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5 line-clamp-2">{notif.message}</p>
                    <div className="mt-1 flex items-center justify-between text-[10px]">
                      <span className="text-emerald-700 font-mono bg-emerald-100 px-1.5 py-0.2 rounded">
                        {notif.letterReference}
                      </span>
                      {!notif.isRead && (
                        <span className="text-emerald-600 font-bold">جديد</span>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="p-2 bg-slate-50 border-t border-slate-100 text-center">
            <button
              onClick={fetchNotifications}
              className="text-xs text-slate-600 hover:text-slate-900 font-medium"
            >
              تحديث قائمة التنبيهات
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
