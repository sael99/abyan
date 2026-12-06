import { Archive, ArrowLeft, Calendar, FileText, RefreshCw, RotateCcw, Search } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { ConfidentialityBadge } from '../components/ConfidentialityBadge';
import { OfficeBadge } from '../components/OfficeBadge';
import { PriorityBadge } from '../components/PriorityBadge';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { Letter } from '../types';

interface ArchivePageProps {
  onSelectLetter: (letterId: string) => void;
}

export const ArchivePage: React.FC<ArchivePageProps> = ({ onSelectLetter }) => {
  const { token, user } = useAuth();
  const [letters, setLetters] = useState<Letter[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const fetchArchive = async (searchQuery = '') => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const q = searchQuery ? `&search=${encodeURIComponent(searchQuery)}` : '';
      const res = await fetch(`/api/letters?box=archive${q}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'فشل في استدعاء أرشيف المكتب');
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
    fetchArchive(search);
  }, [token]);

  const handleUnarchive = async (e: React.MouseEvent, letterId: string) => {
    e.stopPropagation();
    if (!token) return;
    setActionLoading(letterId);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(`/api/letters/${letterId}/unarchive`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'فشل في استعادة المراسلة من الأرشيف');
      }
      setSuccess('تمت استعادة المراسلة بنجاح إلى الصندوق النشط لمكتبك');
      await fetchArchive(search);
    } catch (e: unknown) {
      setError((e as Error).message);
    } finally {
      setActionLoading(null);
    }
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
      }).format(d);
    } catch {
      return dateStr;
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Archive className="w-5 h-5 text-slate-700" />
            <h2 className="text-lg font-bold text-slate-900">أرشيف المكتب الرسمي</h2>
            <span className="text-xs bg-slate-200 text-slate-800 font-bold px-2 py-0.5 rounded-full">
              {letters.length}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            المراسلات المحفوظة في أرشيف مكتبك (لا يؤثر أرشفتها على وصول المكاتب المستلمة أو المصدرة الأخرى)
          </p>
        </div>

        <div className="flex items-center gap-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              fetchArchive(search);
            }}
            className="relative"
          >
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث في الأرشيف..."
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
            onClick={() => fetchArchive(search)}
            disabled={loading}
            className="p-2 text-slate-600 hover:text-emerald-800 hover:bg-slate-100 rounded-lg border border-slate-200 transition"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {success && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 text-xs font-semibold">
          {success}
        </div>
      )}

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-800 text-xs font-semibold">
          {error}
        </div>
      )}

      {loading ? (
        <div className="bg-white p-12 rounded-xl border border-slate-200 text-center text-slate-500 text-sm">
          <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-emerald-700" />
          <span>جاري جلب وثائق الأرشيف...</span>
        </div>
      ) : letters.length === 0 ? (
        <div className="bg-white p-12 rounded-xl border border-slate-200 text-center">
          <FileText className="w-12 h-12 text-slate-300 mx-auto mb-3" />
          <h3 className="text-base font-bold text-slate-800">الأرشيف فارغ حالياً</h3>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            {search ? 'لم يتم العثور على وثائق مطابقة لعبارة البحث' : 'يمكن أرشفة المراسلات الواردة والصادرة المكتملة في أي وقت لتنظيم الصندوق'}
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
                  <th className="py-3 px-4">المكتب المصدر</th>
                  <th className="py-3 px-4">الحالة العامة</th>
                  <th className="py-3 px-4">تاريخ الوثيقة</th>
                  <th className="py-3 px-4 text-left">إجراءات الأرشيف</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {letters.map((letter) => (
                  <tr
                    key={letter.id}
                    onClick={() => onSelectLetter(letter.id)}
                    className="hover:bg-slate-50 cursor-pointer transition-colors group"
                  >
                    <td className="py-3.5 px-4 font-mono font-bold text-slate-800">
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
                        <span>{formatDateYemen(letter.createdAt)}</span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-left whitespace-nowrap">
                      <div className="flex items-center justify-end gap-2">
                        {user?.role !== 'reader' && (
                          <button
                            onClick={(e) => handleUnarchive(e, letter.id)}
                            disabled={actionLoading === letter.id}
                            className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded border border-emerald-300 transition"
                            title="استعادة إلى الصندوق النشط"
                          >
                            <RotateCcw className={`w-3 h-3 ${actionLoading === letter.id ? 'animate-spin' : ''}`} />
                            <span>استعادة</span>
                          </button>
                        )}
                        <span className="text-emerald-700 font-bold group-hover:underline text-[11px]">
                          عرض
                        </span>
                      </div>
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
