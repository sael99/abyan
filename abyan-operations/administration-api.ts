import { randomUUID } from 'node:crypto';
import type { Express } from 'express';
import type { Account } from './model.ts';
import type { DecisionScope, ReviewTarget } from './administration-model.ts';
import type { OperationsState, OperationsStore } from './store.ts';
import { fail, required, stamp } from './services.ts';

function supervisor(user: Account) {
  if (user.role !== 'supervisor') fail(403, 'الإجراء من صلاحية مشرف الجهة');
}

function date(value: unknown, label: string) {
  const parsed = Date.parse(required(value, label, 40));
  if (!Number.isFinite(parsed)) fail(400, 'تحقق من التاريخ');
  return new Date(parsed).toISOString();
}

function targets(state: OperationsState, user: Account): ReviewTarget[] {
  const accounts: ReviewTarget[] = [...state.accounts.values()]
    .filter(account => account.room === user.room && account.role !== 'admin')
    .map(account => ({ kind: 'membership', id: account.id, label: account.name, account }));
  const delegates: ReviewTarget[] = [...state.delegations.values()]
    .filter(item => item.room === user.room && !item.revoked && Date.parse(item.ends) > Date.now())
    .map(item => ({ kind: 'delegation', id: item.id, label: state.accounts.get(item.delegate)?.name ?? item.delegate, ends: item.ends }));
  const referrals: ReviewTarget[] = [...state.incidents.values()]
    .filter(item => item.owner === user.room && item.referral)
    .map(item => ({ kind: 'referral', id: item.id, label: item.ref, sharedFiles: item.referral!.attachmentIds.length }));
  return [...accounts, ...delegates, ...referrals];
}

export function registerAccessReviewAdmin(app: Express, store: OperationsStore) {
  app.get('/api/admin/access-reviews', (_req, res) => {
    res.json(store.read(state => [...state.accessReviews.values()].filter(item => !item.keep).reverse()));
  });
  app.post('/api/admin/access-reviews/:id/resolve', (req, res) => {
    store.update(state => {
      const item = state.accessReviews.get(req.params.id);
      if (!item || item.keep) fail(404, 'طلب المراجعة غير متاح');
      if (item.resolution) fail(409, 'تم الرد على الطلب');
      item.resolution = { ...stamp(res.locals.user, 'الرد على طلب السحب'), note: required(req.body.note, 'نتيجة الطلب') };
    });
    res.sendStatus(204);
  });
}

