import { ViewportDialog } from '../components/ViewportDialog';
import {
  AlertCircle,
  Archive,
  ArrowRight,
  Calendar,
  CheckCircle,
  CheckCircle2,
  Clock,
  CornerUpLeft,
  Download,
  FileCheck2,
  FileText,
  Forward,
  Paperclip,
  Printer,
  QrCode,
  RefreshCw,
  Send,
  ShieldCheck,
  Tag,
  Trash2,
  Upload,
} from 'lucide-react';
import QRCode from 'qrcode';
import React, { useEffect, useState } from 'react';
import type { CaseView } from '../../shared/cases';
import { CasePanel } from '../components/CasePanel';
import { ConfirmModal } from '../components/ConfirmModal';
import { ConfidentialityBadge } from '../components/ConfidentialityBadge';
import { OfficeBadge } from '../components/OfficeBadge';
import { OfficialLetterPrintView } from '../components/OfficialLetterPrintView';
import { PriorityBadge } from '../components/PriorityBadge';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { Attachment, DirectiveType, Letter, Office, OfficeId } from '../types';

interface LetterDetailsPageProps {
  letterId: string;
  offices?: Office[];
  onBack: () => void;
  onOpenLetter: (id: string) => void;
}

export const LetterDetailsPage: React.FC<LetterDetailsPageProps> = ({
  letterId,
  offices = [],
  onBack,
  onOpenLetter,
}) => {
  const { token, user, refreshProfile } = useAuth();
  const [caseView, setCaseView] = useState<CaseView>();
  const [letter, setLetter] = useState<Letter | null>(null);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // File upload state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  // Print view state
  const [showPrintView, setShowPrintView] = useState(false);
  const [qrThumbnail, setQrThumbnail] = useState<string>('');

  // Directive submission state
  const [showDirectiveForm, setShowDirectiveForm] = useState(false);
  const [directiveDept, setDirectiveDept] = useState('');
  const [directiveType, setDirectiveType] = useState<DirectiveType>('implement');
  const [directiveNotes, setDirectiveNotes] = useState('');
  const [directiveSubmitting, setDirectiveSubmitting] = useState(false);

  // Modals state
  const [modalType, setModalType] = useState<
    'submit' | 'return' | 'approve' | 'send' | 'forward' | 'archive' | 'unarchive' | null
  >(null);
  const [forwardTargetOffice, setForwardTargetOffice] = useState<OfficeId | ''>('');

  const fetchDetails = async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/letters/${letterId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 404) {
        throw new Error('المراسلة غير موجودة أو ليس لمكتبك صلاحية الاطلاع عليها');
      }
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'فشل في تحميل تفاصيل المراسلة');
      }
      const data = await res.json();
      setLetter(data.letter);
      setCaseView(data.caseView);
      setAttachments(data.attachments || []);

      if (data.letter?.referenceNumber && !data.letter.caseStep && !data.caseView) {
        const url = `${window.location.origin}${import.meta.env.BASE_URL}?verify=${data.letter.referenceNumber}`;
        QRCode.toDataURL(url, { width: 90, margin: 1 }).then(setQrThumbnail).catch(() => {});
      }
    } catch (e: unknown) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDetails();
    void refreshProfile();
  }, [letterId, token]);

  const formatDateYemen = (dateStr?: string) => {
    if (!dateStr) return '-';
    try {
      const d = new Date(dateStr);
      return new Intl.DateTimeFormat('ar-YE', {
        timeZone: 'Asia/Aden',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(d);
    } catch {
      return dateStr;
    }
  };

  const handleAction = async (endpoint: string, method = 'POST', body?: any) => {
    if (!token || actionLoading || (endpoint === 'submit' && !canSubmitDraft)) return;
    setActionLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(`/api/letters/${letterId}/${endpoint}`, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: body ? JSON.stringify(body) : undefined,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'فشلت معالجة الطلب');
      }

      setSuccess(data.message || 'تم تنفيذ الإجراء بنجاح');
      setModalType(null);
      await fetchDetails();
    } catch (e: unknown) {
      setError((e as Error).message);
    } finally {
      setActionLoading(false);
    }
  };

  const handleFileUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile || !token) return;

    if (attachments.length >= 3) {
      setError('تم الوصول للحد الأقصى للمرفقات (3 ملفات)');
      return;
    }

    if (selectedFile.size > 5 * 1024 * 1024) {
      setError('حجم الملف يتجاوز 5 ميغابايت');
      return;
    }

    setUploading(true);
    setError(null);

    const formData = new FormData();
    formData.append('file', selectedFile);

    try {
      const res = await fetch(`/api/letters/${letterId}/attachments`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'فشل في رفع المرفق');
      }

      setSuccess('تم رفع المرفق وتدقيقه بنجاح');
      setSelectedFile(null);
      await fetchDetails();
    } catch (e: unknown) {
      setError((e as Error).message);
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteAttachment = async (attachmentId: string) => {
    if (!token) return;
    if (!confirm('هل أنت متأكد من حذف هذا المرفق من المسودة؟')) return;

    setActionLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/letters/${letterId}/attachments/${attachmentId}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'فشل في حذف المرفق');
      }

      setSuccess('تم حذف المرفق بنجاح');
      await fetchDetails();
    } catch (e: unknown) {
      setError((e as Error).message);
    } finally {
      setActionLoading(false);
    }
  };

  const handleDownloadAttachment = async (attachment: Attachment) => {
    if (!token) return;
    try {
      const res = await fetch(`/api/letters/${letterId}/attachments/${attachment.id}/download`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'فشل في تنزيل المرفق');
      }

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = attachment.fileName;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      a.remove();
    } catch (e: unknown) {
      setError((e as Error).message);
    }
  };

  const handleAddDirective = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !directiveNotes.trim()) return;

    try {
      setDirectiveSubmitting(true);
      setError(null);
      const res = await fetch(`/api/letters/${letterId}/directives`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          targetDepartment: directiveDept.trim() || 'الإدارة المختصة',
          directiveType,
          notes: directiveNotes.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'فشل في تسجيل التوجيه');
      }

      setSuccess('تم تسجيل التأشيرة والتوجيه الإداري بنجاح');
      setShowDirectiveForm(false);
      setDirectiveNotes('');
      setDirectiveDept('');
      await fetchDetails();
    } catch (err: unknown) {
      const e = err as Error;
      setError(e.message || 'فشل في تسجيل التوجيه');
    } finally {
      setDirectiveSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white p-16 rounded-xl border border-slate-200 text-center">
        <RefreshCw className="w-8 h-8 animate-spin mx-auto mb-3 text-emerald-700" />
        <h3 className="text-base font-bold text-slate-800">جاري استرجاع ملف المراسلة الرسمية...</h3>
      </div>
    );
  }

  if (error && !letter) {
    return (
      <div className="bg-white p-12 rounded-xl border border-slate-200 text-center max-w-lg mx-auto space-y-4">
        <AlertCircle className="w-12 h-12 text-red-500 mx-auto" />
        <h3 className="text-lg font-bold text-slate-900">تعذر عرض المراسلة</h3>
        <p className="text-sm text-slate-600 leading-relaxed">{error}</p>
        <button
          onClick={onBack}
          className="px-4 py-2 text-xs font-bold text-white bg-slate-800 hover:bg-slate-900 rounded-lg cursor-pointer"
        >
          العودة للقائمة
        </button>
      </div>
    );
  }

  if (!letter) return null;

  const isSourceOffice = letter.sourceOfficeId === user?.officeId;
  const isAuthor = letter.authorUid === user?.uid;
  const isManager = user?.role === 'manager';
  const isClerk = user?.role === 'clerk';
  const canEditDraft = letter.id === letterId && letter.status === 'draft' && isAuthor && (isClerk || isManager);
  const needsPaperScan = Boolean(letter.paperIntake) && attachments.length === 0;
  const canSubmitDraft = canEditDraft && !needsPaperScan && !uploading;
  const isArchivedByOffice = letter.archivedOffices.includes(user?.officeId || ('' as OfficeId));

  // Available forward targets from full offices list
  const availableForwardTargets = offices.filter(
    o => o.isActive !== false && o.id !== 'sensitive_complaints' && o.id !== 'governor_finance' && o.id !== letter.sourceOfficeId && !letter.receivedOffices.includes(o.id)
  );

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-12">
      {(caseView || letter.caseStep || canEditDraft) && token && (
        <CasePanel
          key={letter.id}
          view={caseView}
          letter={letter}
          attachments={attachments}
          token={token}
          canEdit={canEditDraft}
          onOpenLetter={onOpenLetter}
          onRefresh={fetchDetails}
        />
      )}
      {/* Printable official document overlay */}
      {showPrintView && (
        <OfficialLetterPrintView
          letter={letter}
          attachments={attachments}
          offices={offices}
          onClose={() => setShowPrintView(false)}
        />
      )}

      {/* شريط الإجراءات والعودة والطباعة */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          onClick={onBack}
          className="flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900 bg-white px-3 py-1.5 rounded-lg border border-slate-300 shadow-2xs hover:bg-slate-50 transition cursor-pointer"
        >
          <CornerUpLeft className="w-4 h-4" />
          <span>العودة للقائمة</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {/* زر طباعة الوثيقة الرسمية */}
          <button
            onClick={() => setShowPrintView(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 transition shadow-2xs cursor-pointer"
            title="طباعة الوثيقة الرسمية A4"
          >
            <Printer className="w-3.5 h-3.5 text-emerald-700" />
            <span>معاينة وطباعة الوثيقة (A4)</span>
          </button>

          {/* أرشفة واستعادة */}
          {(isManager || isClerk) && (
            <button
              onClick={() => setModalType(isArchivedByOffice ? 'unarchive' : 'archive')}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg border transition cursor-pointer ${
                isArchivedByOffice
                  ? 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              <Archive className="w-3.5 h-3.5" />
              <span>{isArchivedByOffice ? 'استعادة من الأرشيف' : 'أرشفة لمكتبي'}</span>
            </button>
          )}

          <button
            onClick={fetchDetails}
            className="p-1.5 text-slate-600 hover:text-slate-900 bg-white border border-slate-300 rounded-lg shadow-2xs cursor-pointer"
            title="تحديث"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {success && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 text-xs font-semibold flex items-center gap-2">
          <CheckCircle className="w-4 h-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-800 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* وثيقة المراسلة الرسمية */}
      <div className="bg-white rounded-2xl border border-slate-300 shadow-md overflow-hidden text-right">
        {/* ترويسة الوثيقة الرسمية */}
        <div className="p-6 border-b border-slate-200 bg-linear-to-b from-slate-50 to-white">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                الجمهورية اليمنية - السلطة المحلية بمحافظة أبين
              </div>
              <div className="mt-1 flex items-center gap-2 flex-wrap">
                <span className="text-xs text-slate-500 font-bold">الرقم المرجعي المعتمد:</span>
                <span className="font-mono text-base font-extrabold text-emerald-950 bg-emerald-100/70 px-2.5 py-0.5 rounded border border-emerald-300">
                  {letter.referenceNumber}
                </span>
                {letter.isCircular && (
                  <span className="text-xs font-bold bg-amber-100 text-amber-900 px-2 py-0.5 rounded border border-amber-300">
                    تعميم شامل لمحافظة أبين
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-col sm:items-end gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <PriorityBadge priority={letter.priority} />
                <ConfidentialityBadge level={letter.confidentiality} />
                <StatusBadge status={letter.status} size="lg" />
              </div>
              <div className="text-[11px] text-slate-500 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                <span>تحرير: {formatDateYemen(letter.createdAt)}</span>
              </div>
            </div>
          </div>

          {/* مسار المراسلة: المصدر والوجهات */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4 text-xs">
            <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
              <span className="text-slate-500 font-semibold block mb-1">المكتب المصدر (الجهة المنشئة):</span>
              <div className="flex items-center gap-2 flex-wrap">
                <OfficeBadge officeId={letter.sourceOfficeId} variant="full" />
                <span className="text-slate-600 font-medium text-[11px]">بواسطة: {letter.authorName}</span>
              </div>
            </div>

            <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
              <span className="text-slate-500 font-semibold block mb-1">المكاتب المستلمة والمحالة إليها:</span>
              <div className="flex flex-wrap items-center gap-1.5">
                <OfficeBadge officeId={letter.originalDestinationOfficeId} variant="short" />
                {letter.receivedOffices
                  .filter(o => o !== letter.originalDestinationOfficeId)
                  .map(o => (
                    <div key={o} className="flex items-center gap-1">
                      <span className="text-[10px] text-slate-400">← إحالة:</span>
                      <OfficeBadge officeId={o} variant="short" />
                    </div>
                  ))}
              </div>
            </div>
          </div>

          {/* موعد الاستحقاق SLA إن وجد */}
          {letter.dueDate && (
            <div className="mt-3 p-2.5 bg-blue-50 border border-blue-200 rounded-lg text-blue-900 text-xs flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-blue-700" />
                <span className="font-bold">تاريخ استحقاق الرد والمعالجة المطلوب:</span>
                <span className="font-mono font-semibold">
                  {new Date(letter.dueDate).toLocaleDateString('ar-YE', {
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric',
                  })}
                </span>
              </div>
              <span className="text-[10px] bg-blue-200/70 px-2 py-0.5 rounded font-bold">
                محدد بجدول زمني
              </span>
            </div>
          )}

          {/* تنبيه ملاحظة الإعادة للمسودة إن وجدت */}
          {letter.returnNote && letter.status === 'draft' && (
            <div className="mt-4 p-4 bg-amber-50 border border-amber-300 rounded-xl text-amber-900 text-xs">
              <div className="flex items-center gap-1.5 font-bold mb-1">
                <AlertCircle className="w-4 h-4 text-amber-700" />
                <span>ملاحظة مدير المكتب المصدر (سبب الإعادة للاستدراك):</span>
              </div>
              <p className="leading-relaxed bg-white/60 p-2.5 rounded border border-amber-200">
                {letter.returnNote}
              </p>
            </div>
          )}
        </div>

        {/* متن الخطاب الرسمي */}
        <div className="p-8 space-y-6">
          <div className="border-b pb-4">
            <h1 className="text-xl font-bold text-slate-900 font-serif leading-snug">
              الموضوع: {letter.title}
            </h1>
            {letter.paperIntake && (
              <dl className="mt-3 grid gap-2 text-sm text-slate-700 sm:grid-cols-3">
                <div><dt className="font-semibold">الجهة الورقية المرسلة</dt><dd>{letter.paperIntake.sender}</dd></div>
                <div><dt className="font-semibold">الرقم الورقي</dt><dd><bdi>{letter.paperIntake.reference}</bdi></dd></div>
                <div><dt className="font-semibold">تاريخ الاستلام</dt><dd>{letter.paperIntake.receivedOn}</dd></div>
              </dl>
            )}
          </div>

          <div className="text-sm text-slate-800 leading-loose whitespace-pre-wrap font-sans bg-slate-50/50 p-6 rounded-xl border border-slate-100 min-h-[140px]">
            {letter.body}
          </div>

          {/* ختم التوقيع الإلكتروني والتحقق الرقمي المعتمد للمدير */}
          {letter.digitalSignature && (
            <div className="p-5 bg-gradient-to-r from-emerald-50 via-teal-50 to-emerald-50 border-2 border-emerald-500/80 rounded-2xl shadow-sm space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-emerald-200/80 pb-3">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 bg-emerald-700 text-white rounded-xl shadow-md">
                    <ShieldCheck className="w-7 h-7" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-emerald-950">بيانات الاعتماد الإداري</span>
                      <span className="text-[10px] font-bold bg-emerald-200/80 text-emerald-900 px-2 py-0.5 rounded-full border border-emerald-300">
                        معتمد رسمياً
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 mt-0.5 font-semibold">
                      {letter.digitalSignature.signerTitle || 'مدير عام المكتب المصدر بمحافظة أبين'}
                    </p>
                  </div>
                </div>

                <div className="text-left text-xs font-mono text-emerald-900 bg-white/80 px-3 py-1.5 rounded-lg border border-emerald-200">
                  <span className="text-[10px] text-slate-500 font-sans block">تاريخ الاعتماد:</span>
                  <span className="font-bold">{formatDateYemen(letter.digitalSignature.signedAt)}</span>
                </div>
              </div>

              {/* شبكة تفاصيل الشهادة الرقمية وبيانات المستخدم المخزنة */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                <div className="bg-white/90 p-2.5 rounded-xl border border-emerald-100">
                  <span className="text-[10px] text-slate-500 block mb-0.5">الموقع المعتمد (بيانات المستخدم):</span>
                  <span className="font-bold text-slate-900">{letter.digitalSignature.signedByName}</span>
                  {letter.digitalSignature.signedByEmail && (
                    <span className="text-[10px] text-slate-500 font-mono block truncate">
                      {letter.digitalSignature.signedByEmail}
                    </span>
                  )}
                </div>

                <div className="bg-white/90 p-2.5 rounded-xl border border-emerald-100">
                  <span className="text-[10px] text-slate-500 block mb-0.5">معرّف المعتمِد:</span>
                  <span className="font-mono font-bold text-emerald-800">
                    {letter.digitalSignature.certificateSerial || 'CERT-ABY-STORED'}
                  </span>
                </div>

                <div className="bg-white/90 p-2.5 rounded-xl border border-emerald-100">
                  <span className="text-[10px] text-slate-500 block mb-0.5">طريقة حساب البصمة:</span>
                  <span className="font-semibold text-slate-800 text-[11px]">
                    {letter.digitalSignature.algorithm === 'SHA-256 / approval-v1' ? 'SHA-256 / approval-v1' : 'سجل اعتماد سابق'}
                  </span>
                </div>

                <div className="bg-white/90 p-2.5 rounded-xl border border-emerald-100">
                  <span className="text-[10px] text-slate-500 block mb-0.5">بصمة سجل الاعتماد:</span>
                  <span
                    className="font-mono text-[10px] font-bold text-emerald-950 truncate block"
                    title={letter.digitalSignature.signatureHash}
                  >
                    {letter.digitalSignature.signatureHash}
                  </span>
                </div>
              </div>

              {qrThumbnail && (
                <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-emerald-900 border-t border-emerald-100">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="text-[11px] font-medium text-slate-700">
                      يوثّق هذا السجل الاعتماد داخل المنصة ولا يثبت صحة نسخة خارجية من الوثيقة.
                    </span>
                  </div>
                  <button
                    onClick={() => setShowPrintView(true)}
                    className="text-xs text-emerald-800 hover:text-emerald-950 font-bold underline cursor-pointer shrink-0"
                  >
                    معاينة الختم في وثيقة A4 الرسمية
                  </button>
                </div>
              )}
            </div>
          )}

          {/* قسم التأشيرات والتوجيهات الإدارية الداخلية */}
          <div className="pt-4 border-t border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Tag className="w-4 h-4 text-amber-700" />
                <h3 className="text-xs font-bold text-slate-900">التأشيرات والتوجيهات الإدارية</h3>
                <span className="text-[11px] bg-amber-100 text-amber-800 px-2 py-0.2 rounded-full font-bold">
                  {letter.directives ? letter.directives.length : 0}
                </span>
              </div>

              {(isManager || isClerk) && letter.status === 'sent' && (
                <button
                  onClick={() => setShowDirectiveForm(!showDirectiveForm)}
                  className="text-xs font-bold text-amber-800 hover:text-amber-900 bg-amber-50 hover:bg-amber-100 px-3 py-1 rounded-lg border border-amber-300 transition cursor-pointer"
                >
                  {showDirectiveForm ? 'إلغاء' : '+ إضافة تأشيرة توجيهية'}
                </button>
              )}
            </div>

            {/* Form to add directive */}
            {showDirectiveForm && (
              <form
                onSubmit={handleAddDirective}
                className="p-4 bg-amber-50/50 rounded-xl border border-amber-200 space-y-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      نوع التأشيرة / التوجيه:
                    </label>
                    <select
                      value={directiveType}
                      onChange={(e) => setDirectiveType(e.target.value as DirectiveType)}
                      className="w-full p-2 text-xs rounded-lg border border-slate-300 bg-white"
                    >
                      <option value="implement">«للتنفيذ بموجبه»</option>
                      <option value="inform">«للإفادة والاطلاع»</option>
                      <option value="study">«للدراسة وإبداء الرأي»</option>
                      <option value="archive">«للحفظ في الأرشيف»</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      القسم أو الإدارة الموجه إليها:
                    </label>
                    <input
                      type="text"
                      placeholder="مثال: الشؤون المالية، إدارة الرقابة، الشؤون القانونية..."
                      value={directiveDept}
                      onChange={(e) => setDirectiveDept(e.target.value)}
                      className="w-full p-2 text-xs rounded-lg border border-slate-300 bg-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    نص التوجيه أو الملاحظة الإدارية:
                  </label>
                  <textarea
                    rows={2}
                    placeholder="اكتب التوجيه الصادر بدقة..."
                    value={directiveNotes}
                    onChange={(e) => setDirectiveNotes(e.target.value)}
                    required
                    className="w-full p-2 text-xs rounded-lg border border-slate-300 bg-white"
                  />
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowDirectiveForm(false)}
                    className="px-3 py-1.5 text-xs text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200 cursor-pointer"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    disabled={directiveSubmitting}
                    className="px-4 py-1.5 text-xs font-bold text-white bg-amber-700 hover:bg-amber-800 rounded-lg shadow-2xs cursor-pointer"
                  >
                    {directiveSubmitting ? 'جاري الحفظ...' : 'حفظ التأشيرة والتوجيه'}
                  </button>
                </div>
              </form>
            )}

            {/* Directives List */}
            {(!letter.directives || letter.directives.length === 0) ? (
              <p className="text-xs text-slate-400 p-3 bg-slate-50 rounded-lg border border-dashed border-slate-200 text-center">
                لم يتم تسجيل أي تأشيرات أو توجيهات داخلية على هذا الخطاب حتى الآن
              </p>
            ) : (
              <div className="space-y-2">
                {letter.directives.map((dir) => {
                  const typeLabels: Record<DirectiveType, { label: string; color: string }> = {
                    implement: { label: 'للتنفيذ بموجبه', color: 'bg-emerald-100 text-emerald-800' },
                    inform: { label: 'للإفادة والاطلاع', color: 'bg-blue-100 text-blue-800' },
                    study: { label: 'للدراسة وإبداء الرأي', color: 'bg-purple-100 text-purple-800' },
                    archive: { label: 'للحفظ بالأرشيف', color: 'bg-slate-100 text-slate-800' },
                  };
                  const badge = typeLabels[dir.directiveType] || typeLabels.implement;

                  return (
                    <div
                      key={dir.id}
                      className="p-3 bg-amber-50/40 rounded-xl border border-amber-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${badge.color}`}>
                            {badge.label}
                          </span>
                          <span className="text-xs font-bold text-slate-800">
                            موجه إلى: {dir.targetDepartment}
                          </span>
                        </div>
                        <p className="text-xs text-slate-700 pr-1">«{dir.notes}»</p>
                      </div>
                      <div className="text-left text-[10px] text-slate-500 shrink-0">
                        <span className="block font-semibold text-slate-700">بواسطة: {dir.authorName}</span>
                        <span>{formatDateYemen(dir.createdAt)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* قسم المرفقات الرسمية والتحميل */}
          <div className="pt-4 border-t border-slate-200 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Paperclip className="w-4 h-4 text-slate-600" />
                <h3 className="text-xs font-bold text-slate-900">المرفقات الرسمية المعتمدة</h3>
                <span className="text-[11px] bg-slate-100 text-slate-700 px-2 py-0.2 rounded-full font-bold">
                  {attachments.length} / 3
                </span>
              </div>
              <span className="text-[11px] text-slate-400">الحد الأقصى 5 ميغابايت (PDF، صور)</span>
            </div>

            {attachments.length === 0 ? (
              <div className="p-4 bg-slate-50 rounded-lg border border-dashed border-slate-300 text-center text-xs text-slate-500">
                لا توجد مرفقات ملحقة بهذه المراسلة
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {attachments.map((att) => (
                  <div
                    key={att.id}
                    className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between gap-3 hover:border-emerald-300 transition"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
                        <FileText className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate" title={att.fileName}>
                          {att.fileName}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          {(att.fileSize / 1024).toFixed(1)} ك.ب • {att.fileType.split('/')[1]?.toUpperCase()}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() => handleDownloadAttachment(att)}
                        className="p-1.5 text-emerald-700 hover:text-emerald-900 hover:bg-emerald-100 rounded-md transition cursor-pointer"
                        title="تنزيل المرفق الآمن"
                      >
                        <Download className="w-4 h-4" />
                      </button>

                      {letter.status === 'draft' && isAuthor && letter.caseStep !== 'final_reply' && (
                        <button
                          onClick={() => handleDeleteAttachment(att.id)}
                          disabled={actionLoading}
                          className="p-1.5 text-red-600 hover:text-red-800 hover:bg-red-50 rounded-md transition cursor-pointer"
                          title="حذف المرفق"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* رفع مرفق جديد (أثناء المسودة ولمحررها فقط) */}
            {letter.status === 'draft' && isAuthor && letter.caseStep !== 'final_reply' && attachments.length < 3 && (
              <form onSubmit={handleFileUpload} className="p-3 bg-emerald-50/50 border border-emerald-200 rounded-xl space-y-3">
                <div className="flex items-center justify-between text-xs font-bold text-emerald-900">
                  <span>إضافة مرفق جديد إلى المسودة</span>
                  <span className="text-[10px] text-emerald-700 font-normal">يتم فحص التوقيع السحري والحجم</span>
                </div>
                <div className="flex flex-col sm:flex-row items-center gap-3">
                  <input
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg"
                    onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                    className="w-full text-xs text-slate-600 file:mr-0 file:ml-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-emerald-800 file:text-white hover:file:bg-emerald-900 cursor-pointer"
                  />
                  <button
                    type="submit"
                    disabled={!selectedFile || uploading}
                    className="w-full sm:w-auto px-4 py-1.5 text-xs font-bold text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg shadow-2xs transition disabled:opacity-50 shrink-0 cursor-pointer"
                  >
                    {uploading ? 'جاري الفحص والرفع...' : 'رفع المرفق'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>

        {/* شريط الإجراءات والاعتمادات وفق الصلاحيات */}
        <div className="p-5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-500">
            {letter.status === 'draft' && 'الحالة الحالية: مسودة قيد التحرير لدى الكاتب.'}
            {letter.status === 'pending' && 'الحالة الحالية: قيد مراجعة واعتماد مدير المكتب المصدر.'}
            {letter.status === 'approved' && 'الحالة الحالية: معتمدة وجاهزة للإرسال.'}
            {letter.status === 'sent' && 'الحالة الحالية: مرسلة رسمياً ومستلمة لدى الجهات المعنية.'}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* 1. إحالة المسودة للاعتماد (للكاتب المصدر أثناء draft) */}
            {canEditDraft && needsPaperScan && (
              <p role="status" className="text-sm text-amber-900">أرفق نسخة ممسوحة من الوارد الورقي قبل الإحالة للاعتماد.</p>
            )}
            {canEditDraft && (
              <button
                disabled={!canSubmitDraft || actionLoading}
                onClick={() => setModalType('submit')}
                className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-lg shadow-sm transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
              >
                <FileCheck2 className="w-4 h-4" />
                <span>إحالة المسودة للاعتماد</span>
              </button>
            )}

            {/* 2. اعتماد المراسلة أو إعادتها (لمدير المكتب المصدر أثناء pending) */}
            {letter.status === 'pending' && isSourceOffice && (isManager || user?.canApprove) && (
              <>
                <button
                  onClick={() => setModalType('return')}
                  className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-amber-900 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-lg shadow-2xs transition cursor-pointer"
                >
                  <CornerUpLeft className="w-4 h-4 text-amber-800" />
                  <span>إرجاع للمسودة مع ملاحظة</span>
                </button>

                <button
                  onClick={() => setModalType('approve')}
                  className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg shadow-sm transition cursor-pointer"
                >
                  <CheckCircle className="w-4 h-4" />
                  <span>اعتماد المراسلة في سجل المنصة</span>
                </button>
              </>
            )}

            {/* 3. إرسال المراسلة المعتمدة (للكاتب أو مدير المصدر أثناء approved) */}
            {letter.status === 'approved' && isSourceOffice && (isAuthor || isManager) && (
              <button
                onClick={() => setModalType('send')}
                className="flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-blue-800 hover:bg-blue-900 rounded-lg shadow-sm transition cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>{letter.caseStep === 'final_reply' ? 'إرسال الرد النهائي وإغلاق المعاملة' : 'إرسال المراسلة إلى الجهة المستلمة'}</span>
              </button>
            )}

            {/* 4. إحالة واردة لمكتب إضافي (لمدير المكتب المستلم أثناء sent) */}
            {letter.status === 'sent' && !letter.caseStep && !caseView && !isSourceOffice && isManager && availableForwardTargets.length > 0 && (
              <button
                onClick={() => { setForwardTargetOffice(''); setModalType('forward'); }}
                className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-indigo-800 hover:bg-indigo-900 rounded-lg shadow-sm transition cursor-pointer"
              >
                <Forward className="w-4 h-4" />
                <span>إحالة إلى مكتب إضافي</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* نوافذ التأكيد للعمليات الحساسة */}

      {/* نافذة تأكيد الإحالة للاعتماد */}
      <ConfirmModal
        isOpen={modalType === 'submit' && canSubmitDraft}
        title="تأكيد إحالة المراسلة للاعتماد"
        message="هل أنت متأكد من إحالة هذه المراسلة لمدير المكتب للاعتماد الرسمي؟ لن تتمكن من تعديل نصها أثناء مراجعتها."
        confirmLabel="نعم، إحالة للاعتماد"
        onConfirm={() => handleAction('submit')}
        onCancel={() => setModalType(null)}
        loading={actionLoading}
      />

      {/* نافذة تأكيد الإرجاع للاستدراك مع ملاحظة */}
      <ConfirmModal
        isOpen={modalType === 'return'}
        title="إعادة المراسلة إلى مسودة مع ملاحظة توجيهية"
        message="يرجى توضيح سبب إعادة المراسلة لصاحب المسودة لتعديلها قبل إعادة إحالتها."
        confirmLabel="إعادة لمسودة"
        variant="warning"
        requiresNote={true}
        notePlaceholder="اكتب توجيهات التعديل والتصحيح المطلوبة..."
        onConfirm={(note) => handleAction('return', 'POST', { note })}
        onCancel={() => setModalType(null)}
        loading={actionLoading}
      />

      {/* نافذة تأكيد الاعتماد والتوقيع الرقمي */}
      <ConfirmModal
        isOpen={modalType === 'approve'}
        title="اعتماد المراسلة في سجل المنصة"
        message={`سيتم تسجيل اسمك (${user?.displayName}) ووقت الاعتماد وحساب بصمة للمحتوى والمرفقات.`}
        confirmLabel="تأكيد الاعتماد"
        variant="primary"
        onConfirm={() => handleAction('approve')}
        onCancel={() => setModalType(null)}
        loading={actionLoading}
      />

      {/* نافذة تأكيد الإرسال */}
      <ConfirmModal
        isOpen={modalType === 'send'}
        title="تأكيد تصدير وإرسال المراسلة"
        message={`هل أنت متأكد من إرسال المراسلة رسمياً؟ سينتقل المستند إلى صندوق الوارد الخاص بالجهة المستلمة فوراً مع المرفقات المعتمدة.`}
        confirmLabel="نعم، إرسال الآن"
        variant="primary"
        onConfirm={() => handleAction('send')}
        onCancel={() => setModalType(null)}
        loading={actionLoading}
      />

      {/* نافذة إحالة واردة لمكتب إضافي */}
      {modalType === 'forward' && (
        <ViewportDialog label="إحالة المراسلة إلى مكتب إضافي" close={() => { if (!actionLoading) setModalType(null); }}>
          <div className="w-full max-w-md bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden text-right p-5 space-y-4">
            <h3 className="text-base font-bold text-slate-900">إحالة المراسلة إلى مكتب إضافي</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              اختر المكتب أو المديرية المراد إحالة المراسلة إليها:
            </p>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">الجهة المحال إليها:</label>
              <select
                value={availableForwardTargets.some(o => o.id === forwardTargetOffice) ? forwardTargetOffice : ''} disabled={actionLoading}
                onChange={(e) => setForwardTargetOffice(e.target.value as OfficeId)}
                className="w-full p-2.5 text-xs font-bold rounded-lg border border-slate-300 bg-white"
              >
                <option value="" disabled>اختر الجهة المحال إليها</option>{availableForwardTargets.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nameAr}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t">
              <button
                type="button"
                onClick={() => setModalType(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => { if (!actionLoading && availableForwardTargets.some(o => o.id === forwardTargetOffice)) handleAction('forward', 'POST', { targetOfficeId: forwardTargetOffice }); }}
                disabled={actionLoading || !availableForwardTargets.some(o => o.id === forwardTargetOffice)}
                className="px-5 py-2 text-xs font-bold text-white bg-indigo-800 hover:bg-indigo-900 rounded-lg cursor-pointer"
              >
                {actionLoading ? 'جاري الإحالة...' : 'تأكيد الإحالة الرسمية'}
              </button>
            </div>
          </div>
        </ViewportDialog>
      )}

      {/* نافذة تأكيد الأرشفة */}
      <ConfirmModal
        isOpen={modalType === 'archive'}
        title={letter.caseStep === 'final_reply' ? 'إرسال الرد النهائي وإغلاق المعاملة' : 'أرشفة المراسلة'}
        message={letter.caseStep === 'final_reply' ? 'سيصل الرد والمرفقات المختارة إلى مكتب الصحة، وتُغلق المعاملة عند نجاح الإرسال.' : 'سيتم نقل هذه المراسلة إلى أرشيف مكتبك فقط دون المساس بصناديق المكاتب الأخرى أو صلاحياتها.'}
        confirmLabel={letter.caseStep === 'final_reply' ? 'إرسال وإغلاق' : 'نعم، أرشفة'}
        onConfirm={() => handleAction('archive')}
        onCancel={() => setModalType(null)}
        loading={actionLoading}
      />

      {/* نافذة تأكيد الاستعادة من الأرشيف */}
      <ConfirmModal
        isOpen={modalType === 'unarchive'}
        title="استعادة المراسلة من الأرشيف"
        message="سيتم استعادة المراسلة إلى صندوق مكتبك النشط."
        confirmLabel="استعادة الآن"
        onConfirm={() => handleAction('unarchive')}
        onCancel={() => setModalType(null)}
        loading={actionLoading}
      />
    </div>
  );
};
