import React, { useState } from 'react';
import type { AccessReview, Delegation, Letter, ReviewTarget, WorkException } from './administration-model';
import type { Assignment, Account } from './model';
import { roles } from './model';
import { formatDate, type Client } from './client';
import { Form, Pending, useResource, value } from './ui';
import { useScopeLabels } from './scope-labels';

function date(data: FormData, name: string) {
  const raw = value(data, name);
  return raw ? new Date(raw).toISOString() : undefined;
}

const scopeLabels = { 'assignment-review': 'مراجعة إنجاز التكليفات', 'circular-approval': 'اعتماد التعاميم' };

export function Delegations({ api, user }: { api: Client; user: Account }) {
  const resource = useResource(() => api<{ candidates: Account[]; items: (Delegation & { delegateName: string })[] }>('/delegations'), [api]);
  if (!resource.result) return <Pending error={resource.error} retry={resource.refresh} />;
  const { candidates, items } = resource.result;
  const now = Date.now();
  return <>
    <div className="page-heading"><h1>الإنابة المؤقتة</h1></div>
    {!!candidates.length && <section className="panel padded"><h2>إنابة جديدة</h2>
      <Form label="تسجيل الإنابة" submit={async data => {
        await api('/delegations', 'POST', { delegate: value(data, 'delegate'), scope: value(data, 'scope'),
          starts: date(data, 'starts'), ends: date(data, 'ends') });
        resource.refresh();
      }}>
        <label>المفوض إليه<select name="delegate" required>{candidates.map(account =>
          <option value={account.id} key={account.id}>{account.name} · {roles[account.role]}</option>)}</select></label>
        <label>نوع الاعتماد<select name="scope">{Object.entries(scopeLabels).map(([id, label]) =>
          <option key={id} value={id}>{label}</option>)}</select></label>
        <label>بداية الإنابة بالتوقيت المحلي<input name="starts" type="datetime-local" required /></label>
        <label>نهاية الإنابة بالتوقيت المحلي<input name="ends" type="datetime-local" required /></label>
      </Form></section>}
    {items.length ? items.map(item => <section className="panel padded" key={item.id}>
      <div className="section-heading compact"><h2>{item.delegateName}</h2><span className="pill">{item.revoked ? 'ملغاة'
        : Date.parse(item.ends) <= now ? 'منتهية' : Date.parse(item.starts) > now ? 'مجدولة' : 'سارية'}</span></div>
      <p>{scopeLabels[item.scope]} · {formatDate(item.starts)} – {formatDate(item.ends)}</p>
      <p className="muted">فوضه {item.event.by}{item.revoked && ' · أُلغي في ' + formatDate(item.revoked.at)}</p>
      {item.principal === user.id && user.role === 'supervisor' && !item.revoked && Date.parse(item.ends) > now &&
        <Form label="إلغاء الإنابة" submit={async () => { await api('/delegations/' + item.id + '/revoke', 'POST'); resource.refresh(); }} />}
    </section>) : <p className="panel empty">لا توجد إنابات مسجلة.</p>}
  </>;
}

const directions = { incoming: 'وارد', outgoing: 'صادر' };

