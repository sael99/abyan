import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Building,
  Calendar,
  Check,
  FileEdit,
  FileText,
  Lock,
  Send,
  ShieldAlert,
} from 'lucide-react';
import React, { useState } from 'react';
import { caseTemplates, type CaseTemplate } from '../../shared/cases';
import { useAuth } from '../context/AuthContext';
import { ConfidentialityLevel, LetterPriority, Office, OfficeId } from '../types';

interface NewLetterPageProps {
  offices?: Office[];
  onCreated: (letterId: string) => void;
  onCancel: () => void;
}

export const NewLetterPage: React.FC<NewLetterPageProps> = ({
  offices = [],
  onCreated,
  onCancel,
}) => {
  const { token, user } = useAuth();
  const [destinationOfficeId, setDestinationOfficeId] = useState<OfficeId>('health');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [priority, setPriority] = useState<LetterPriority>('normal');
  const [confidentiality, setConfidentiality] = useState<ConfidentialityLevel>('normal');
  const [dueDate, setDueDate] = useState('');
  const [isCircular, setIsCircular] = useState(false);
  const [template, setTemplate] = useState<CaseTemplate | ''>('');
  const [isPaper, setIsPaper] = useState(false);
  const [paperIntake, setPaperIntake] = useState({ sender: '', reference: '', receivedOn: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Available offices excluding user's own office
  const availableDestinations = offices.filter(o => o.id !== user?.officeId && o.id !== 'governor_finance' && o.id !== 'sensitive_complaints');

  // Ensure default selection is valid
  React.useEffect(() => {
    if (availableDestinations.length > 0 && !availableDestinations.some(o => o.id === destinationOfficeId) && !template && !isCircular) {
      setDestinationOfficeId(availableDestinations[0].id);
    }
  }, [user?.officeId, availableDestinations]);

  // Group destinations by category
  const governorOffices = availableDestinations.filter(o => o.category === 'governor');
  const executiveOffices = availableDestinations.filter(o => o.category === 'executive');
  const directorateOffices = availableDestinations.filter(o => o.category === 'directorate');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;

    if (!title.trim()) {
      setError('يرجى إدخال عنوان وموضوع المراسلة');
      return;
    }

    if (title.length > 180) {
      setError('عنوان المراسلة يتجاوز الحد الأقصى (180 حرفاً)');
      return;
    }

    if (!body.trim()) {
      setError('يرجى كتابة نص المراسلة الرسمية');
      return;
    }

    if (body.length > 12000) {
      setError('نص المراسلة يتجاوز الحد الأقصى (12,000 حرف)');
      return;
    }

    if (destinationOfficeId === user?.officeId && !isCircular) {
      setError('يجب اختيار مكتب مستلم مختلف عن مكتبك');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const res = await fetch('/api/letters', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: title.trim(),
          body: body.trim(),
          destinationOfficeId,
          priority,
          confidentiality,
          dueDate: dueDate || undefined,
          isCircular,
          caseTemplate: template || undefined,
          paperIntake: isPaper ? paperIntake : undefined,
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'فشل في حفظ مسودة المراسلة');
      }

      const data = await res.json();
      onCreated(data.letter.id);
    } catch (e: unknown) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const currentOfficeMeta = offices.find(o => o.id === user?.officeId);

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* رأس الصفحة */}
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold">
            <FileEdit className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">تحرير مذكرة / مراسلة رسمية جديدة</h2>
            <p className="text-xs text-slate-500">
              يتم حفظ المراسلة كمسودة أولية مع رقم مرجعي تسلسلي فريد لتتمكن من إضافة المرفقات وإحالتها للاعتماد
            </p>
          </div>
        </div>

        <button
          onClick={onCancel}
          className="text-xs font-semibold text-slate-600 hover:text-slate-800 bg-slate-100 hover:bg-slate-200 px-3 py-1.5 rounded-lg border border-slate-300 transition cursor-pointer"
        >
          إلغاء وعودة
        </button>
      </div>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <p>{error}</p>
        </div>
      )}

      {/* نموذج التحرير */}
      <form onSubmit={handleSubmit} className="bg-white p-6 rounded-xl border border-slate-200 shadow-xs space-y-6 text-right">
        {user?.officeId !== 'governor_office' && (
          <label className="block space-y-1 text-sm font-semibold">
            نوع المعاملة
            <select className="block w-full rounded-lg border border-slate-300 p-2" value={template} onChange={event => {
              const next = event.target.value as CaseTemplate | '';
              setTemplate(next);
              if (next) {
                setDestinationOfficeId('governor_office');
                setIsCircular(false);
              }
            }}>
              <option value="">مراسلة عامة</option>
              {Object.entries(caseTemplates).map(([id, definition]) => <option key={id} value={id}>{definition.label}</option>)}
            </select>
          </label>
        )}
        <fieldset className="space-y-3 rounded-lg border border-slate-200 p-4">
          <label className="flex gap-2 text-sm font-semibold">
            <input type="checkbox" checked={isPaper} onChange={event => {
              setIsPaper(event.target.checked);
              if (event.target.checked) setIsCircular(false);
            }} />
            تسجيل وارد ورقي
          </label>
          {isPaper && <>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="text-sm">الجهة الورقية المرسلة
                <input className="block w-full rounded border border-slate-300 p-2" required maxLength={180} value={paperIntake.sender}
                  onChange={event => setPaperIntake({ ...paperIntake, sender: event.target.value })} />
              </label>
              <label className="text-sm">الرقم الورقي
                <input className="block w-full rounded border border-slate-300 p-2" required maxLength={80} value={paperIntake.reference}
                  onChange={event => setPaperIntake({ ...paperIntake, reference: event.target.value })} />
              </label>
              <label className="text-sm">تاريخ الاستلام
                <input className="block w-full rounded border border-slate-300 p-2" type="date" required value={paperIntake.receivedOn}
                  onChange={event => setPaperIntake({ ...paperIntake, receivedOn: event.target.value })} />
              </label>
            </div>
            <p className="text-sm text-slate-600">أرفق النسخة الممسوحة بعد إنشاء المسودة وقبل إحالتها للاعتماد.</p>
          </>}
        </fieldset>
        {/* أطراف المراسلة */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              المكتب المصدر (الجهة المحررة)
            </label>
            <div className="p-2.5 bg-slate-100 rounded-lg border border-slate-200 text-xs font-bold text-slate-800">
              {currentOfficeMeta ? currentOfficeMeta.nameAr : user?.officeId}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              الجهة المستلمة (الموجه إليها الخطاب) <span className="text-red-500">*</span>
            </label>
            <select
              value={destinationOfficeId}
              onChange={(e) => setDestinationOfficeId(e.target.value as OfficeId)}
              disabled={isCircular || Boolean(template)}
              className="w-full p-2.5 text-xs font-bold rounded-lg border border-slate-300 bg-white focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600 outline-hidden transition cursor-pointer disabled:bg-slate-100 disabled:text-slate-500"
            >
              {governorOffices.length > 0 && (
                <optgroup label="── ديوان المحافظة ──">
                  {governorOffices.map(d => (
                    <option key={d.id} value={d.id}>
                      {d.nameAr}
                    </option>
                  ))}
                </optgroup>
              )}

              {executiveOffices.length > 0 && (
                <optgroup label="── المكاتب التنفيذية والسيادية ──">
                  {executiveOffices.map(d => (
                    <option key={d.id} value={d.id}>
                      {d.nameAr}
                    </option>
                  ))}
                </optgroup>
              )}

              {directorateOffices.length > 0 && (
                <optgroup label="── إدارات المديريات (11 مديرية) ──">
                  {directorateOffices.map(d => (
                    <option key={d.id} value={d.id}>
                      {d.nameAr}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>
        </div>

        {/* خيار التعميم الشامل */}
        <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-xl flex items-center justify-between">
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="circularCheckbox"
              disabled={Boolean(template) || isPaper}
              checked={isCircular}
              onChange={(e) => setIsCircular(e.target.checked)}
              className="w-4 h-4 text-emerald-600 rounded border-slate-300 focus:ring-emerald-500 cursor-pointer"
            />
            <label htmlFor="circularCheckbox" className="text-xs font-bold text-amber-950 cursor-pointer">
              إصدار كـ «تعميم رسمي عام» لجميع مكاتب ومديريات محافظة أبين الـ 19
            </label>
          </div>
          <span className="text-[11px] text-amber-800">
            {isCircular ? 'سيتم تعميمه لكافة الجهات عند الإرسال' : 'مراسلة خاصة بمكتب محدد'}
          </span>
        </div>

        {/* تصنيف الأولوية والسرية وموعد الاستحقاق */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 bg-slate-50 rounded-xl border border-slate-200">
          {/* Priority */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
              <span>درجة الأسبقية والأولوية</span>
            </label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as LetterPriority)}
              className="w-full p-2 text-xs font-semibold rounded-lg border border-slate-300 bg-white"
            >
              <option value="normal">عادي (مراسلة روتينية)</option>
              <option value="urgent">عاجل (معالجة خلال 48 ساعة)</option>
              <option value="top_urgent">عاجل وهام جداً (فوري)</option>
            </select>
          </div>

          {/* Confidentiality */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1">
              <Lock className="w-3.5 h-3.5 text-purple-600" />
              <span>درجة السرية والتصنيف</span>
            </label>
            <select
              value={confidentiality}
              onChange={(e) => setConfidentiality(e.target.value as ConfidentialityLevel)}
              className="w-full p-2 text-xs font-semibold rounded-lg border border-slate-300 bg-white"
            >
              <option value="normal">عادي (تداول إداري عام)</option>
              <option value="confidential">سري (مقصور على القيادة)</option>
              <option value="top_secret">سري للغاية ومكتوم</option>
            </select>
          </div>

          {/* Due date */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-blue-600" />
              <span>تاريخ استحقاق الرد (اختياري)</span>
            </label>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full p-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-800"
            />
          </div>
        </div>

        {/* عنوان المراسلة */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="block text-xs font-bold text-slate-800">
              موضوع / عنوان المراسلة <span className="text-red-500">*</span>
            </label>
            <span className={`text-[11px] font-mono ${title.length > 180 ? 'text-red-600 font-bold' : 'text-slate-400'}`}>
              {title.length} / 180 حرف
            </span>
          </div>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="مثال: بشأن التنسيق لتنفيذ خطة النزول الميداني المشترك لمديريات المحافظة..."
            maxLength={180}
            required
            className="w-full text-sm font-semibold p-3 rounded-lg border border-slate-300 focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600 outline-hidden transition"
          />
        </div>

        {/* نص المراسلة */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="block text-xs font-bold text-slate-800">
              نص الخطاب والمذكرة الرسمية <span className="text-red-500">*</span>
            </label>
            <span className={`text-[11px] font-mono ${body.length > 12000 ? 'text-red-600 font-bold' : 'text-slate-400'}`}>
              {body.length} / 12,000 حرف
            </span>
          </div>
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="الأخ مدير عام ... المحترم&#10;تحية طيبة وبعد،،،&#10;&#10;نود إحاطتكم علماً بأنه ..."
            rows={10}
            maxLength={12000}
            required
            className="w-full text-sm leading-relaxed p-3.5 rounded-lg border border-slate-300 focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600 outline-hidden transition font-sans"
          />
        </div>

        {/* التذييل والأزرار */}
        <div className="pt-4 border-t border-slate-100 flex items-center justify-between">
          <div className="text-[11px] text-slate-500">
            * بعد حفظ المسودة، ستتمكن من إرفاق الوثائق (PDF، صور) وإحالتها لاعتماد المدير وتوثيق اعتمادها في السجل.
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onCancel}
              disabled={loading}
              className="px-4 py-2 text-xs font-semibold text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex items-center gap-2 px-5 py-2.5 text-xs font-bold text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg shadow-sm transition disabled:opacity-50 cursor-pointer"
            >
              {loading ? 'جاري الحفظ...' : 'حفظ المسودة ومتابعة الإجراءات'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
