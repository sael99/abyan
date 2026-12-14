import { ViewportDialog } from './ViewportDialog';
import { AlertCircle, CheckCircle2, QrCode, Search, ShieldCheck, X } from 'lucide-react';
import React, { useState } from 'react';
import { OfficeBadge } from './OfficeBadge';

interface LetterVerificationModalProps {
  initialRef?: string;
  onClose: () => void;
}

export const LetterVerificationModal: React.FC<LetterVerificationModalProps> = ({
  initialRef = '',
  onClose,
}) => {
  const [refInput, setRefInput] = useState(initialRef);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{
    isValid: boolean;
    letter?: {
      referenceNumber: string;
      title: string;
      sourceOfficeId: any;
      status: string;
      sentAt?: string;
      digitalSignature?: any;
      priority?: string;
    };
  } | null>(null);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleVerify = async (refToVerify: string) => {
    const clean = refToVerify.trim();
    if (!clean) return;

    try {
      setLoading(true);
      setError(null);
      setSearched(true);
      const res = await fetch(`/api/verify/${encodeURIComponent(clean)}`);
      if (res.ok) {
        const data = await res.json();
        if (typeof data?.isValid !== 'boolean' || (data.isValid && !data.letter)) {
          setError('تعذّر قراءة نتيجة التحقق. أعد المحاولة.');
          setResult(null);
        } else {
          setResult(data);
        }
      } else {
        const data = await res.json().catch(() => ({}));
        const missing = res.status === 404;
        setError(data?.error || (missing
          ? 'لم يتم العثور على وثيقة رسمية معتمدة مطابقة لهذا الرقم المرجعي'
          : 'تعذّر الاتصال بخدمة التحقق. أعد المحاولة لاحقًا.'));
        setResult(missing ? { isValid: false } : null);
      }
    } catch {
      setError('تعذّر الاتصال بخدمة التحقق. أعد المحاولة لاحقًا.');
      setResult(null);
    } finally {
      setLoading(false);
    }
  };

  React.useEffect(() => {
    if (initialRef) {
      handleVerify(initialRef);
    }
  }, [initialRef]);

  return (
    <ViewportDialog label="التحقق الإلكتروني من صحة المراسلات" close={onClose}>
      <div className="bg-white w-full max-w-xl rounded-2xl shadow-2xl overflow-hidden border border-slate-200">
        <div className="bg-slate-900 text-white p-5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-emerald-400" />
            <div>
              <h2 id="verification-heading" className="font-bold text-base">التحقق الإلكتروني من صحة المراسلات</h2>
              <p className="text-xs text-slate-400">منظومة إثبات المراسلات الرسمية لمحافظة أبين</p>
            </div>
          </div>
          <button
            aria-label="إغلاق نافذة التحقق" onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* Search Box */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleVerify(refInput);
            }}
            className="verification-search flex gap-2"
          >
            <div className="relative min-w-0 flex-1">
              <input
                type="text"
                placeholder="أدخل الرقم المرجعي للوثيقة (مثال: ABY-000001)..."
                value={refInput}
                onChange={(e) => setRefInput(e.target.value)}
                className="w-full pl-4 pr-10 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
                dir="ltr"
              />
              <QrCode className="w-4 h-4 text-slate-400 absolute right-3 top-3.5" />
            </div>
            <button
              type="submit"
              disabled={loading || !refInput.trim()}
              className="inline-flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2.5 rounded-xl text-sm font-semibold transition-colors disabled:opacity-50"
            >
              <Search className="w-4 h-4" />
              <span>فحص الوثيقة</span>
            </button>
          </form>

          {/* Results Display */}
          {loading ? (
            <div className="p-8 text-center space-y-3">
              <div className="w-8 h-8 border-3 border-emerald-600 border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-xs text-slate-500">جارٍ البحث عن الرقم المرجعي في سجل المراسلات...</p>
            </div>
          ) : searched && result?.isValid && result.letter ? (
            <div className="p-5 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-4">
              <div className="flex items-center gap-2 text-emerald-800 font-bold text-sm">
                <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
                <span>يطابق المرجع مراسلة مرسلة في السجل. البحث بالرقم لا يفحص نسخة الوثيقة أو مرفقاتها.</span>
              </div>

              <div className="bg-white p-4 rounded-xl border border-emerald-100 space-y-3 text-xs">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <span className="text-slate-500">الرقم المرجعي:</span>
                  <span className="font-mono font-bold text-emerald-800 text-sm">
                    {result.letter.referenceNumber}
                  </span>
                </div>

                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <span className="text-slate-500">الموضوع:</span>
                  <span className="font-bold text-slate-900">{result.letter.title}</span>
                </div>

                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <span className="text-slate-500">الجهة المصدرة:</span>
                  <OfficeBadge officeId={result.letter.sourceOfficeId} variant="full" />
                </div>

                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <span className="text-slate-500">تاريخ التصدير:</span>
                  <span className="text-slate-800 font-mono">
                    {result.letter.sentAt
                      ? new Date(result.letter.sentAt).toLocaleString('ar-YE')
                      : 'معتمد'}
                  </span>
                </div>

                {result.letter.digitalSignature && (
                  <div className="mt-3 p-3 bg-slate-50 rounded-lg border border-slate-200">
                    <p className="font-bold text-slate-700 mb-1">بيانات الاعتماد:</p>
                    <p className="text-slate-800 font-semibold">
                      المعتمِد: {result.letter.digitalSignature.signedByName}
                    </p>
                    <p className="text-[10px] font-mono text-emerald-700 mt-1">
                      بصمة سجل الاعتماد: {result.letter.digitalSignature.signatureHash}
                    </p>
                  </div>
                )}
              </div>
            </div>
          ) : searched && result === null ? (
            <div role="alert" className="p-5 rounded-2xl bg-amber-50 border border-amber-200 text-center space-y-2">
              <p className="font-bold text-sm text-amber-900">تعذّر إكمال التحقق من المرجع</p>
              <p className="text-xs text-amber-900">{error}</p>
            </div>
          ) : searched && result?.isValid === false ? (
            <div className="p-5 rounded-2xl bg-red-50 border border-red-200 text-center space-y-2">
              <AlertCircle className="w-8 h-8 text-red-600 mx-auto" />
              <p className="font-bold text-sm text-red-800">الوثيقة غير معتمدة أو غير موجودة</p>
              <p className="text-xs text-red-600">{error || 'لم يتم العثور على أي مراسلة رسمية مرسلة بهذا الرقم'}</p>
            </div>
          ) : (
            <div className="p-6 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-dashed border-slate-200">
              أدخل الرقم المرجعي أو امسح الباركود الموجود أسفل المراسلة للبحث عن المرجع في سجل المراسلات.
            </div>
          )}
        </div>

        <div className="bg-slate-50 p-4 border-t border-slate-100 text-center text-xs text-slate-500">
          خدمة التحقق الرسمية - ديوان عام محافظة أبين
        </div>
      </div>
    </ViewportDialog>
  );
};