export function Letters({ api, user }: { api: Client; user: Account }) {
  const resource = useResource(() => api<{ items: Letter[]; links: NonNullable<Letter['link']>[] }>('/letters'), [api]);
  const [direction, setDirection] = useState<Letter['direction']>('incoming');
  const [filter, setFilter] = useState('all');
  const [creating, setCreating] = useState(false);
  if (!resource.result) return <Pending error={resource.error} retry={resource.refresh} />;
  const { items, links } = resource.result;
  const visible = items.filter(item => filter === 'all' || item.direction === filter);
  return <>
    <div className="page-heading"><h1>سجل الوارد والصادر</h1><button onClick={() => setCreating(!creating)}>{creating ? 'إلغاء' : 'تسجيل مخاطبة'}</button></div>
    {creating && <section className="panel padded"><Form label="حفظ المخاطبة" submit={async data => {
      const link = links.find(item => item.type + ':' + item.id === value(data, 'link'));
      await api('/letters', 'POST', { direction, number: value(data, 'number'), party: value(data, 'party'),
        subject: value(data, 'subject'), date: date(data, 'date'), replyDue: date(data, 'due'), replyTo: value(data, 'reply'), link });
      setCreating(false); resource.refresh();
    }}>
      <label>الاتجاه<select value={direction} onChange={event => setDirection(event.target.value as Letter['direction'])}>
        <option value="incoming">وارد</option><option value="outgoing">صادر</option></select></label>
      <label>رقم الكتاب<input name="number" required maxLength={80} /></label>
      <label>{direction === 'incoming' ? 'الجهة المرسلة' : 'الجهة المستلمة'}<input name="party" required maxLength={140} /></label>
      <label>الموضوع<textarea name="subject" required maxLength={2000} /></label>
      <label>تاريخ الكتاب<input name="date" type="date" required /></label>
      <label>مهلة الرد<input name="due" type="datetime-local" /></label>
      <label>المعاملة المرتبطة<select name="link"><option value="">دون ربط</option>{links.map(item =>
        <option key={item.type + ':' + item.id} value={item.type + ':' + item.id}>{item.ref}</option>)}</select></label>
      <label>رد على مخاطبة<select name="reply" key={direction}><option value="">دون ربط</option>{items.filter(item => item.direction !== direction)
        .map(item => <option value={item.id} key={item.id}>{item.number} · {item.party}</option>)}</select></label>
    </Form></section>}
    <label>عرض المخاطبات<select value={filter} onChange={event => setFilter(event.target.value)}>
      <option value="all">الكل</option><option value="incoming">وارد</option><option value="outgoing">صادر</option></select></label>
    {visible.length ? visible.map(item => {
      const replies = items.filter(reply => reply.replyTo === item.id);
      const parent = items.find(candidate => candidate.id === item.replyTo);
      return <section className="panel padded" key={item.id}>
        <div className="section-heading compact"><h2>{item.number} · {item.party}</h2><span className="pill">{directions[item.direction]}</span></div>
        <p className="prewrap">{item.subject}</p><p className="muted">تاريخ الكتاب {formatDate(item.date)}</p>
        {item.link && <p>المعاملة المرتبطة · {item.link.ref}</p>}
        {parent && <p>رد على · {parent.number}</p>}
        {!!replies.length && <p>الردود · {replies.map(reply => reply.number).join('، ')}</p>}
        {item.replyDue && <p>مهلة الرد · {formatDate(item.replyDue)} {!replies.length && Date.parse(item.replyDue) < Date.now() && '· متأخر'}</p>}
        {item.delivery ? <p className="prewrap">إثبات التسليم · {item.delivery.proof} · {item.delivery.by} · {formatDate(item.delivery.at)}</p>
          : user.role === 'supervisor' && <Form label="توثيق التسليم" submit={async data => {
            await api('/letters/' + item.id + '/delivery', 'POST', { proof: value(data, 'proof') }); resource.refresh();
          }}><label>مرجع أو وصف إثبات التسليم<input name="proof" required maxLength={2000} /></label></Form>}
      </section>;
    }) : <p className="panel empty">لا توجد مخاطبات في العرض الحالي.</p>}
  </>;
}

export function Exceptions({ api, user }: { api: Client; user: Account }) {
  const resource = useResource(async () => {
    const [items, assignments] = await Promise.all([api<WorkException[]>('/exceptions'), api<Assignment[]>('/assignments')]);
    return { items, own: assignments.filter(item => item.assignee === user.id && item.room === user.room && item.state !== 'closed') };
  }, [api, user.id, user.room]);
  if (!resource.result) return <Pending error={resource.error} retry={resource.refresh} />;
  const { items, own } = resource.result;
  return <>
    <div className="page-heading"><h1>الاستثناءات الإدارية</h1></div>
    {!!own.length && <section className="panel padded"><h2>طلب تمديد مهلة تكليف</h2><Form label="إرسال الطلب" submit={async data => {
      await api('/exceptions', 'POST', { assignmentId: value(data, 'assignment'), proposedDue: date(data, 'due'), reason: value(data, 'reason') });
      resource.refresh();
    }}>
      <label>التكليف<select name="assignment" required>{own.map(item => <option key={item.id} value={item.id}>{item.title} · {formatDate(item.due)}</option>)}</select></label>
      <label>المهلة الجديدة<input type="datetime-local" name="due" required /></label>
      <label>سبب التمديد<textarea name="reason" required maxLength={2000} /></label>
    </Form></section>}
    {items.length ? items.map(item => <section className="panel padded" key={item.id}>
      <div className="section-heading compact"><h2>{item.title}</h2><span className="pill">{item.result ? item.result.approved ? 'معتمد' : 'مرفوض' : 'قيد المراجعة'}</span></div>
      <p className="prewrap">{item.reason}</p><p>المهلة الأصلية {formatDate(item.previousDue)} · المقترحة {formatDate(item.proposedDue)}</p>
      <p className="muted">قدّمه {item.event.by} · {formatDate(item.event.at)}</p>
      {item.result ? <p className="prewrap">{item.result.note} · {item.result.by} · {formatDate(item.result.at)}</p>
        : user.role === 'supervisor' && user.room === item.room && user.id !== item.requester &&
          <Form label="تسجيل القرار" submit={async data => {
            await api('/exceptions/' + item.id + '/decision', 'POST', { approved: value(data, 'decision') === 'approve', note: value(data, 'note') });
            resource.refresh();
          }}><label>القرار<select name="decision" required defaultValue=""><option value="" disabled>اختر القرار</option>
            <option value="approve">اعتماد التمديد</option><option value="reject">رفض الطلب</option></select></label>
            <label>سبب القرار<textarea name="note" required maxLength={2000} /></label>
          </Form>}
    </section>) : <p className="panel empty">لا توجد استثناءات مسجلة.</p>}
  </>;
}

