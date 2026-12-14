import { ArchiveGovernance } from './ArchiveGovernance';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { caseStatusLabels, caseTemplates, reviewerNames, type CaseStep, type CaseView, type DraftOption } from '../../shared/cases';
import type { Attachment, Letter } from '../types';

// Mirrors MAX_ATTACHMENTS enforced by server/caseService.ts for final replies.
const maxSharedAttachments = 3;

const stepLabels: Record<CaseStep, string> = {
  request: 'الطلب الأصلي',
  consultation: 'طلب إفادة',
  opinion: 'إفادة',
  final_reply: 'الرد النهائي',
};

interface Props {
  view?: CaseView;
  letter: Letter;
  attachments: Attachment[];
  token: string;
  canEdit: boolean;
  onOpenLetter: (id: string) => void;
  onRefresh: () => Promise<void>;
}

export function CasePanel({ view, letter, attachments, token, canEdit, onOpenLetter, onRefresh }: Props) {
  const [mode, setMode] = useState<'create' | 'edit' | 'attachments' | 'request' | 'respond' | 'acknowledge'>();
  const [draftOption, setDraftOption] = useState<DraftOption>();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [supplement, setSupplement] = useState<File>();
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const candidates = mode === 'create' ? draftOption?.attachments : view?.editableSelection;
  const base = `/api/letters/${letter.id}`;

  function start(nextMode: typeof mode, option?: DraftOption) {
    setDraftOption(option);
    setSupplement(undefined);
    setError('');
    setTitle(nextMode === 'edit' ? letter.title : '');
    setBody(nextMode === 'edit' ? letter.body : '');
    setSelected(nextMode === 'attachments' ? attachments.map(file => file.id) : []);
    setMode(nextMode);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!mode || busy || (mode === 'edit' ? !canEdit : !view)) return;
    setBusy(true);
    setError('');
    const isFollowup = mode === 'request' || mode === 'respond' || mode === 'acknowledge';
    const suffix = isFollowup ? '/case-followup' : mode === 'create' ? '/case-draft' : mode === 'attachments' ? '/case-attachments' : '';
    const payload = isFollowup ? { action: mode, message: body } : mode === 'edit'
      ? { title, body, destinationOfficeId: letter.originalDestinationOfficeId, isCircular: Boolean(letter.isCircular) }
      : mode === 'create' ? { title, body, attachmentIds: selected, reviewerOffice: draftOption?.reviewerOffice } : { attachmentIds: selected };
    const upload = mode === 'respond' && supplement ? new FormData() : undefined;
    if (upload && supplement) {
      upload.append('action', 'respond');
      upload.append('message', body);
      upload.append('file', supplement);
    }
    try {
      const response = await fetch(base + suffix, {
        method: mode === 'create' || isFollowup ? 'POST' : 'PUT',
        headers: { Authorization: `Bearer ${token}`, ...(!upload ? { 'Content-Type': 'application/json' } : {}) },
        body: upload ?? JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'تعذّر حفظ التغييرات');
      setMode(undefined);
      if (mode === 'create') onOpenLetter(result.letter.id);
      else await onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function downloadSupplement(file: { id: string; fileName: string }) {
    setError('');
    try {
      const response = await fetch(base + '/case-followup/' + encodeURIComponent(file.id) + '/download', {
        headers: { Authorization: 'Bearer ' + token },
      });
      if (!response.ok) throw new Error('تعذّر تنزيل مرفق الاستكمال');
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = file.fileName;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const actionClass = 'rounded-lg border border-emerald-700 px-3 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50';
  const inputClass = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900';

  return (
    <section aria-label={view || letter.caseStep ? 'متابعة المعاملة' : 'تحرير المسودة'} className="space-y-4 rounded-xl border border-emerald-200 bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-bold text-slate-900">{view ? caseTemplates[view.template].label : letter.caseStep ? 'مسودة معاملة' : letter.paperIntake ? 'مسودة وارد ورقي' : 'مسودة مراسلة'}</h2>
          <p className="text-sm text-slate-600">المرجع <bdi>{view?.referenceNumber ?? letter.referenceNumber}</bdi></p>
        </div>
        {view && <span className="rounded-full bg-emerald-50 px-3 py-1 text-sm font-semibold text-emerald-900">{caseStatusLabels[view.status]}</span>}
      </div>
      {view?.deadline && <p className="text-sm text-slate-700">الموعد المتوقع لهذه المرحلة {new Date(view.deadline).toLocaleDateString('ar-YE', { timeZone: 'Asia/Aden' })}</p>}
      {view?.acknowledgedAt && <p className="text-sm text-emerald-800">أكد المكتب المرسل استلام الرد النهائي.</p>}
      {!!view?.clarificationHistory?.length && (
        <details className="rounded-lg border border-slate-200 p-3 text-sm">
          <summary className="cursor-pointer font-semibold">طلبات الاستكمال السابقة</summary>
          {view.clarificationHistory.map(entry => <div key={entry.requestedAt} className="mt-2 whitespace-pre-wrap">
            <p>{entry.request}</p><p className="text-emerald-800">{entry.response}</p>
            {entry.attachment && <button type="button" className="underline" onClick={() => downloadSupplement(entry.attachment!)}>{entry.attachment.fileName}</button>}
          </div>)}
        </details>
      )}
      {view?.clarification && (
        <div className="space-y-1 rounded-lg bg-amber-50 p-3 text-sm text-slate-800">
          <p className="font-semibold">طلب استكمال البيانات</p>
          <p className="whitespace-pre-wrap">{view.clarification.request}</p>
          {view.clarification.attachment && <button type="button" className="underline" onClick={() => downloadSupplement(view.clarification!.attachment!)}>{view.clarification.attachment.fileName}</button>}
          {view.clarification.response && <p className="whitespace-pre-wrap text-emerald-800">{view.clarification.response}</p>}
        </div>
      )}
      {view?.status === 'closed' && <ArchiveGovernance view={view} letterId={letter.id} refresh={onRefresh} />}
      {view?.closedAt && (
        <p className="text-sm text-slate-600">أُغلقت في {new Date(view.closedAt).toLocaleString('ar-YE', { timeZone: 'Asia/Aden' })}</p>
      )}
      {view && (
        <ul className="flex flex-wrap gap-2">
          {view.letters.map(item => (
            <li key={item.id}>
              <button
                type="button"
                aria-current={item.id === letter.id ? 'page' : undefined}
                disabled={item.id === letter.id}
                className="rounded-lg bg-slate-100 px-3 py-1.5 text-sm text-slate-700 enabled:hover:bg-emerald-100 disabled:font-semibold"
                onClick={() => onOpenLetter(item.id)}
              >
                {stepLabels[item.step]} {item.reviewerOffice && reviewerNames[item.reviewerOffice]} <bdi className="text-xs">{item.referenceNumber}</bdi>
              </button>
            </li>
          ))}
        </ul>
      )}
      {!mode && error && <p role="alert" className="text-sm text-rose-800">{error}</p>}
      {!mode && (
        <div className="flex flex-wrap gap-2">
          {view?.draftOptions?.map(option => (
            <button key={option.step + (option.reviewerOffice ?? '')} type="button" className={actionClass} onClick={() => start('create', option)}>
              {option.step === 'consultation' ? 'طلب إفادة من ' + reviewerNames[option.reviewerOffice!]
                : option.step === 'opinion' ? 'إعداد الإفادة' : 'إعداد الرد النهائي'}
            </button>
          ))}
          {view?.canRequestClarification && <button type="button" className={actionClass} onClick={() => start('request')}>طلب استكمال بيانات</button>}
          {view?.canRespondToClarification && <button type="button" className={actionClass} onClick={() => start('respond')}>استكمال البيانات</button>}
          {view?.canAcknowledge && <button type="button" className={actionClass} onClick={() => start('acknowledge')}>تأكيد استلام الرد</button>}
          {canEdit && <button type="button" className={actionClass} onClick={() => start('edit')}>تعديل نص المسودة</button>}
          {Boolean(view?.editableSelection?.length) && (
            <button type="button" className={actionClass} onClick={() => start('attachments')}>تعديل المرفقات المشاركة</button>
          )}
        </div>
      )}
      {mode && (mode === 'edit' ? canEdit : Boolean(view)) && (
        <form onSubmit={submit} className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
          {(mode === 'create' || mode === 'edit') && (
            <>
              <label className="block text-sm font-medium text-slate-800">
                عنوان المراسلة
                <input value={title} onChange={event => setTitle(event.target.value)} maxLength={180} required className={inputClass} />
              </label>
              <label className="block text-sm font-medium text-slate-800">
                نص المراسلة
                <textarea value={body} onChange={event => setBody(event.target.value)} maxLength={12000} rows={5} required className={inputClass} />
              </label>
            </>
          )}
          {(mode === 'request' || mode === 'respond') && <label className="block text-sm font-medium">
            {mode === 'request' ? 'البيانات المطلوب استكمالها' : 'بيانات الاستكمال'}
            <textarea value={body} onChange={event => setBody(event.target.value)} maxLength={3000} rows={4} required className={inputClass} />
          </label>}
          {mode === 'respond' && <label className="block text-sm font-medium">
            مرفق الاستكمال (اختياري)
            <input className="block" type="file" accept=".pdf,.png,.jpg,.jpeg" onChange={event => setSupplement(event.target.files?.[0])} />
          </label>}
          {mode === 'acknowledge' && <p className="text-sm">هل تؤكد استلام الرد النهائي باسم مكتبك؟</p>}
          {(mode === 'attachments' || (mode === 'create' && draftOption?.step === 'final_reply')) && (
            <fieldset className="space-y-2">
              <legend className="font-semibold text-sm text-slate-900">مرفقات الإفادات التي ستُشارك مع المكتب المرسل</legend>
              {!!candidates?.length && <p role="status" className="text-sm text-slate-700">
                المرفقات المختارة {selected.length} من {maxSharedAttachments}
                {selected.length >= maxSharedAttachments && ' · ألغِ اختيار ملف لإضافة آخر.'}
              </p>}
              {!candidates?.length && <p className="text-sm text-slate-600">لا توجد مرفقات في الإفادات.</p>}
              {candidates?.map(file => (
                <label key={file.id} className="flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" checked={selected.includes(file.id)}
                    disabled={busy || (selected.length >= maxSharedAttachments && !selected.includes(file.id))}
                    onChange={event => {
                    const checked = event.target.checked;
                    setSelected(current => {
                      if (!checked) return current.filter(id => id !== file.id);
                      if (current.length >= maxSharedAttachments || current.includes(file.id)) return current;
                      return [...current, file.id];
                    });
                  }} />
                  {file.fileName}
                </label>
              ))}
            </fieldset>
          )}
          {error && <p role="alert" className="text-sm text-rose-800">{error}</p>}
          <div className="flex gap-2">
            <button type="submit" className="rounded-lg bg-emerald-800 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50" disabled={busy}>
              {busy ? 'جارٍ الحفظ…' : mode === 'create' ? 'إنشاء المسودة' : 'حفظ التغييرات'}
            </button>
            <button type="button" className={actionClass} disabled={busy} onClick={() => setMode(undefined)}>إلغاء</button>
          </div>
        </form>
      )}
    </section>
  );
}

