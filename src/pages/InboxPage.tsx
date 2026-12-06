import { ArrowLeft, Calendar, FileText, Inbox, RefreshCw, Search } from 'lucide-react';
import React, { useContext, useEffect, useRef, useState } from 'react';
import { ConfidentialityBadge } from '../components/ConfidentialityBadge';
import { OfficeBadge } from '../components/OfficeBadge';
import { PriorityBadge } from '../components/PriorityBadge';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { Letter } from '../types';
import { OfficesContext } from '../context/OfficesContext';

interface InboxPageProps {
  onSelectLetter: (letterId: string) => void;
}

export const InboxPage: React.FC<InboxPageProps> = ({ onSelectLetter }) => {
  const { token, user, statusInfo } = useAuth();
  const offices = useContext(OfficesContext);
  const postgresInbox = statusInfo?.firestoreDatabaseId === 'PostgreSQL';
  const [source, setSource] = useState('');
  const [priority, setPriority] = useState('');
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(25);
  const [total, setTotal] = useState(0);
  const pending = useRef<AbortController | null>(null);
  const [letters, setLetters] = useState<Letter[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const fetchInbox = async (searchQuery = '', nextPage = 1, nextSize = size) => {
    if (!token) return;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setLoading(true);
    setError(null);
    try {
      const q = searchQuery ? `&search=${encodeURIComponent(searchQuery)}` : '';
      const filters = new URLSearchParams({ search: searchQuery, page: String(nextPage), size: String(nextSize), source, priority });
      const url = postgresInbox ? '/api/inbox?' + filters : '/api/letters?box=inbox' + q;
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'فشل في استدعاء صندوق الوارد');
      }
      const data = await res.json();
      if (controller.signal.aborted) return;
      setLetters(data.letters || []);
      setTotal(data.total ?? data.letters?.length ?? 0);
      setPage(nextPage);
    } catch (e: unknown) {
      if (!controller.signal.aborted) setError((e as Error).message);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  };

  useEffect(() => {
    fetchInbox(search);
    return () => pending.current?.abort();
  }, [token, postgresInbox]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchInbox(search);
  };

  const formatDateYemen = (dateStr?: string) => {
    if (!dateStr) return '-';
    try {
      const d = new Date(dateStr);
      return new Intl.DateTimeFormat('ar-YE', {
        timeZone: 'Asia/Aden',
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(d);
    } catch {
      return dateStr;
    }
  };

  return (
    <div className="space-y-6">
      {/* رأس الصفحة مع شريط البحث والتحديث */}
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Inbox className="w-5 h-5 text-emerald-700" />
            <h2 className="text-lg font-bold text-slate-900">صندوق المراسلات الواردة</h2>
            <span className="text-xs bg-emerald-100 text-emerald-800 font-bold px-2 py-0.5 rounded-full">
              {total}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            المذكرات والمخاطبات الرسمية الواردة والمحالة إلى مكتبك من مكاتب المحافظة
          </p>
        </div>

        <div className="flex items-center gap-2">
          <form onSubmit={handleSearchSubmit} className="relative flex-1 sm:w-72">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث بالمرجع أو الموضوع أو النص..."
              className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600 outline-hidden transition"
            />
            <button
              type="submit"
              className="absolute left-2.5 top-2 text-slate-400 hover:text-emerald-700 transition"
              title="بحث"
            >
              <Search className="w-4 h-4" />
            </button>
          </form>

          <button
            onClick={() => fetchInbox(search)}
            disabled={loading}
            className="p-2 text-slate-600 hover:text-emerald-800 hover:bg-slate-100 rounded-lg border border-slate-200 transition"
            title="تحديث القائمة"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* تنبيهات الخطأ */}
      {postgresInbox && <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <label>المكتب المصدر<select className="ms-2 rounded border p-1" value={source} onChange={e => setSource(e.target.value)}>
          <option value="">جميع المكاتب</option>
          {offices.map(office => <option key={office.id} value={office.id}>{office.nameAr}</option>)}
        </select></label>
        <label>الأولوية<select className="ms-2 rounded border p-1" value={priority} onChange={e => setPriority(e.target.value)}>
          <option value="">جميع الأولويات</option><option value="normal">عادية</option><option value="urgent">عاجلة</option><option value="top_urgent">عاجلة جدًا</option>
        </select></label>
        <button type="button" className="rounded border px-3 py-1" onClick={() => void fetchInbox(search)}>تطبيق التصفية</button>
        <label>حجم الصفحة<select className="ms-2 rounded border p-1" value={size} onChange={e => {
          const next = Number(e.target.value); setSize(next); void fetchInbox(search, 1, next);
        }}><option>10</option><option>25</option><option>50</option></select></label>
        <button type="button" disabled={page <= 1 || loading} onClick={() => void fetchInbox(search, page - 1)}>السابق</button>
        <span>صفحة {page} من {Math.max(1, Math.ceil(total / size))}</span>
        <button type="button" disabled={page * size >= total || loading} onClick={() => void fetchInbox(search, page + 1)}>التالي</button>
      </div>}
      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-red-800 text-sm font-medium">
          {error}
        </div>
      )}

      {/* جدول وقائمة المراسلات الواردة */}
      {loading ? (
        <div className="bg-white p-12 rounded-xl border border-slate-200 text-center text-slate-500 text-sm">
          <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-emerald-700" />
          <span>جاري جلب المراسلات الواردة من السجل الحكومي...</span>
        </div>
      ) : letters.length === 0 ? (
        <div className="bg-white p-12 rounded-xl border border-slate-200 text-center">
          <FileText className="w-12 h-12 text-slate-300 mx-auto mb-3" />
          <h3 className="text-base font-bold text-slate-800">لا توجد مراسلات واردة</h3>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            {search ? 'لم يتم العثور على مراسلات تطابق عبارة البحث المدخلة' : 'صندوق الوارد نظيف، لم تُرسل مذكرات جديدة لمكتبك حتى الآن'}
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                <tr>
                  <th className="py-3 px-4">رقم المرجع</th>
                  <th className="py-3 px-4">الموضوع / العنوان</th>
                  <th className="py-3 px-4">المكتب المصدر</th>
                  <th className="py-3 px-4">الحالة</th>
                  <th className="py-3 px-4">تاريخ الاستلام (توقيت اليمن)</th>
                  <th className="py-3 px-4 text-left">الإجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {letters.map((letter) => (
                  <tr
                    key={letter.id}
                    onClick={() => onSelectLetter(letter.id)}
                    className="hover:bg-emerald-50/40 cursor-pointer transition-colors group"
                  >
                    <td className="py-3.5 px-4 font-mono font-bold text-emerald-950">
                      {letter.referenceNumber}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <PriorityBadge priority={letter.priority} />
                        <ConfidentialityBadge level={letter.confidentiality} />
                        {letter.isCircular && (
                          <span className="text-[10px] font-bold bg-amber-100 text-amber-900 px-1.5 py-0.2 rounded border border-amber-200">
                            تعميم عام
                          </span>
                        )}
                      </div>
                      <div className="font-bold text-slate-900 group-hover:text-emerald-900 transition">
                        {letter.title}
                      </div>
                      <div className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">
                        {letter.body}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <OfficeBadge officeId={letter.sourceOfficeId} variant="short" />
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <StatusBadge status={letter.status} size="sm" />
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap text-slate-600">
                      <div className="flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-slate-400" />
                        <span>{formatDateYemen(letter.sentAt || letter.createdAt)}</span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-left whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-bold group-hover:underline">
                        <span>عرض المراسلة</span>
                        <ArrowLeft className="w-3.5 h-3.5" />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