function targetLabel(target: ReviewTarget) {
  if (target.kind === 'membership') return target.label + ' · ' + roles[target.account.role];
  if (target.kind === 'delegation') return 'إنابة ' + target.label + ' · حتى ' + formatDate(target.ends);
  return 'مشاركة البلاغ ' + target.label + ' · المرفقات ' + target.sharedFiles;
}

export function AccessReviews({ api, admin }: { api: Client; admin: boolean }) {
  const resource = useResource(async () => admin
    ? { targets: [] as ReviewTarget[], items: await api<AccessReview[]>('/admin/access-reviews') }
    : api<{ targets: ReviewTarget[]; items: AccessReview[] }>('/access-reviews'), [api, admin]);
  const labels = useScopeLabels();
  const [keep, setKeep] = useState(true);
  if (!resource.result) return <Pending error={resource.error} retry={resource.refresh} />;
  const { targets, items } = resource.result;
  return <>
    <div className="page-heading"><h1>{admin ? 'طلبات سحب الصلاحيات' : 'مراجعة الصلاحيات'}</h1></div>
    {targets.length > 0 && <section className="panel padded"><h2>تسجيل مراجعة</h2>
      <Form label="حفظ نتيجة المراجعة" submit={async data => {
        const target = targets.find(item => item.kind + ':' + item.id === value(data, 'target'));
        if (!target) return;
        await api('/access-reviews', 'POST', { targetId: target.id, kind: target.kind, keep, nextReview: date(data, 'nextReview'), note: value(data, 'note') });
        resource.refresh();
      }}>
        <label>الصلاحية<select name="target" required>{targets.map(target => {
          const latest = items.find(item => item.target.id === target.id && item.target.kind === target.kind);
          return <option key={target.kind + ':' + target.id} value={target.kind + ':' + target.id}>{targetLabel(target)}
            {latest ? ' · آخر مراجعة ' + formatDate(latest.event.at) : ' · لم تراجع بعد'}
            {latest?.nextReview && Date.parse(latest.nextReview) <= Date.now() ? ' · حان موعد المراجعة' : ''}</option>;
        })}</select></label>
        <label>النتيجة<select value={keep ? 'keep' : 'remove'} onChange={event => setKeep(event.target.value === 'keep')}>
          <option value="keep">إقرار الاستمرار</option><option value="remove">طلب السحب</option></select></label>
        {keep && <label>موعد المراجعة التالية<input name="nextReview" type="date" required /></label>}
        <label>السبب<textarea name="note" required maxLength={2000} /></label>
      </Form>
    </section>}
    {items.length ? items.map(item => <section className="panel padded" key={item.id}>
      <div className="section-heading compact"><h2>{targetLabel(item.target)}</h2>
        <span className="pill">{item.keep ? 'إقرار الاستمرار' : item.resolution ? 'تم الرد' : 'طلب سحب مفتوح'}</span></div>
      <p className="muted">{labels[item.room] ?? item.room} · {item.event.by} · {formatDate(item.event.at)}</p>
      <p className="prewrap">{item.note}</p>
      {item.nextReview && <p>المراجعة التالية · {formatDate(item.nextReview)}</p>}
      {item.resolution ? <p className="prewrap">{item.resolution.note} · {item.resolution.by} · {formatDate(item.resolution.at)}</p>
        : admin && <Form label="تسجيل نتيجة الطلب" submit={async data => {
          await api('/admin/access-reviews/' + item.id + '/resolve', 'POST', { note: value(data, 'note') }); resource.refresh();
        }}><label>الإجراء المتخذ أو سبب عدم السحب<textarea name="note" required maxLength={2000} /></label></Form>}
    </section>) : <p className="panel empty">لا توجد مراجعات مسجلة.</p>}
  </>;
}
