import { useEffect, useState } from 'react';
import { caseStatusLabels, financialServiceCard, caseTemplates, reviewerNames, type ArchivedCase, type WorkItem } from '../../shared/cases';
import { RetentionSettings } from '../components/RetentionSettings';
import { ApprovalDelegation } from '../components/ApprovalDelegation';
import { useAuth } from '../context/AuthContext';
import type { Office } from '../types';

const actionLabels: Record<WorkItem['action'], string> = {
  submit: 'إحالة المسودة للاعتماد',
  approve: 'مراجعة واعتماد المراسلة',
  send: 'إرسال المراسلة المعتمدة',
  consultation: 'إعداد طلب إفادة',
  opinion: 'إعداد الإفادة',
  final_reply: 'إعداد الرد النهائي',
  clarification: 'استكمال البيانات المطلوبة',
  acknowledge: 'تأكيد استلام الرد النهائي',
};

const confidentialityLabels: Record<string, string> = {
  normal: 'عادي', confidential: 'سري', top_secret: 'سري للغاية',
};

function dateLabel(value: string) {
  return new Date(value).toLocaleDateString('ar-YE', { timeZone: 'Asia/Aden' });
}

interface Props {
  onOpenLetter: (id: string) => void;
  offices: Office[];
}

export function WorkItemsPage({ onOpenLetter }: Props) {
  const { token, user } = useAuth();
  const [items, setItems] = useState<WorkItem[]>();
  const [error, setError] = useState('');
  const [overdueOnly, setOverdueOnly] = useState(false);
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    async function refresh() {
      try {
        const response = await fetch('/api/work-items', { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error);
        setItems(body.items);
        setError('');
      } catch (err) {
        if (!controller.signal.aborted) setError((err as Error).message || 'تعذّر تحميل الأعمال المطلوبة');
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 30_000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [token]);

  const now = Date.now();
  const overdue = (item: WorkItem) => Boolean(item.deadline && new Date(item.deadline).getTime() < now);
  const count = items?.filter(overdue).length ?? 0;
  const visible = overdueOnly ? items?.filter(overdue) : items;
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5">
        <div>
          <h2 className="text-lg font-bold">مطلوب مني</h2>
          {items && <p className="text-sm text-slate-600">{items.length} إجراء · {count} متأخر</p>}
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={overdueOnly} onChange={event => setOverdueOnly(event.target.checked)} />المتأخرة فقط</label>
      </div>
      {error && <p role="alert" className="rounded bg-rose-50 p-3 text-rose-800">{error}</p>}
      {user?.role === 'manager' && <ApprovalDelegation />}
      <details className="rounded-xl border border-slate-200 bg-white p-4">
        <summary className="cursor-pointer font-semibold">بطاقة خدمة طلب الإفادة المالية</summary>
        <p className="my-2 text-sm">مالك الخدمة {financialServiceCard.owner}. يُرفع التأخير إلى مدير المكتب المسؤول عن المرحلة.</p>
        <ul className="space-y-1 text-sm">{financialServiceCard.stages.map(stage => <li key={stage.task}>
          {stage.office} · {stage.task} · {stage.approver} · {stage.days} أيام
        </li>)}</ul>
      </details>
      {!items && !error && <p role="status">جارٍ تحميل الأعمال المطلوبة…</p>}
      {visible?.length === 0 && <p className="rounded-xl border border-slate-200 bg-white p-5">لا توجد أعمال مطلوبة في هذا العرض.</p>}
      <ul className="space-y-2">
        {visible?.map(item => {
          const soon = item.deadline && new Date(item.deadline).getTime() - now < 86_400_000;
          return <li key={item.letterId + item.action + (item.reviewerOffice ?? '')}>
            <button type="button" onClick={() => onOpenLetter(item.letterId)}
              className="flex w-full flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 text-start hover:border-emerald-500">
              <span>
                <span className="block font-semibold">{item.title}</span>
                <span className="text-sm text-slate-600"><bdi>{item.referenceNumber}</bdi> · {actionLabels[item.action]} {item.reviewerOffice && reviewerNames[item.reviewerOffice]}{item.assignee && ' · ' + item.assignee}{item.monitorOnly && ' · للمتابعة'}</span>
                {item.receivedAt && <span className="block text-sm text-slate-600">منذ {Math.max(0, Math.floor((now - Date.parse(item.receivedAt)) / 3_600_000))} ساعة</span>}
                {item.blockedReason && <span className="block text-sm text-amber-800">{item.blockedReason}</span>}
                {item.escalatedAt && <span className="block text-sm text-rose-800">صُعّد للمدير في {dateLabel(item.escalatedAt)}</span>}
              </span>
              {item.deadline && <span className={overdue(item) ? 'font-semibold text-rose-800' : soon ? 'font-semibold text-amber-800' : 'text-slate-600'}>
                {overdue(item) ? 'متأخر · ' : soon ? 'قريب الاستحقاق · ' : ''}{dateLabel(item.deadline)}
              </span>}
            </button>
          </li>;
        })}
      </ul>
    </section>
  );
}

export function CaseArchivePage({ onOpenLetter, offices }: Props) {
  const { token, user } = useAuth();
  const [cases, setCases] = useState<ArchivedCase[]>();
  const [query, setQuery] = useState('');
  const [office, setOffice] = useState('');
  const [template, setTemplate] = useState('');
  const [confidentiality, setConfidentiality] = useState('');
  const [date, setDate] = useState('');
  const [error, setError] = useState('');
  const [reviewOnly, setReviewOnly] = useState(false);
  const [opening, setOpening] = useState(false);
  const [revision, setRevision] = useState(0);
  const [ocrPending, setOcrPending] = useState(false);
  const [ocrFailed, setOcrFailed] = useState(0);
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    let timer: number;
    async function fetchArchive() {
      try {
        const url = '/api/case-archive?' + new URLSearchParams({ search: query });
        const response = await fetch(url, { headers: { Authorization: 'Bearer ' + token }, signal: controller.signal });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error);
        setCases(body.cases);
        setOcrPending(Boolean(body.ocrPending));
        setOcrFailed(body.ocrFailed ?? 0);
        setError('');
        if (body.ocrPending) timer = window.setTimeout(fetchArchive, 5000);
      } catch (err) {
        if (!controller.signal.aborted) setError((err as Error).message);
      }
    }
    timer = window.setTimeout(fetchArchive, 250);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [token, revision, query]);

  async function open(id: string) {
    setOpening(true);
    setError('');
    try {
      const response = await fetch(`/api/letters/${id}/archive-view`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error('تعذّر فتح الملف الأرشيفي');
      onOpenLetter(id);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setOpening(false);
    }
  }

  const visible = cases?.filter(entry => (!reviewOnly || Boolean(entry.retentionReviewAt && Date.parse(entry.retentionReviewAt) <= Date.now())) && (!office || entry.officeId === office) && (!template || entry.template === template)
    && (!confidentiality || entry.confidentiality === confidentiality)
    && (!date || Date.parse(entry.closedAt) >= Date.parse(date + 'T00:00:00+03:00')));
  const durations = visible?.flatMap(entry => entry.openedAt ? [Date.parse(entry.closedAt) - Date.parse(entry.openedAt)] : []) ?? [];
  const avg = durations.length ? durations.reduce((sum, value) => sum + value, 0) / durations.length / 86_400_000 : undefined;
  const measured = visible?.filter(entry => entry.stages?.length) ?? [];
  const onTime = measured.filter(entry => entry.stages!.every(stage => stage.deadline && stage.completedAt <= stage.deadline)).length;
  const returned = measured.filter(entry => entry.clarificationCount).length;
  const field = 'block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm';
  return (
    <section className="space-y-4">
      <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-bold">أرشيف المعاملات الإلكترونية</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <label className="text-sm">المرجع أو الموضوع أو نص الوثيقة<input className={field} type="search" maxLength={200} value={query} onChange={event => setQuery(event.target.value)} /></label>
          <label className="text-sm">المكتب<select className={field} value={office} onChange={event => setOffice(event.target.value)}>
            <option value="">جميع المكاتب المتاحة</option>{offices.map(item => <option key={item.id} value={item.id}>{item.nameAr}</option>)}
          </select></label>
          <label className="text-sm">نوع المعاملة<select className={field} value={template} onChange={event => setTemplate(event.target.value)}>
            <option value="">جميع الأنواع</option><option value="paper_intake">وارد ورقي</option>{Object.entries(caseTemplates).map(([id, definition]) => <option key={id} value={id}>{definition.label}</option>)}
          </select></label>
          <label className="text-sm">السرية<select className={field} value={confidentiality} onChange={event => setConfidentiality(event.target.value)}>
            <option value="">جميع الدرجات</option>{Object.entries(confidentialityLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select></label>
          <label className="text-sm">أُغلقت ابتداءً من<input className={field} type="date" value={date} onChange={event => setDate(event.target.value)} /></label>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={reviewOnly} onChange={event => setReviewOnly(event.target.checked)} />ملفات تستحق مراجعة الاحتفاظ</label>
        {measured.length > 0 && <p className="text-sm text-slate-700">
          ضمن المهل {Math.round(100 * onTime / measured.length)}٪ · استكمال البيانات {Math.round(100 * returned / measured.length)}٪ · {measured.length} معاملات مقاسة
        </p>}
        {visible && <p className="text-sm text-slate-600">{visible.length} ملف مؤرشف{avg !== undefined && ` · متوسط الإنجاز ${avg.toLocaleString('ar-YE', { maximumFractionDigits: 1 })} يوم`}</p>}
      </div>
      {user?.officeId === 'governor_office' && user.role === 'manager' && <RetentionSettings onSaved={() => setRevision(value => value + 1)} />}
      {error && <p role="alert" className="rounded bg-rose-50 p-3 text-rose-800">{error}</p>}
      {!cases && !error && <p role="status">جارٍ تحميل الأرشيف…</p>}
      {ocrPending && <p role="status" className="text-sm text-slate-600">جارٍ فهرسة النص من بعض المرفقات. تتحدث النتائج تلقائيًا.</p>}
      {/\p{Nd}/u.test(query) && <p className="rounded border border-amber-300 bg-amber-50 p-2 text-sm text-amber-950">قد تخطئ القراءة الآلية في أرقام المرفقات المصوّرة، خصوصًا الأرقام المكتوبة مثل ١٢٣٤. جرّب البحث بالموضوع وتحقّق من الرقم في الأصل.</p>}
      {ocrFailed > 0 && <p className="text-sm text-amber-800">تعذّرت قراءة النص آليًا من {ocrFailed} مرفق.</p>}
      {visible?.length === 0 && <p className="rounded-xl border border-slate-200 bg-white p-5">لا توجد معاملات مغلقة تطابق البحث.</p>}
      <ul className="space-y-2">
        {visible?.map(entry => <li key={entry.id}>
          <button type="button" disabled={opening} onClick={() => open(entry.ocrMatch?.documentId ?? entry.id)}
            className="flex w-full flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 text-start hover:border-emerald-500">
            <span><span className="block font-semibold">{entry.title}</span>
              <span className="text-sm text-slate-600"><bdi>{entry.referenceNumber}</bdi> · {entry.template === 'paper_intake' ? 'وارد ورقي' : caseTemplates[entry.template].label} · {entry.documents.length} وثيقة متاحة</span>
              {entry.stages?.map(stage => <span className="block text-xs text-slate-600" key={stage.startedAt + stage.status}>
                {caseStatusLabels[stage.status]} · {((Date.parse(stage.completedAt) - Date.parse(stage.startedAt)) / 3_600_000).toFixed(1)} ساعة
              </span>)}
              {entry.ocrMatch && <span className="mt-1 block text-sm text-emerald-800">
                {entry.ocrMatch.fileName} · {entry.ocrMatch.snippet}
              </span>}
            </span>
            <span className="text-sm text-emerald-800">
              {entry.template === 'paper_intake' ? 'أُرشف في ' : 'أُغلقت في '}{dateLabel(entry.closedAt)}
              {entry.retentionReviewAt && <span className="block text-slate-600">مراجعة الاحتفاظ {dateLabel(entry.retentionReviewAt)}</span>}
            </span>
          </button>
        </li>)}
      </ul>
    </section>
  );
}

