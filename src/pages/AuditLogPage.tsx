import { Calendar, Clock, FileText, RefreshCw, ShieldAlert, User } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { AuditAction, AuditEvent } from '../types';

export const AuditLogPage: React.FC = () => {
  const { token, user } = useAuth();
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAuditEvents = async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/audit-events', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'فشل في استرجاع سجل التدقيق');
      }
      const data = await res.json();
      setEvents(data.events || []);
    } catch (e: unknown) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAuditEvents();
  }, [token]);

  const formatDateYemen = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      return new Intl.DateTimeFormat('ar-YE', {
        timeZone: 'Asia/Aden',
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }).format(d);
    } catch {
      return dateStr;
    }
  };

  const actionLabels: Record<AuditAction, { label: string; badge: string }> = {
    letter_created: { label: 'إنشاء مسودة', badge: 'bg-slate-100 text-slate-800 border-slate-300' },
    letter_updated: { label: 'تعديل مسودة', badge: 'bg-slate-100 text-slate-800 border-slate-300' },
    letter_submitted: { label: 'إحالة للاعتماد', badge: 'bg-amber-100 text-amber-900 border-amber-300' },
    letter_returned: { label: 'إرجاع لمسودة', badge: 'bg-red-100 text-red-900 border-red-300' },
    letter_approved: { label: 'اعتماد رسمي', badge: 'bg-emerald-100 text-emerald-900 border-emerald-300' },
    letter_sent: { label: 'إرسال وتصدير', badge: 'bg-blue-100 text-blue-900 border-blue-300' },
    letter_received: { label: 'استلام وقيد وارد', badge: 'bg-teal-100 text-teal-900 border-teal-300' },
    letter_forwarded: { label: 'إحالة لمكتب إضافي', badge: 'bg-indigo-100 text-indigo-900 border-indigo-300' },
    letter_archived: { label: 'أرشفة للمكتب', badge: 'bg-zinc-100 text-zinc-900 border-zinc-300' },
    letter_unarchived: { label: 'استعادة من الأرشيف', badge: 'bg-zinc-100 text-zinc-900 border-zinc-300' },
    attachment_uploaded: { label: 'رفع مرفق', badge: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
    archive_retention_updated: { label: 'تحديث سياسة الاحتفاظ', badge: 'bg-slate-50 text-slate-800 border-slate-200' },
    case_archive_viewed: { label: 'استعراض الأرشيف', badge: 'bg-slate-50 text-slate-800 border-slate-200' },
    case_acknowledged: { label: 'تأكيد الاستلام', badge: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
    case_clarification_requested: { label: 'طلب استكمال', badge: 'bg-amber-50 text-amber-800 border-amber-200' },
    case_clarification_responded: { label: 'استكمال البيانات', badge: 'bg-blue-50 text-blue-800 border-blue-200' },
    approval_delegated: { label: 'تفويض اعتماد', badge: 'bg-blue-50 text-blue-800 border-blue-200' },
    approval_delegation_revoked: { label: 'إلغاء تفويض', badge: 'bg-slate-50 text-slate-800 border-slate-200' },
    office_changed: { label: 'تعديل سجل المكاتب', badge: 'bg-blue-100 text-blue-800' },
    platform_settings_changed: { label: 'إعدادات البوابة', badge: 'bg-blue-100 text-blue-800' },

    portal_content_changed: { label: 'إعدادات محتوى البوابة', badge: 'bg-blue-50 text-blue-800' },
    portal_bulletin_changed: { label: 'إدارة محتوى البوابة', badge: 'bg-blue-50 text-blue-800' },
    account_changed: { label: 'تعديل حساب', badge: 'bg-blue-50 text-blue-800' },
    archive_governance: { label: 'حوكمة الأرشيف', badge: 'bg-blue-50 text-blue-800' },
    work_escalated: { label: 'تصعيد عمل متأخر', badge: 'bg-amber-50 text-amber-800' },
    case_closed: { label: 'إغلاق معاملة', badge: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
    case_attachments_selected: { label: 'اختيار مرفقات للرد', badge: 'bg-blue-50 text-blue-800 border-blue-200' },
    attachment_deleted: { label: 'حذف مرفق', badge: 'bg-rose-50 text-rose-800 border-rose-200' },
    attachment_downloaded: { label: 'تنزيل مرفق', badge: 'bg-slate-100 text-slate-800 border-slate-200' },
    directive_added: { label: 'إضافة تأشيرة توجيهية', badge: 'bg-amber-50 text-amber-900 border-amber-300' },
    circular_issued: { label: 'إصدار تعميم عام', badge: 'bg-purple-100 text-purple-900 border-purple-300' },
  };

  return (
    <div className="space-y-6">
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-amber-600" />
            <h2 className="text-lg font-bold text-slate-900">سجل التدقيق والرقابة الإدارية</h2>
            <span className="text-xs bg-amber-100 text-amber-800 font-bold px-2 py-0.5 rounded-full">
              {events.length} حدث
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            سجل غير قابل للتعديل أو الحذف، يوثّق جميع العمليات الإجرائية المنجزة على مراسلات مكتبك
          </p>
        </div>

        <button
          onClick={fetchAuditEvents}
          disabled={loading}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 shadow-2xs self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>تحديث السجل</span>
        </button>
      </div>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-red-800 text-xs font-semibold">
          {error}
        </div>
      )}

      {loading ? (
        <div className="bg-white p-12 rounded-xl border border-slate-200 text-center text-slate-500 text-sm">
          <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-emerald-700" />
          <span>جاري استرجاع سجل التدقيق والرقابة...</span>
        </div>
      ) : events.length === 0 ? (
        <div className="bg-white p-12 rounded-xl border border-slate-200 text-center">
          <FileText className="w-12 h-12 text-slate-300 mx-auto mb-3" />
          <h3 className="text-base font-bold text-slate-800">لا توجد أحداث مسجلة بعد</h3>
          <p className="text-xs text-slate-500 mt-1">ستظهر هنا تفاصيل أي حركة أو اعتماد رسمي يطرأ على مراسلات المكتب</p>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                <tr>
                  <th className="py-3 px-4">نوع الإجراء</th>
                  <th className="py-3 px-4">رقم المراسلة</th>
                  <th className="py-3 px-4">المنفّذ والدور</th>
                  <th className="py-3 px-4">تفاصيل العملية</th>
                  <th className="py-3 px-4 whitespace-nowrap">الوقت والتدقيق (توقيت اليمن)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {events.map((ev) => {
                  const act = actionLabels[ev.action] || {
                    label: ev.action,
                    badge: 'bg-slate-100 text-slate-800 border-slate-200',
                  };
                  return (
                    <tr key={ev.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className={`inline-block px-2.5 py-0.5 rounded text-[11px] font-bold border ${act.badge}`}>
                          {act.label}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-mono font-bold text-slate-800 whitespace-nowrap">
                        {ev.letterReference || '-'}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-bold text-slate-900 flex items-center gap-1.5">
                          <User className="w-3.5 h-3.5 text-slate-400" />
                          <span>{ev.performedByName}</span>
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {ev.performedByRole === 'manager' && 'مدير المكتب'}
                          {ev.performedByRole === 'clerk' && 'موظف مراسلات'}
                          {ev.performedByRole === 'reader' && 'مطّلع ومفتش'}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-slate-700">
                        <p className="line-clamp-2">{ev.details || '-'}</p>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-slate-600 font-mono text-[11px]">
                        <div className="flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-slate-400" />
                          <span>{formatDateYemen(ev.timestamp)}</span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
