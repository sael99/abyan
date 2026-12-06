import { activeDelegation } from './administration-auth.ts';
import { randomUUID } from 'node:crypto';
import { districts, rooms, type Account, type Action, type Incident, type Room } from './model.ts';
import type { OperationsStore } from './store.ts';

export class Problem extends Error {
  readonly status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}
export function fail(status: number, message: string): never { throw new Problem(status, message); }
export function required(value: unknown, label: string, max = 2000) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) fail(400, `تحقق من حقل ${label}`);
  return value.trim();
}
export const stamp = (user: Account, text: string) => ({ by: user.name, text, at: new Date().toISOString() });
const incidentStaff = (user: Account) => ['officer', 'supervisor', 'coordinator'].includes(user.role);
const owns = (record: Incident, user: Account) => incidentStaff(user) && record.owner === user.room;
const seesReferral = (record: Incident, user: Account) => user.role === 'coordinator' && Boolean(record.referral);
const visible = (record: Incident, user: Account) => owns(record, user) || seesReferral(record, user);
function allowed(record: Incident, user: Account): Action[] {
  if (owns(record, user)) {
    if (record.status === 'closed') return user.role === 'supervisor' ? ['reopen'] : [];
    const result: Action[] = [];
    if (user.role === 'supervisor') {
      result.push('assign');
      if (!record.referral) result.push('refer');
      if (record.status !== 'supplements') result.push('close');
    }
    if (record.assignedTo === user.id || user.role === 'supervisor') {
      result.push('edit');
      if (record.status === 'supplements') result.push('respond');
    }
    return result;
  }
  if (seesReferral(record, user) && ['referred', 'processing'].includes(record.status)) return ['request'];
  return [];
}
function view(record: Incident, user: Account) {
  const shared = !owns(record, user);
  const { attachments, referral, history, internalHistory, ...fields } = record;
  const files = attachments.filter(file => !shared || referral?.attachmentIds.includes(file.id));
  return {
    ...fields, ...(shared ? { title: 'بلاغ محال', detail: referral!.summary, district: '', assignedTo: undefined } : {}),
    attachments: files.map(({ id, name }) => ({ id, name })), shared, allowed: allowed(record, user),
    history: shared ? history : [...history, ...internalHistory].sort((a,b) => a.at.localeCompare(b.at)),
  };
}
function lookup(record: Incident | undefined, user: Account) {
  if (!record || !visible(record, user)) fail(404, 'البلاغ غير متاح');
  return record;
}
function selectedAttachments(record: Incident, ids: unknown): string[] {
  if (!Array.isArray(ids) || ids.some(id => !record.attachments.some(file => file.id === id))) {
    fail(400, 'اختيار المرفقات غير صالح');
  }
  return [...new Set(ids)];
}
export function incidentService(store: OperationsStore) {
  const list = (user: Account) => store.read(state => [...state.incidents.values()]
    .filter(record => visible(record, user)).map(record => view(record, user))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.ref.localeCompare(a.ref)));
  const tasks = (user: Account) => list(user).filter(record => record.status !== 'closed' &&
    (record.shared ? record.status !== 'supplements' : user.role === 'supervisor' || record.assignedTo === user.id));
  return {
    list, tasks,
    detail: (user: Account, id: string) => store.read(state => view(lookup(state.incidents.get(id), user), user)),
    attachment: (user: Account, id: string, fileId: string) => store.read(state => {
      const record = lookup(state.incidents.get(id), user);
      const file = record.attachments.find(item => item.id === fileId);
      if (!file || (!owns(record, user) && !record.referral?.attachmentIds.includes(fileId))) fail(404, 'المرفق غير متاح');
      return file;
    }),
    create: (user: Account, key: string | undefined, body: Record<string, unknown>) => store.update(state => {
      if (!['officer', 'supervisor'].includes(user.role)) fail(403, 'لا توجد صلاحية لتسجيل البلاغ');
      const request = user.id + '/' + required(key, 'مفتاح الطلب', 120);
      const prior = state.requests.get(request);
      if (prior) return view(lookup(state.incidents.get(prior), user), user);
      const title = required(body.title, 'العنوان', 140);
      const detail = required(body.detail, 'الوصف');
      const district = required(body.district, 'المديرية');
      if (!districts.includes(district)) fail(400, 'المديرية غير متاحة');
      const event = stamp(user, 'تسجيل البلاغ');
      const record: Incident = {
        id: randomUUID(), ref: `BLG-${String(state.nextIncident++).padStart(5, '0')}`,
        owner: user.room, title, detail, district, status: 'registered', version: 1, assignedTo: user.id,
        createdAt: event.at, updatedAt: event.at, due: new Date(Date.now() + 86_400_000).toISOString(),
        attachments: [
          { id: randomUUID(), name: 'ملخص تجريبي.txt', text: 'مرفق اصطناعي للمعاينة.' },
          { id: randomUUID(), name: 'ملاحظة داخلية.txt', text: 'مرفق اصطناعي خاص بالغرفة المالكة.' },
        ], history: [event], internalHistory: [],
      };
      state.incidents.set(record.id, record);
      state.requests.set(request, record.id);
      return view(record, user);
    }),
    change: (user: Account, id: string, body: Record<string, unknown>) => store.update(state => {
      const record = lookup(state.incidents.get(id), user);
      if (body.version !== record.version) fail(409, 'تغير البلاغ. افتح أحدث نسخة ثم أعد المحاولة.');
      const action = body.action as Action;
      if (!allowed(record, user).includes(action)) fail(403, 'الإجراء غير متاح لهذا الحساب أو الحالة');
      let label: string;
      switch (action) {
        case 'assign': {
          const assignee = state.accounts.get(String(body.assignee));
          if (!assignee || assignee.room !== record.owner || assignee.role !== 'officer') fail(400, 'اختر موظفًا في الغرفة المالكة');
          record.assignedTo = assignee.id;
          if (record.status === 'registered') record.status = 'assigned';
          label = 'أُسند البلاغ إلى ' + assignee.name;
          break;
        }
        case 'refer': {
          const summary = required(body.note, 'ملخص الإحالة');
          record.referral = { summary, attachmentIds: selectedAttachments(record, body.attachmentIds) };
          record.status = 'referred';
          label = 'إحالة إلى الغرفة المشتركة';
          break;
        }
        case 'request':
          label = 'طلب استكمال — ' + required(body.note, 'طلب الاستكمال');
          record.status = 'supplements';
          break;
        case 'respond': {
          label = 'رد على الاستكمال — ' + required(body.note, 'رد الاستكمال');
          const referral = record.referral;
          if (!referral) fail(409, 'الإحالة غير متاحة');
          const ids = selectedAttachments(record, body.attachmentIds === undefined ? [] : body.attachmentIds);
          referral.attachmentIds = [...new Set([...referral.attachmentIds, ...ids])];
          record.status = 'processing';
          break;
        }
        case 'close':
          label = 'إغلاق — ' + required(body.note, 'سبب الإغلاق');
          record.status = 'closed';
          break;
        case 'reopen':
          label = 'إعادة فتح — ' + required(body.note, 'سبب إعادة الفتح');
          record.status = 'processing';
          break;
        case 'edit':
          record.detail = required(body.note, 'وصف البلاغ');
          label = 'تعديل الوصف الداخلي';
          break;
      }
      const event = { ...stamp(user, label), ...(action === 'assign' ? { pushAssignee: record.assignedTo } : {}) };
      if (['edit', 'assign'].includes(action)) record.internalHistory.push(event);
      else record.history.push(event);
      record.updatedAt = event.at;
      record.version++;
      return view(record, user);
    }),
    report: (user: Account) => {
      const end = new Date();
      const start = new Date(+end - 7 * 86_400_000);
      const records = list(user).filter(record => Date.parse(record.createdAt) >= +start && Date.parse(record.createdAt) <= +end);
      return { start: start.toISOString(), end: end.toISOString(), total: records.length,
        closed: records.filter(record => record.status === 'closed').length,
        open: records.filter(record => record.status !== 'closed').length,
        byDistrict: Object.entries(records.reduce<Record<string, number>>((counts, record) => {
          const district = record.district || 'محال دون مديرية';
          counts[district] = (counts[district] ?? 0) + 1;
          return counts;
        }, {})),
      };
    },
  };
}

