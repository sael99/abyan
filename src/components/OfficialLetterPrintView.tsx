import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileDown,
  Printer,
  ShieldCheck,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import React, { useEffect, useRef, useState } from 'react';
import { Attachment, Letter, Office } from '../types';

interface OfficialLetterPrintViewProps {
  letter: Letter;
  attachments?: Attachment[];
  offices?: Office[];
  onClose: () => void;
}

export const OfficialLetterPrintView: React.FC<OfficialLetterPrintViewProps> = ({
  letter,
  attachments = [],
  offices = [],
  onClose,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [printStatus, setPrintStatus] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const letterDocRef = useRef<HTMLDivElement>(null);

  const sourceOffice = offices.find(o => o.id === letter.sourceOfficeId);
  const destOffice = offices.find(o => o.id === letter.originalDestinationOfficeId);

  useEffect(() => {
    setQrDataUrl('');
    if (letter.status !== 'sent' || letter.caseStep || (letter.sourceOfficeId === 'health' && letter.originalDestinationOfficeId === 'governor_office' && !letter.isCircular)) return;
    let active = true;
    // Generate QR verification link
    const origin = window.location.origin;
    const verifyUrl = `${origin}${import.meta.env.BASE_URL}?verify=${letter.referenceNumber}`;
    QRCode.toDataURL(verifyUrl, { width: 140, margin: 1 })
      .then(url => { if (active) setQrDataUrl(url); })
      .catch(err => console.warn('QR Code generation error:', err));
    return () => { active = false; };
  }, [letter]);

  /**
   * إنشاء كود HTML متكامل للوثيقة الرسمية للطباعة المباشرة أو التصدير
   */
  const generateStandaloneHtml = (): string => {
    const content = letterDocRef.current?.innerHTML || '';
    const heading = letter.status === 'draft' ? 'مسودة في انتظار الاعتماد'
      : letter.status === 'pending' ? 'مراسلة قيد الاعتماد'
      : letter.status === 'sent' ? 'مراسلة مرسلة'
      : 'مراسلة معتمدة';

    // Local layout shared by the print frame and the downloaded HTML.
    // User-supplied values appear only in the React-escaped document content.
    return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${heading} — محافظة أبين</title>
  <style>
    @page { size: A4 portrait; margin: 12mm 15mm; }
    * { box-sizing: border-box; }
    body { font: 14px/1.5 Tahoma,Arial,sans-serif; margin: 0; color: #0f172a; background: white;
      -webkit-print-color-adjust: exact; print-color-adjust: exact; overflow-wrap: anywhere; }
    p, ul { margin: 0; }
    ul { padding-inline-start: 1.5em; }
    .no-print { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
      background: #0f172a; color: white; padding: 12px 24px; gap: 12px; }
    button { font: inherit; color: white; background: #047857; border: 0; border-radius: 6px; padding: 8px 16px; }
    .print-container { max-width: 190mm; margin: auto; padding: 5mm; }
    .flex { display: flex; gap: 6px; }
    .flex > * { min-width: 0; }
    .flex-col { flex-direction: column; }
    .items-center { align-items: center; }
    .items-end { align-items: end; }
    .justify-between { justify-content: space-between; }
    .justify-center { justify-content: center; }
    .text-left { text-align: left; }
    .text-right { text-align: right; }
    .text-center { text-align: center; }
    .text-justify { text-align: justify; }
    .font-bold, .font-semibold { font-weight: bold; }
    .font-mono { font-family: monospace; }
    .text-base { font-size: 16px; }
    .text-xs { font-size: 12px; }
    [class*="text-["] { font-size: 10px; }
    [class*="text-emerald-"] { color: #065f46; }
    .text-rose-700 { color: #9f1239; }
    .text-purple-900 { color: #581c87; }
    .letter-preview-head { padding-bottom: 12px; border-bottom: 2px solid; break-inside: avoid; }
    .letter-preview-head > * { flex: 1; }
    .rounded-full { color: #92400e; background: #fffbeb; border: 2px solid #d97706; border-radius: 50%; padding: 7px; }
    .rounded-full svg { width: 36px; height: 36px; }
    .mt-8, .mt-6 { margin-top: 16px; }
    .bg-slate-100 { background: #f1f5f9; padding: 10px; margin-block: 12px; border: 1px solid #cbd5e1; break-after: avoid; }
    .whitespace-pre-wrap { white-space: pre-wrap; font: 16px/1.8 Tahoma,Arial,sans-serif; min-height: 48mm; orphans: 3; widows: 3; }
    .border-t { padding-top: 8px; border-top: 1px solid #cbd5e1; }
    .border-amber-200 { background: #fffbeb; padding: 10px; border: 1px solid #fde68a; }
    .border-t-2 { margin-top: 20px; padding-top: 14px; border-top: 2px solid; break-inside: avoid; }
    .border-t-2 > .flex > * { flex: 1; }
    .border-t-2 img { width: 25mm; height: 25mm; flex: none; }
    .letter-preview-signature > div { margin-top: 6px; padding: 9px; border: 1px solid #047857; background: #ecfdf5; }
    .letter-preview-signature .border-dashed { border: 1px dashed #64748b; background: white; }
    .letter-preview-signature svg { flex: none; width: 16px; height: 16px; }
    @media screen and (max-width: 600px) {
      .letter-preview-head, .border-t-2 > .flex { flex-direction: column; align-items: stretch; }
    }
    @media print {
      .no-print { display: none !important; }
      .print-container { padding: 0; margin: 0; max-width: 100%; }
    }
  </style>
</head>
<body>
  <div class="no-print">
    <strong>${heading} — محافظة أبين</strong>
    <button onclick="window.print()">طباعة أو حفظ بصيغة PDF</button>
  </div>
  <div class="print-container">${content}</div>
</body>
</html>`;
  };

  /**
   * تشغيل الطباعة داخل نافذة/إطار معزول لمنع قيود الـ iframe في المتصفح
   */
  const handlePrint = () => {
    setPrintStatus('جاري تهيئة أمر الطباعة...');

    try {
      // 1. إنشاء إطار طباعة معزول مخصص
      const printFrame = document.createElement('iframe');
      printFrame.name = 'print_frame_' + Date.now();
      printFrame.style.position = 'fixed';
      printFrame.style.right = '0';
      printFrame.style.bottom = '0';
      printFrame.style.width = '0';
      printFrame.style.height = '0';
      printFrame.style.border = 'none';
      document.body.appendChild(printFrame);

      const frameDoc = printFrame.contentWindow?.document;
      if (frameDoc) {
        frameDoc.open();
        frameDoc.write(generateStandaloneHtml());
        frameDoc.close();

        setTimeout(() => {
          try {
            printFrame.contentWindow?.focus();
            printFrame.contentWindow?.print();
            setPrintStatus(null);
          } catch (err) {
            console.warn('Iframe print blocked, falling back to window.print:', err);
            window.print();
            setPrintStatus(null);
          }

          // تنظيف الإطار بعد انتهاء الحوار
          setTimeout(() => {
            try {
              document.body.removeChild(printFrame);
            } catch {}
          }, 4000);
        }, 500);
      } else {
        window.print();
        setPrintStatus(null);
      }
    } catch (e) {
      console.warn('Standard print fallback:', e);
      try {
        window.print();
      } catch {
        // إذا حجب المتصفح الطباعة تماماً، نقوم بتنزيل الملف فوراً كبديل موثوق
        handleExportPdfHtml();
      }
      setPrintStatus(null);
    }
  };

  /**
   * تصدير الوثيقة كملف HTML رسمي متكامل يفتح في أي متصفح ويطبع A4 فوراً
   */
  const handleExportPdfHtml = () => {
    try {
      const htmlContent = generateStandaloneHtml();
      const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `وثيقة_رسمية_${letter.referenceNumber}.html`;
      document.body.appendChild(a);
      a.click();
      URL.revokeObjectURL(url);
      a.remove();
      setPrintStatus('تم تنزيل ملف HTML. افتحه واختر الطباعة ثم «حفظ بصيغة PDF».');
      setTimeout(() => setPrintStatus(null), 4000);
    } catch (err) {
      console.warn('Export error:', err);
    }
  };

  const handleCopyReference = () => {
    navigator.clipboard.writeText(letter.referenceNumber);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return createPortal(
    <div className="letter-preview-overlay fixed inset-0 z-50 overflow-y-auto bg-slate-900/85 backdrop-blur-sm flex justify-center p-3 sm:p-6 print:p-0 print:bg-white print:static">
      <div className="bg-white w-full max-w-4xl rounded-2xl shadow-2xl overflow-hidden print:shadow-none print:w-full print:max-w-none flex flex-col my-auto print:my-0">
        {/* Top Control Bar (Hidden during print) */}
        <div className="bg-slate-900 text-white px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 print:hidden border-b border-slate-800">
          <div className="flex items-center gap-2">
            <div className="p-1.5 bg-emerald-800 rounded-lg text-emerald-300">
              <Printer className="w-4 h-4" />
            </div>
            <div>
              <span className="font-bold text-sm block">معاينة وطباعة الوثيقة الرسمية (A4)</span>
              <span className="text-[10px] text-slate-400 font-mono">المرجع: {letter.referenceNumber}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* زر الطباعة المباشرة */}
            <button
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 rounded-lg text-xs font-bold shadow-md transition-colors cursor-pointer"
              title="طباعة مباشرة للوثيقة"
            >
              <Printer className="w-4 h-4" />
              <span>طباعة الوثيقة (A4)</span>
            </button>

            {/* زر تصدير وحفظ PDF البديل والمضمون */}
            <button
              onClick={handleExportPdfHtml}
              className="inline-flex items-center gap-1.5 bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-slate-700 px-3 py-2 rounded-lg text-xs font-semibold shadow-sm transition-colors cursor-pointer"
              title="تصدير كملف جاهز للطباعة والحفظ بصيغة PDF"
            >
              <FileDown className="w-4 h-4 text-emerald-400" />
              <span>تنزيل HTML للطباعة أو الحفظ بصيغة PDF</span>
            </button>

            {/* زر نسخ الرقم المرجعي */}
            <button
              onClick={handleCopyReference}
              className="p-2 text-slate-300 hover:text-white rounded-lg hover:bg-slate-800 transition-colors border border-slate-800 cursor-pointer"
              title="نسخ الرقم المرجعي"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
            </button>

            {/* زر إغلاق المعاينة */}
            <button
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors cursor-pointer mr-1"
              title="إغلاق المعاينة"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* تنبيه حالة الطباعة إن وجد */}
        {printStatus && (
          <div className="bg-emerald-50 border-b border-emerald-200 px-4 py-2 text-xs text-emerald-900 font-semibold flex items-center justify-between print:hidden">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>{printStatus}</span>
            </div>
            <span className="text-[10px] text-slate-500">
              إذا لم يظهر حوار الطباعة، نزّل ملف HTML وافتحه في المتصفح.
            </span>
          </div>
        )}

        {/* Official Letter A4 Document Canvas */}
        <div
          ref={letterDocRef}
          id="printable-official-letter"
          className="p-6 sm:p-12 print:p-6 flex-1 flex flex-col justify-between text-slate-900 border-4 sm:border-8 border-double border-slate-300 m-2 sm:m-4 print:m-0 print:border-none min-h-[960px] bg-white"
        >
          <div>
            {/* Republic & Governorate Official Letterhead */}
            <div className="letter-preview-head flex items-start justify-between border-b-2 border-slate-900 pb-5 text-sm">
              <div className="text-right space-y-1">
                <p className="font-bold text-base text-slate-950">الجمهورية اليمنية</p>
                <p className="font-medium text-slate-800">وزارة الإدارة المحلية</p>
                <p className="font-bold text-emerald-900">محافظة أبين</p>
                <p className="font-semibold text-slate-900">
                  {sourceOffice ? sourceOffice.nameAr : letter.sourceOfficeId}
                </p>
              </div>

              {/* Official Emblem Representation */}
              <div className="text-center flex flex-col items-center">
                <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full border-2 border-amber-600 flex items-center justify-center p-1 bg-amber-50 shadow-xs">
                  <ShieldCheck className="w-8 h-8 sm:w-10 sm:h-10 text-amber-700" />
                </div>
                <span className="text-[11px] font-bold text-slate-700 mt-1">شعار المحافظة المعتمد</span>
                <span className="text-[10px] text-slate-500">منظومة المراسلات الرسمية</span>
              </div>

              <div className="text-left space-y-1 font-mono text-xs">
                <p>
                  <span className="font-sans font-bold text-slate-800 ml-1">الرقم المرجعي:</span>{' '}
                  <span className="text-emerald-900 font-bold">{letter.referenceNumber}</span>
                </p>
                <p>
                  <span className="font-sans font-bold text-slate-800 ml-1">التاريخ:</span>{' '}
                  {new Date(letter.sentAt || letter.createdAt).toLocaleDateString('ar-YE', {
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric',
                  })}
                </p>
                <p>
                  <span className="font-sans font-bold text-slate-800 ml-1">درجة الأسبقية:</span>{' '}
                  <span className="font-sans font-bold text-rose-700">
                    {letter.priority === 'top_urgent'
                      ? 'عاجل وهام جداً'
                      : letter.priority === 'urgent'
                      ? 'عاجل'
                      : 'عادي'}
                  </span>
                </p>
                <p>
                  <span className="font-sans font-bold text-slate-800 ml-1">درجة السرية:</span>{' '}
                  <span className="font-sans font-bold text-purple-900">
                    {letter.confidentiality === 'top_secret'
                      ? 'سري للغاية ومكتوم'
                      : letter.confidentiality === 'confidential'
                      ? 'سري'
                      : 'عادي'}
                  </span>
                </p>
              </div>
            </div>

            {/* Official Addressee Header */}
            <div className="mt-8 space-y-3">
              <div className="text-right">
                <p className="text-base font-bold text-slate-900">
                  الأخ /{' '}
                  {letter.isCircular
                    ? 'الإخوة مدراء عموم المكاتب التنفيذية ومدراء عموم المديريات بمحافظة أبين المحترمون'
                    : `مدير عام ${destOffice ? destOffice.nameAr : letter.originalDestinationOfficeId} المحترم`}
                </p>
                <p className="text-sm font-semibold text-slate-700 mt-1">
                  حياكم الله وبياكم،،،
                </p>
              </div>

              {/* Title & Subject */}
              <div className="bg-slate-100 p-3 rounded border border-slate-300 text-center my-4">
                <span className="font-bold text-slate-700 ml-2">الموضوع:</span>
                <span className="font-bold text-slate-950 text-base">{letter.title}</span>
              </div>

              {/* Main Body */}
              <div className="mt-6 text-justify text-slate-900 leading-relaxed text-sm sm:text-base whitespace-pre-wrap font-serif min-h-[220px]">
                {letter.body}
              </div>

              {/* Attachments Note if any */}
              {attachments.length > 0 && (
                <div className="mt-6 pt-3 border-t border-dashed border-slate-300 text-xs text-slate-600">
                  <span className="font-bold text-slate-800">المرفقات الرسمية المقترنة ({attachments.length}):</span>
                  <ul className="list-disc list-inside mt-1 space-y-0.5">
                    {attachments.map(att => (
                      <li key={att.id}>
                        {att.fileName} (حجم الملف: {(att.fileSize / 1024).toFixed(1)} ك.ب)
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Directives Section if available */}
              {letter.directives && letter.directives.length > 0 && (
                <div className="mt-6 p-4 rounded-lg bg-amber-50/70 border border-amber-200 text-xs">
                  <p className="font-bold text-amber-900 mb-2">التأشيرات والتوجيهات الإدارية الصادرة:</p>
                  <div className="space-y-2">
                    {letter.directives.map((dir, idx) => (
                      <div key={idx} className="border-r-2 border-amber-500 pr-2">
                        <span className="font-semibold text-slate-900">
                          توجيه إلى [{dir.targetDepartment}]:{' '}
                        </span>
                        <span className="text-slate-800 font-medium">«{dir.notes}»</span>
                        <span className="text-[10px] text-slate-500 mr-2">
                          (صاحب التوجيه: {dir.authorName})
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Footer: Official Signatures, Seal & Barcode QR */}
          <div className="mt-12 pt-6 border-t-2 border-slate-900">
            <div className="flex items-end justify-between flex-wrap gap-4">
              {/* QR Verification Stamp */}
              {qrDataUrl ? <div className="flex items-center gap-3">
                <img
                  src={qrDataUrl}
                  alt="رمز التحقق الرقمي"
                  className="w-22 h-22 sm:w-24 sm:h-24 border border-slate-300 p-1 bg-white rounded shadow-2xs"
                />
                <div className="text-right text-[11px] text-slate-600 space-y-0.5">
                  <p className="font-bold text-slate-900">رمز الاستعلام عن المرجع</p>
                  <p>امسح الرمز للتحقق من صحة الوثيقة</p>
                  <p className="font-mono text-[10px] text-emerald-800 font-bold">
                    {letter.referenceNumber}
                  </p>
                </div>
              </div> : <p className="text-xs text-slate-600">مرجع المراسلة {letter.referenceNumber}</p>}

              {/* Official Seal and Digital Signature */}
              <div className="letter-preview-signature text-center min-w-[240px] space-y-1">
                <p className="text-xs font-bold text-slate-800">
                  {letter.digitalSignature?.signerTitle || 'الاعتماد الإداري'}
                </p>
                {letter.digitalSignature ? (
                  <div className="border-2 border-emerald-600 bg-emerald-50/60 rounded-xl p-3 mt-1.5 shadow-2xs space-y-1 text-right">
                    <div className="flex items-center justify-between pb-1 border-b border-emerald-200">
                      <div className="flex items-center gap-1 text-emerald-800 font-bold text-xs">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        <span>سجل اعتماد داخل المنصة</span>
                      </div>
                      <span className="text-[9px] bg-emerald-100 text-emerald-900 font-mono px-1.5 py-0.5 rounded font-bold">
                        {letter.digitalSignature.certificateSerial || 'غير مسجّل'}
                      </span>
                    </div>

                    <p className="text-xs font-bold text-slate-950 pt-0.5">
                      {letter.digitalSignature.signedByName}
                    </p>
                    {letter.digitalSignature.signedByEmail && (
                      <p className="text-[10px] text-slate-500 font-mono">
                        {letter.digitalSignature.signedByEmail}
                      </p>
                    )}

                    <div className="pt-1 border-t border-emerald-200/60 flex items-center justify-between text-[9px] font-mono text-emerald-900">
                      <span>{letter.digitalSignature.algorithm === 'SHA-256 / approval-v1' && typeof letter.digitalSignature.signatureHash === 'string' && /^ABY-SIG-[A-F0-9]{64}$/.test(letter.digitalSignature.signatureHash)
                        ? 'البصمة: ' + letter.digitalSignature.signatureHash.slice(8, 24) + '…' : 'بصمة غير متاحة أو سابقة'}</span>
                      <span>
                        {Number.isFinite(Date.parse(letter.digitalSignature.signedAt)) ? new Date(letter.digitalSignature.signedAt).toLocaleDateString('ar-YE') : 'تاريخ غير مسجّل'}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="h-16 flex items-center justify-center text-xs text-slate-400 border border-dashed border-slate-200 rounded">
                    {letter.status === 'draft' || letter.status === 'pending' ? '(في انتظار الاعتماد الرسمي)' : 'لا يتوفر سجل اعتماد'}
                  </div>
                )}
              </div>
            </div>

            <div className="mt-6 text-center text-[10px] text-slate-500 border-t border-slate-200 pt-2 flex items-center justify-between">
              <span>منظومة المراسلات الحكومية الموحدة - ديوان عام محافظة أبين</span>
              <span>تاريخ الطباعة: {new Date().toLocaleDateString('ar-YE')}</span>
              <span>الاستعلام بالمرجع يطابق السجل فقط ولا يفحص النسخة المطبوعة</span>
            </div>
          </div>
        </div>
      </div>
    </div>, document.body
  );
};
