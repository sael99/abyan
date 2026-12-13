import { ArrowLeft, Calendar, FilePlus2, FileText, RefreshCw, Search, Send } from 'lucide-react';
import { OfficesContext } from '../context/OfficesContext';
import React, { useEffect, useState } from 'react';
import { ConfidentialityBadge } from '../components/ConfidentialityBadge';
import { OfficeBadge } from '../components/OfficeBadge';
import { PriorityBadge } from '../components/PriorityBadge';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { Letter, LetterStatus } from '../types';

interface OutboxPageProps {
  onSelectLetter: (letterId: string) => void;
  onNewLetter: () => void;
}

export const OutboxPage: React.FC<OutboxPageProps> = ({ onSelectLetter, onNewLetter }) => {
  const { token, user } = useAuth();
  const offices = React.useContext(OfficesContext);
  const [officeFilter,setOfficeFilter] = useState('');
  const [letters, setLetters] = useState<Letter[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const fetchOutbox = async (searchQuery = '') => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const q = searchQuery ? `&search=${encodeURIComponent(searchQuery)}` : '';
      const res = await fetch(`/api/letters?box=outbox${q}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'فشل في استدعاء صندوق الصادر');
      }
      const data = await res.json();
      setLetters(data.letters || []);
    } catch (e: unknown) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOutbox(search);
  }, [token]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchOutbox(search);
  };

  const filteredLetters = letters.filter((l) => {
    if (officeFilter && l.originalDestinationOfficeId !== officeFilter) return false;
    if (statusFilter === 'all') return true;
    return l.status === statusFilter;
  });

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
              {letters.length}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            جميع المسودات والمراسلات قيد الاعتماد والمعتمدة والمرسلة الصادرة من مكتبك
          </p>
        </div>

        <div className="flex items-center gap-2">
          {user?.role !== 'reader' && user?.officeId !== 'governor_finance' && (
            <button
              onClick={onNewLetter}
              className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg shadow-xs transition"
            >
              <FilePlus2 className="w-4 h-4" />
              <span>تحرير مراسلة جديدة</span>
            </button>
          )}

          <select aria-label="الجهة المستلمة" value={officeFilter} onChange={e=>setOfficeFilter(e.target.value)}>
            <option value="">جميع الجهات</option>{offices.map(o=><option key={o.id} value={o.id}>{o.nameAr}</option>)}
          </select>
          <form onSubmit={handleSearchSubmit} className="relative">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث في الصادر..."
              className="w-48 sm:w-60 pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600 outline-hidden transition"
            />
            <button
              type="submit"
              className="absolute left-2.5 top-2 text-slate-400 hover:text-emerald-700 transition"
            >
              <Search className="w-3.5 h-3.5" />
            </button>
          </form>

          <button
            onClick={() => fetchOutbox(search)}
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
            onClick={() => setStatusFilter(tab.id)}
            className={`px-3 py-1.5 rounded-lg font-bold border transition ${
              statusFilter === tab.id
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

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
      ) : filteredLetters.length === 0 ? (
        <div className="bg-white p-12 rounded-xl border border-slate-200 text-center">
          <FileText className="w-12 h-12 text-slate-300 mx-auto mb-3" />
          <h3 className="text-base font-bold text-slate-800">لا توجد مراسلات في هذا التصنيف</h3>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            {search ? 'لم يتم العثور على مراسلات تطابق عبارة البحث' : 'ابدأ بتحرير مسودة جديدة لإرسالها رسمياً'}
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
                {filteredLetters.map((letter) => (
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