export function documentService(store: OperationsStore) {
  return {
    circulars: (user: Account) => store.read(state => [...state.circulars.values()].flatMap(record => {
      const owner = record.owner === user.room && user.role === 'supervisor';
      const delegate = record.owner === user.room && !owner && activeDelegation(state, user, 'circular-approval');
      const versions = owner ? record.versions : record.versions.filter(version =>
        (version.state === 'published' && version.rooms.includes(user.room)) || (delegate && version.state === 'review'));
      return versions.slice().reverse().map(version => {
        const { acknowledged, assignments, approval, ...fields } = version;
        const delegatedApproval = Boolean(delegate && version.state === 'review');
        return { ...fields, id: record.id, owner, latest: version === record.versions.at(-1), acknowledged: Boolean(acknowledged[user.id]),
          ...(owner && version.state === 'approved' ? { approvedAssignments: assignments?.map(plan => ({ ...plan, name: state.accounts.get(plan.assignee)?.name ?? plan.assignee })) } : {}),
          ...(owner || delegatedApproval ? { delegatedApproval, approval } : {}),
          ...((owner || delegatedApproval) && version.state === 'review' ? { candidates: [...state.accounts.values()].filter(account => version.rooms.includes(account.room) && account.role !== 'admin' && account.id !== user.id) } : {}),
          ...(owner ? { recipients: [...state.accounts.values()].filter(account => account.role !== 'admin' && version.rooms.includes(account.room)).map(account => ({
            name: account.name, acknowledged: Boolean(acknowledged[account.id]),
          })) } : {}) };
      });
    })),
    circularChange: (user: Account, body: Record<string, unknown>) => store.update(state => {
      const record = typeof body.id === 'string' ? state.circulars.get(body.id) : undefined;
      if (body.id && !record) fail(404, 'التعميم غير متاح');
      if (body.action === 'ack') {
        const version = record?.versions.find(item => item.version === body.version);
        if (!version || version.state !== 'published' || !version.rooms.includes(user.room)) fail(404, 'الإصدار غير متاح');
        version.acknowledged[user.id] ??= new Date().toISOString();
        return;
      }
      const delegation = user.role !== 'supervisor' && body.action === 'approve' && record?.owner === user.room
        ? activeDelegation(state, user, 'circular-approval') : undefined;
      if ((!delegation && user.role !== 'supervisor') || (record && record.owner !== user.room)) fail(403, 'الإجراء غير متاح');
      const latest = record?.versions.at(-1);
      if (body.action === 'draft') {
        if (latest && (latest.state !== 'published' || latest.version !== body.version)) fail(409, 'يوجد إصدار أحدث');
        if (!Array.isArray(body.rooms) || !body.rooms.length || body.rooms.some(room => typeof room !== 'string' || (!Object.hasOwn(rooms, room) && !state.units.has(room)))) fail(400, 'اختر الغرف المستلمة');
        const next = record ?? { id: randomUUID(), owner: user.room, versions: [] };
        next.versions.push({ title: required(body.title, 'العنوان', 140), body: required(body.body, 'النص'), rooms: [...new Set<Room>(body.rooms)],
          state: 'draft', version: (latest?.version ?? 0) + 1, acknowledged: {} });
        state.circulars.set(next.id, next);
        return;
      }
      if (!latest || latest.version !== body.version) fail(409, 'افتح أحدث إصدار');
      function plans(input: unknown) {
        if (input === undefined) return [];
        if (!Array.isArray(input) || input.length > latest!.rooms.length) fail(400, 'بيانات التكليفات غير صالحة');
        const selected = new Set<string>();
        return input.map(item => {
          const account = state.accounts.get(required(item?.assignee, 'المسؤول', 60));
          if (!account || account.role === 'admin' || (body.action === 'approve' && account.id === user.id) || account.room !== item.room
              || !latest!.rooms.includes(account.room) || selected.has(account.room)) fail(400, 'اختر مسؤولاً واحداً من كل جهة معنية');
          const due = Date.parse(required(item.due, 'المهلة', 40));
          if (!Number.isFinite(due) || due <= Date.now()) fail(400, 'اختر موعداً مستقبلياً');
          selected.add(account.room);
          return { room: account.room, assignee: account.id, due: new Date(due).toISOString(), instruction: required(item.instruction, 'الإجراء المطلوب') };
        });
      }
      if (body.action === 'review' && latest.state === 'draft') latest.state = 'review';
      else if (body.action === 'approve' && latest.state === 'review') {
        latest.assignments = plans(body.assignments);
        latest.approval = { ...stamp(user, 'اعتماد التعميم'), actorId: user.id, ...(delegation ? { delegationId: delegation.id } : {}) };
        latest.state = 'approved';
      } else if (body.action === 'publish' && latest.state === 'approved') {
        for (const plan of plans(latest.assignments)) {
          const id = randomUUID();
          const assignee = state.accounts.get(plan.assignee)!;
          state.assignments.set(id, { ...plan, id, issuer: user.room, title: latest.title, assigneeName: assignee.name,
            circularId: record!.id, circularVersion: latest.version, state: 'open',
            history: [{ ...stamp(user, 'إصدار التكليف'), actorId: user.id }] });
        }
        latest.state = 'published';
      } else if (body.action === 'revise' && latest.state === 'approved') {
        latest.state = 'review';
        delete latest.approval;
      }
      else fail(409, 'انتقال حالة التعميم غير متاح');
    }),
    permits: (user: Account) => store.read(state => [...state.permits.values()].filter(record => record.owner === user.room)),
    permitChange: (user: Account, body: Record<string, unknown>) => store.update(state => {
      if (body.action === 'submit') {
        if (user.role !== 'officer') fail(403, 'تقديم الطلب لموظف العمليات');
        const subject = required(body.subject, 'الغرض', 140);
        const expires = required(body.expires, 'انتهاء الصلاحية', 40);
        if (!Number.isFinite(Date.parse(expires)) || Date.parse(expires) <= Date.now()) fail(400, 'اختر تاريخ انتهاء في المستقبل');
        const id = randomUUID();
        state.permits.set(id, { id, subject, owner: user.room, expires: new Date(expires).toISOString(),
          ref: `PRM-${String(state.nextPermit++).padStart(5, '0')}`, token: randomUUID(),
          state: 'submitted', history: [stamp(user, 'تقديم الطلب')] });
        return;
      }
      const record = typeof body.id === 'string' ? state.permits.get(body.id) : undefined;
      if (!record || record.owner !== user.room) fail(404, 'طلب التصريح غير متاح');
      if (body.action === 'review' && user.role === 'reviewer' && record.state === 'submitted') {
        record.state = 'reviewed'; record.reviewer = user.id;
        record.history.push(stamp(user, 'اكتمل التدقيق'));
      } else if (body.action === 'request' && user.role === 'reviewer' && record.state === 'submitted') {
        record.reason = required(body.note, 'سبب الاستكمال');
        record.state = 'supplements';
        record.history.push(stamp(user, 'طلب استكمال — ' + record.reason));
      } else if (body.action === 'respond' && user.role === 'officer' && record.state === 'supplements') {
        record.history.push(stamp(user, 'رد على الاستكمال — ' + required(body.note, 'الاستكمال')));
        record.state = 'submitted';
      } else if (user.role === 'approver' && record.reviewer && record.reviewer !== user.id) {
        if (body.action === 'issue' && record.state === 'reviewed') {
          if (Date.parse(record.expires) <= Date.now()) fail(409, 'انتهت مدة الصلاحية المطلوبة');
          record.state = 'issued';
          record.history.push(stamp(user, 'إصدار التصريح'));
        } else if ((body.action === 'reject' && record.state === 'reviewed') || (body.action === 'revoke' && record.state === 'issued')) {
          record.reason = required(body.note, 'سبب القرار');
          record.state = body.action === 'reject' ? 'rejected' : 'revoked';
          record.history.push(stamp(user, (record.state === 'revoked' ? 'إلغاء' : 'رفض') + ' — ' + record.reason));
        } else fail(409, 'انتقال حالة التصريح غير متاح');
      } else fail(403, 'الإجراء غير متاح لهذا الحساب أو الحالة');
    }),
    verify: (token: string) => store.read(state => {
      const permit = [...state.permits.values()].find(record => record.token === token);
      if (!permit || !['issued', 'revoked'].includes(permit.state)) fail(404, 'التصريح غير متاح');
      return { status: permit.state === 'revoked' ? 'ملغى' : Date.parse(permit.expires) <= Date.now() ? 'منتهي' : 'ساري', expires: permit.expires };
    }),
  };
}




