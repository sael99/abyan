import { ArrowLeft, Calendar, FilePlus2, FileText, RefreshCw, Search, Send } from 'lucide-react';
import { OfficesContext } from '../context/OfficesContext';
import React, { useEffect, useState } from 'react';
import { ConfidentialityBadge } from '../components/ConfidentialityBadge';
import { OfficeBadge } from '../components/OfficeBadge';
import { PriorityBadge } from '../components/PriorityBadge';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { Letter } from '../types';

type BoxFilters = { search: string; recipient: string; status: string; priority: string; size: number };

export function useLetterPages(box: 'outbox' | 'archive', token: string | null | undefined) {
  const [filters, setFilters] = useState<BoxFilters>({ search: '', recipient: '', status: 'all', priority: 'all', size: 25 });
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [letters, setLetters] = useState<Letter[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [revision, refresh] = React.useReducer((n: number) => n + 1, 0);
  const update = (patch: Partial<BoxFilters>) => {
    setFilters(current => ({ ...current, ...patch }));
    setPage(1);
  };
  useEffect(() => {
    setLetters([]);
    setError(null);
    if (!token) {
      setTotal(0);
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    const query = new URLSearchParams({ box, page: String(page), size: String(filters.size) });
    if (filters.search) query.set('search', filters.search);
    for (const key of ['recipient', 'status', 'priority'] as const) {
      if (filters[key] && filters[key] !== 'all') query.set(key, filters[key]);
    }
    async function load() {
      try {
        const response = await fetch('/api/letters?' + query, {
          signal, headers: { Authorization: 'Bearer ' + token },
        });
        const data = await response.json();
        if (signal.aborted) return;
        if (!response.ok) throw new Error(data.error || 'تعذّر تحميل المراسلات');
        if (!Array.isArray(data.letters) || !Number.isSafeInteger(data.total) || data.total < 0 ||
            data.size !== filters.size || !Number.isSafeInteger(data.page) || data.page < 1) {
          throw new Error('تعذّر التحقق من ترقيم المراسلات. حدّث الصفحة وأعد المحاولة.');
        }
        const last = Math.max(1, Math.ceil(data.total / data.size));
        setTotal(data.total);
        if (page > last) {
          setPage(last);
          return;
        }
        if (data.page !== page) throw new Error('تعذّر تحميل الصفحة المطلوبة.');
        setLetters(data.letters);
      } catch (reason) {
        if (!signal.aborted) {
          setTotal(0);
          setError(reason instanceof Error ? reason.message : 'تعذّر تحميل المراسلات');
        }
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [box, token, filters, page, revision]);
  return { letters, loading, error, setError, filters, update, refresh, page, setPage, total };
}

export function LetterPageControls({ list, archive = false }: {
  list: ReturnType<typeof useLetterPages>; archive?: boolean;
}) {
  const offices = React.useContext(OfficesContext);
  const { filters, update, page, setPage, total, loading } = list;
  const last = Math.max(1, Math.ceil(total / filters.size));
  const select = 'max-w-full rounded-lg border border-slate-300 bg-white p-2';
  const button = 'rounded-lg border border-slate-300 bg-white px-3 py-2 disabled:opacity-50';
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <select className={select} aria-label="الجهة المستلمة" value={filters.recipient}
        onChange={event => update({ recipient: event.target.value })}>
        <option value="">جميع الجهات المستلمة</option>
        {offices.map(office => <option key={office.id} value={office.id}>{office.nameAr}</option>)}
      </select>
      {archive && <select className={select} aria-label="الحالة" value={filters.status}
        onChange={event => update({ status: event.target.value })}>
        <option value="all">جميع الحالات</option>
        <option value="draft">المسودات</option>
        <option value="pending">قيد الاعتماد</option>
        <option value="approved">المعتمدة</option>
        <option value="sent">المرسلة</option>
      </select>}
      <select className={select} aria-label="الأولوية" value={filters.priority}
        onChange={event => update({ priority: event.target.value })}>
        <option value="all">جميع الأولويات</option>
        <option value="normal">عادية</option>
        <option value="urgent">عاجلة</option>
        <option value="top_urgent">عاجلة جدًا</option>
      </select>
      <select className={select} aria-label="عدد المراسلات في الصفحة" value={filters.size}
        onChange={event => update({ size: Number(event.target.value) })}>
        {[10, 25, 50].map(n => <option key={n} value={n}>{n} في الصفحة</option>)}
      </select>
      <nav aria-label="صفحات المراسلات" className="flex items-center gap-2">
        <button className={button} disabled={loading || page <= 1} onClick={() => setPage(page - 1)}>السابق</button>
        <span aria-live="polite">{loading ? 'جارٍ التحديث…' : 'صفحة ' + page + ' من ' + last}</span>
        <button className={button} disabled={loading || page >= last} onClick={() => setPage(page + 1)}>التالي</button>
      </nav>
    </div>
  );
}

interface OutboxPageProps {
  onSelectLetter: (letterId: string) => void;
  onNewLetter: () => void;
}

export const OutboxPage: React.FC<OutboxPageProps> = ({ onSelectLetter, onNewLetter }) => {
  const { token, user } = useAuth();
  const list = useLetterPages('outbox', token);
  const { letters, loading, error, filters, update, total, refresh } = list;
  const [search, setSearch] = useState('');

  const handleSearchSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    update({ search: search.trim() });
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
      {/* رأس الصفحة والإجراءات */}
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Send className="w-5 h-5 text-blue-700" />
            <h2 className="text-lg font-bold text-slate-900">صندوق المراسلات الصادرة</h2>
            <span className="text-xs bg-blue-100 text-blue-800 font-bold px-2 py-0.5 rounded-full">
              {loading ? "…" : total}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            جميع المسودات والمراسلات قيد الاعتماد والمعتمدة والمرسلة الصادرة من مكتبك
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {user?.role !== 'reader' && user?.officeId !== 'governor_finance' && (
            <button
              onClick={onNewLetter}
              className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg shadow-xs transition"
            >
              <FilePlus2 className="w-4 h-4" />
              <span>تحرير مراسلة جديدة</span>
            </button>
          )}

          <form onSubmit={handleSearchSubmit} className="relative shrink-0">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث في الصادر..."
              className="w-48 sm:w-60 pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600 outline-hidden transition"
            />
            <button
              type="submit"
              aria-label="بحث"
              className="absolute left-2.5 top-2 text-slate-400 hover:text-emerald-700 transition"
            >
              <Search className="w-3.5 h-3.5" />
            </button>
          </form>

          <button
            onClick={() => refresh()}
            aria-label="تحديث المراسلات"
            disabled={loading}
            className="p-2 text-slate-600 hover:text-emerald-800 hover:bg-slate-100 rounded-lg border border-slate-200 transition"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* تصنيف الحالات */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
        {[
          { id: 'all', label: 'الجميع' },
          { id: 'draft', label: 'المسودات' },
          { id: 'pending', label: 'قيد الاعتماد' },
          { id: 'approved', label: 'المعتمدة' },
          { id: 'sent', label: 'المرسلة' },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => update({ status: tab.id })}
            className={`px-3 py-1.5 rounded-lg font-bold border transition ${
              filters.status === tab.id
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <LetterPageControls list={list} />

      {/* تنبيهات الخطأ */}
      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-red-800 text-sm font-medium">
          {error}
        </div>
      )}

      {/* جدول الصادر */}
      {loading ? (
        <div className="bg-white p-12 rounded-xl border border-slate-200 text-center text-slate-500 text-sm">
          <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-emerald-700" />
          <span>جاري جلب المراسلات الصادرة...</span>
        </div>
      ) : error && letters.length === 0 ? null : letters.length === 0 ? (
        <div className="bg-white p-12 rounded-xl border border-slate-200 text-center">
          <FileText className="w-12 h-12 text-slate-300 mx-auto mb-3" />
          <h3 className="text-base font-bold text-slate-800">لا توجد مراسلات في هذا التصنيف</h3>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            {filters.search || filters.recipient || filters.priority !== 'all' || filters.status !== 'all' ? 'لم يتم العثور على مراسلات مطابقة للفلاتر المحددة' : 'ابدأ بتحرير مسودة جديدة لإرسالها رسمياً'}
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                <tr>
                  <th className="py-3 px-4">رقم المرجع</th>
                  <th className="py-3 px-4">الموضوع</th>
                  <th className="py-3 px-4">الوجهة المقصودة</th>
                  <th className="py-3 px-4">محرر المسودة</th>
                  <th className="py-3 px-4">الحالة</th>
                  <th className="py-3 px-4">تاريخ التحرير</th>
                  <th className="py-3 px-4 text-left">الإجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {letters.map((letter) => (
                  <tr
                    key={letter.id}
                    onClick={() => onSelectLetter(letter.id)}
                    className="hover:bg-slate-50 cursor-pointer transition-colors group"
                  >
                    <td className="py-3.5 px-4 font-mono font-bold text-slate-900">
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
                      {letter.returnNote && letter.status === 'draft' && (
                        <div className="text-[11px] text-red-600 font-medium mt-0.5 line-clamp-1">
                          ملاحظة الإعادة: {letter.returnNote}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <OfficeBadge officeId={letter.originalDestinationOfficeId} variant="short" />
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap text-slate-600">
                      {letter.authorName}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <StatusBadge status={letter.status} size="sm" />
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap text-slate-600">
                      <div className="flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-slate-400" />
                        <span>{formatDateYemen(letter.createdAt)}</span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-left whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-bold group-hover:underline">
                        <span>معاينة وإدارة</span>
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