export function registerAdministration(app: Express, store: OperationsStore) {
  app.get('/api/delegations', (_req, res) => {
    const user: Account = res.locals.user;
    res.json(store.read(state => ({
      candidates: user.role === 'supervisor' ? [...state.accounts.values()].filter(account => account.room === user.room && account.id !== user.id && account.role !== 'admin') : [],
      items: [...state.delegations.values()].filter(item => item.room === user.room && (user.role === 'supervisor' || item.delegate === user.id))
        .reverse().map(item => ({ ...item, delegateName: state.accounts.get(item.delegate)?.name ?? item.delegate })),
    })));
  });
  app.post('/api/delegations', (req, res) => {
    const user: Account = res.locals.user;
    supervisor(user);
    const { scope } = req.body;
    if (scope !== 'assignment-review' && scope !== 'circular-approval') fail(400, 'اختر نوع الاعتماد');
    const starts = date(req.body.starts, 'بداية الإنابة');
    const ends = date(req.body.ends, 'نهاية الإنابة');
    if (ends <= starts || Date.parse(ends) <= Date.now()) fail(400, 'حدد فترة إنابة صالحة');
    const delegate = required(req.body.delegate, 'المفوض إليه', 60);
    const created = store.update(state => {
      const account = state.accounts.get(delegate);
      if (!account || account.role === 'admin' || account.room !== user.room || account.id === user.id) fail(400, 'اختر حساباً آخر من الجهة نفسها');
      if ([...state.delegations.values()].some(item => !item.revoked && item.room === user.room && item.delegate === delegate
        && item.scope === scope && item.starts < ends && starts < item.ends)) fail(409, 'توجد إنابة متداخلة لهذا الحساب');
      const id = randomUUID();
      const item = { id, room: user.room, principal: user.id, delegate, scope: scope as DecisionScope, starts, ends,
        event: stamp(user, 'إنشاء الإنابة') };
      state.delegations.set(id, item);
      return item;
    });
    res.status(201).json(created);
  });
  app.post('/api/delegations/:id/revoke', (req, res) => {
    const user: Account = res.locals.user;
    supervisor(user);
    store.update(state => {
      const item = state.delegations.get(req.params.id);
      if (!item || item.room !== user.room || item.principal !== user.id) fail(404, 'الإنابة غير متاحة');
      item.revoked ??= stamp(user, 'إلغاء الإنابة');
    });
    res.sendStatus(204);
  });

  app.get('/api/letters', (_req, res) => {
    const user: Account = res.locals.user;
    res.json(store.read(state => ({
      items: [...state.letters.values()].filter(item => item.room === user.room).reverse().map(item =>
        item.link?.type === 'incident' && !['officer', 'supervisor', 'coordinator'].includes(user.role)
          ? { ...item, link: undefined } : item),
      links: [
        ...([...state.incidents.values()].filter(item => item.owner === user.room && ['officer', 'supervisor', 'coordinator'].includes(user.role))
          .map(({ id, ref }) => ({ id, ref, type: 'incident' }))),
        ...([...state.permits.values()].filter(item => item.owner === user.room).map(({ id, ref }) => ({ id, ref, type: 'permit' }))),
      ],
    })));
  });
  app.post('/api/letters', (req, res) => {
    const user: Account = res.locals.user;
    const { direction } = req.body;
    if (direction !== 'incoming' && direction !== 'outgoing') fail(400, 'اختر اتجاه المخاطبة');
    const number = required(req.body.number, 'رقم الكتاب', 80);
    const party = required(req.body.party, 'الطرف الآخر', 140);
    const subject = required(req.body.subject, 'الموضوع', 2000);
    const sent = date(req.body.date, 'تاريخ الكتاب');
    const replyDue = req.body.replyDue ? date(req.body.replyDue, 'مهلة الرد') : undefined;
    if (replyDue && replyDue < sent) fail(400, 'مهلة الرد تسبق تاريخ الكتاب');
    const created = store.update(state => {
      if ([...state.letters.values()].some(item => item.room === user.room && item.direction === direction
        && item.number === number && item.party === party)) fail(409, 'هذه المخاطبة مسجلة مسبقاً');
      const replyTo = req.body.replyTo ? state.letters.get(req.body.replyTo) : undefined;
      if (req.body.replyTo && (!replyTo || replyTo.room !== user.room || replyTo.direction === direction)) fail(404, 'المخاطبة الأصلية غير متاحة للرد');
      let link;
      if (req.body.link) {
        const { type, id } = req.body.link;
        if (typeof id !== 'string') fail(400, 'اختر المعاملة المرتبطة');
        const record = type === 'incident' && ['officer', 'supervisor', 'coordinator'].includes(user.role) ? state.incidents.get(id)
          : type === 'permit' ? state.permits.get(id) : undefined;
        if (!record || record.owner !== user.room) fail(404, 'المعاملة المرتبطة غير متاحة');
        link = { type: type as 'incident' | 'permit', id: record.id, ref: record.ref };
      }
      const id = randomUUID();
      const item = { id, number, room: user.room, direction: direction as 'incoming' | 'outgoing', party, subject, date: sent,
        replyDue, replyTo: replyTo?.id, link, event: stamp(user, 'تسجيل المخاطبة') };
      state.letters.set(id, item);
      return item;
    });
    res.status(201).json(created);
  });
  app.post('/api/letters/:id/delivery', (req, res) => {
    const user: Account = res.locals.user;
    supervisor(user);
    store.update(state => {
      const item = state.letters.get(req.params.id);
      if (!item || item.room !== user.room) fail(404, 'المخاطبة غير متاحة');
      if (item.delivery) fail(409, 'سُجل إثبات التسليم مسبقاً');
      item.delivery = { ...stamp(user, 'توثيق التسليم'), proof: required(req.body.proof, 'إثبات التسليم') };
    });
    res.sendStatus(204);
  });

  app.get('/api/exceptions', (_req, res) => {
    const user: Account = res.locals.user;
    res.json(store.read(state => [...state.exceptions.values()].filter(item => {
      const assignment = state.assignments.get(item.assignmentId);
      return (item.room === user.room && user.role === 'supervisor')
        || (item.recipient === user.room && assignment?.assignee === user.id);
    }).reverse()));
  });
  app.post('/api/exceptions', (req, res) => {
    const user: Account = res.locals.user;
    const proposedDue = date(req.body.proposedDue, 'المهلة الجديدة');
    const reason = required(req.body.reason, 'سبب التمديد');
    const created = store.update(state => {
      const assignment = state.assignments.get(req.body.assignmentId);
      if (!assignment || assignment.room !== user.room || assignment.assignee !== user.id) fail(404, 'التكليف غير متاح');
      if (assignment.state === 'closed') fail(409, 'تم إغلاق التكليف');
      if (proposedDue <= assignment.due || Date.parse(proposedDue) <= Date.now()) fail(400, 'اختر موعداً بعد المهلة الحالية وفي المستقبل');
      if ([...state.exceptions.values()].some(item => item.assignmentId === assignment.id && !item.result)) fail(409, 'يوجد طلب قيد المراجعة');
      const id = randomUUID();
      const item = { id, assignmentId: assignment.id, title: assignment.title, room: assignment.issuer, recipient: user.room,
        requester: user.id, previousDue: assignment.due, proposedDue, reason, event: stamp(user, 'طلب تمديد المهلة') };
      state.exceptions.set(id, item);
      return item;
    });
    res.status(201).json(created);
  });
  app.post('/api/exceptions/:id/decision', (req, res) => {
    const user: Account = res.locals.user;
    supervisor(user);
    const { approved } = req.body;
    if (typeof approved !== 'boolean') fail(400, 'اختر قرار المراجعة');
    const note = required(req.body.note, 'سبب القرار');
    store.update(state => {
      const item = state.exceptions.get(req.params.id);
      if (!item || item.room !== user.room || item.requester === user.id) fail(404, 'الطلب غير متاح');
      if (item.result) fail(409, 'صدر قرار سابق لهذا الطلب');
      const assignment = state.assignments.get(item.assignmentId);
      if (approved && (!assignment || assignment.state === 'closed' || assignment.due !== item.previousDue
        || Date.parse(item.proposedDue) <= Date.now() || assignment.assignee !== item.requester
        || state.accounts.get(item.requester)?.room !== item.recipient)) fail(409, 'تغير التكليف أو انقضت المهلة المقترحة');
      item.result = { ...stamp(user, approved ? 'اعتماد التمديد' : 'رفض التمديد'), approved, note };
      if (approved && assignment) {
        assignment.due = item.proposedDue;
        assignment.history.push({ ...item.result, actorId: user.id });
      }
    });
    res.sendStatus(204);
  });

  app.get('/api/access-reviews', (_req, res) => {
    const user: Account = res.locals.user;
    supervisor(user);
    res.json(store.read(state => ({ targets: targets(state, user),
      items: [...state.accessReviews.values()].filter(item => item.room === user.room).reverse() })));
  });
  app.post('/api/access-reviews', (req, res) => {
    const user: Account = res.locals.user;
    supervisor(user);
    const { keep, kind, targetId } = req.body;
    if (typeof keep !== 'boolean') fail(400, 'اختر نتيجة المراجعة');
    const note = required(req.body.note, 'سبب المراجعة');
    const nextReview = keep ? date(req.body.nextReview, 'تاريخ المراجعة التالية') : undefined;
    if (nextReview && Date.parse(nextReview) <= Date.now()) fail(400, 'اختر تاريخ مراجعة مقبلاً');
    const created = store.update(state => {
      const target = targets(state, user).find(item => item.kind === kind && item.id === targetId);
      if (!target) fail(404, 'الصلاحية غير متاحة للمراجعة');
      if (!keep && [...state.accessReviews.values()].some(item => item.target.id === target.id
        && item.room === user.room && item.target.kind === target.kind && !item.keep && !item.resolution)) fail(409, 'يوجد طلب سحب مفتوح');
      const id = randomUUID();
      const item = { id, room: user.room, target, keep, note, nextReview, event: stamp(user, keep ? 'إقرار الاستمرار' : 'طلب سحب الصلاحية') };
      state.accessReviews.set(id, item);
      return item;
    });
    res.status(201).json(created);
  });
}
