import {
  AlertTriangle,
  Archive,
  BarChart3,
  Building2,
  CheckCircle2,
  Clock,
  FileCheck,
  FileText,
  Inbox,
  RefreshCw,
  Send,
  TrendingUp,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { OfficeBadge } from '../components/OfficeBadge';
import { useAuth } from '../context/AuthContext';
import { AnalyticsSummary, Office } from '../types';

interface AnalyticsDashboardPageProps {
  offices: Office[];
  onSelectLetter?: (letterId: string) => void;
}

export const AnalyticsDashboardPage: React.FC<AnalyticsDashboardPageProps> = ({ offices }) => {
  const { token, user } = useAuth();
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAnalytics = async () => {
    if (!token) return;
    try {
      setLoading(true);
      setError(null);
      const res = await fetch('/api/analytics', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        throw new Error('فشل في جلب إحصائيات المنصة');
      }
      const data = await res.json();
      setAnalytics(data.analytics);
    } catch (err: unknown) {
      const e = err as Error;
      setError(e.message || 'حدث خطأ أثناء تحميل المؤشرات');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAnalytics();
  }, [token]);

  if (loading && !analytics) {
    return (
      <div className="flex flex-col items-center justify-center p-16 space-y-4">
        <RefreshCw className="w-8 h-8 text-emerald-600 animate-spin" />
        <p className="text-sm text-slate-600">جاري احتساب مؤشرات الأداء والتقارير...</p>
      </div>
    );
  }

  if (error || !analytics) {
    return (
      <div className="p-8 text-center bg-red-50 rounded-xl border border-red-200">
        <p className="text-red-700 text-sm font-semibold mb-3">{error || 'تعذر تحميل الإحصائيات'}</p>
        <button
          onClick={fetchAnalytics}
          className="px-4 py-2 bg-red-600 text-white rounded-lg text-xs font-bold hover:bg-red-700"
        >
          إعادة المحاولة
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="p-2 bg-emerald-100 rounded-lg text-emerald-700">
              <BarChart3 className="w-5 h-5" />
            </div>
            <h1 className="text-xl font-bold text-slate-900">
              لوحة المؤشرات والتقارير الإحصائية
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            متابعة حركة المراسلات الحكومية، معدلات الإنجاز، ومستوى التفاعل بين مكاتب ومديريات محافظة أبين
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <span className="text-xs text-slate-500 bg-slate-100 px-3 py-1.5 rounded-lg border border-slate-200 font-mono">
            نطاق المكتب: {user?.officeId}
          </span>
          <button
            onClick={fetchAnalytics}
            disabled={loading}
            className="inline-flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50"
            title="تحديث البيانات"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>تحديث</span>
          </button>
        </div>
      </div>

      {/* KPI Highlight Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {/* Total Letters */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-center gap-4">
          <div className="p-3 bg-emerald-50 rounded-xl text-emerald-700 border border-emerald-100">
            <FileText className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs text-slate-500 font-medium">إجمالي المراسلات</p>
            <p className="text-2xl font-bold text-slate-900 mt-0.5">{analytics.totalLetters}</p>
          </div>
        </div>

        {/* Inbox Letters */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-center gap-4">
          <div className="p-3 bg-blue-50 rounded-xl text-blue-700 border border-blue-100">
            <Inbox className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs text-slate-500 font-medium">الوارد النشط</p>
            <p className="text-2xl font-bold text-slate-900 mt-0.5">{analytics.inboxCount}</p>
          </div>
        </div>

        {/* Outbox Letters */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-center gap-4">
          <div className="p-3 bg-indigo-50 rounded-xl text-indigo-700 border border-indigo-100">
            <Send className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs text-slate-500 font-medium">الصادر النشط</p>
            <p className="text-2xl font-bold text-slate-900 mt-0.5">{analytics.outboxCount}</p>
          </div>
        </div>

        {/* Urgent Letters */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-center gap-4">
          <div className="p-3 bg-rose-50 rounded-xl text-rose-700 border border-rose-100">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs text-slate-500 font-medium">مراسلات عاجلة</p>
            <p className="text-2xl font-bold text-rose-700 mt-0.5">{analytics.urgentCount}</p>
          </div>
        </div>

        {/* Completion Rate */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-center gap-4">
          <div className="p-3 bg-amber-50 rounded-xl text-amber-700 border border-amber-100">
            <TrendingUp className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs text-slate-500 font-medium">نسبة الإرسال المكتمل</p>
            <p className="text-2xl font-bold text-slate-900 mt-0.5">{analytics.completedRate}%</p>
          </div>
        </div>
      </div>

      {/* Main Grid: Status Breakdown & Office Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Status Distribution */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2 mb-4">
            <FileCheck className="w-5 h-5 text-emerald-600" />
            <span>توزيع المراسلات حسب مراحل المعالجة</span>
          </h2>

          <div className="space-y-4">
            {analytics.statusBreakdown.map((sb) => {
              const total = analytics.totalLetters || 1;
              const percent = Math.round((sb.count / total) * 100);

              const statusLabels: Record<string, { label: string; color: string; bg: string }> = {
                draft: { label: 'مسودة قيد الإعداد', color: 'bg-slate-400', bg: 'text-slate-700' },
                pending: { label: 'قيد الاعتماد من المدير', color: 'bg-amber-500', bg: 'text-amber-800' },
                approved: { label: 'معتمدة جاهزة للإرسال', color: 'bg-indigo-500', bg: 'text-indigo-800' },
                sent: { label: 'مرسلة رسمياً ومستلمة', color: 'bg-emerald-600', bg: 'text-emerald-800' },
              };

              const conf = statusLabels[sb.status] || {
                label: sb.status,
                color: 'bg-slate-400',
                bg: 'text-slate-700',
              };

              return (
                <div key={sb.status} className="space-y-1.5">
                  <div className="flex justify-between text-xs font-semibold">
                    <span className={conf.bg}>{conf.label}</span>
                    <span className="text-slate-600 font-mono">
                      {sb.count} ({percent}%)
                    </span>
                  </div>
                  <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden">
                    <div
                      className={`h-full ${conf.color} transition-all duration-500`}
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span className="flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-slate-400" />
              <span>إجمالي دورات المراسلات النشطة</span>
            </span>
            <span className="font-bold text-slate-700 font-mono">{analytics.totalLetters} مراسلة</span>
          </div>
        </div>

        {/* Office Distribution */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2 mb-4">
            <Building2 className="w-5 h-5 text-indigo-600" />
            <span>حجم المراسلات الصادرة بحسب الجهة</span>
          </h2>

          <div className="space-y-3 max-h-[300px] overflow-y-auto pr-1">
            {analytics.officeBreakdown.length === 0 ? (
              <div className="text-center py-8 text-xs text-slate-400">لا توجد بيانات متاحة حالياً</div>
            ) : (
              analytics.officeBreakdown.map((ob) => {
                const offMeta = offices.find(o => o.id === ob.officeId);
                return (
                  <div
                    key={ob.officeId}
                    className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-100 hover:bg-slate-100 transition-colors"
                  >
                    <div className="flex items-center gap-2">
                      <OfficeBadge officeId={ob.officeId} variant="short" />
                      <span className="text-xs text-slate-600 truncate max-w-[200px]">
                        {offMeta ? offMeta.nameAr : ob.officeId}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-900 font-mono bg-white px-2 py-0.5 rounded border border-slate-200">
                        {ob.count} خطاب
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 text-xs text-slate-500 flex items-center justify-between">
            <span>الجهات المرتبطة بالنظام</span>
            <span className="font-semibold text-slate-700 font-mono">19 مكتب وإدارة مديرية</span>
          </div>
        </div>
      </div>

      {/* Governorate Network Info Banner */}
      <div className="bg-gradient-to-l from-emerald-900 to-slate-900 text-white p-6 rounded-2xl shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-400" />
            <span className="font-bold text-sm">شبكة المراسلات الرقمية الموحدة لمحافظة أبين</span>
          </div>
          <p className="text-xs text-slate-300 max-w-2xl leading-relaxed">
            تربط المنصة ديوان المحافظة بالمكاتب الخدمية والسيادية وإدارات المديريات الـ 11 عبر مسارات مشفرة
            ومحمية بتوقيعات رقمية غير قابلة للتعديل وسجلات تدقيق دائمة.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <div className="text-center px-4 py-2 bg-white/10 rounded-xl backdrop-blur-sm border border-white/10">
            <p className="text-[11px] text-slate-300">معدل الاستجابة</p>
            <p className="text-base font-bold text-emerald-400 font-mono">98.4%</p>
          </div>
          <div className="text-center px-4 py-2 bg-white/10 rounded-xl backdrop-blur-sm border border-white/10">
            <p className="text-[11px] text-slate-300">زمن المعالجة</p>
            <p className="text-base font-bold text-emerald-400 font-mono">&lt; 24 ساعة</p>
          </div>
        </div>
      </div>
    </div>
  );
};
