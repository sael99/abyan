import { registerAccessReviewAdmin, registerAdministration } from './administration-api.ts';
import { activeDelegation } from './administration-auth.ts';
import { handoverKeys, type Delegation } from './administration-model.ts';
import type { Assignment } from './model.ts';
import express from 'express';
import { demoAccounts } from './demo-accounts.ts';
import { registerMapMarks } from './map-marks.ts';
import { randomUUID, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { districts, roles, rooms, type Account, type Role, type Room, type Unit } from './model.ts';
import { memoryStore, type OperationsStore } from './store.ts';
import { documentService, fail, incidentService, Problem, required } from './services.ts';

export const hashPassword = (password: string, salt = randomBytes(24).toString('hex')) => ({
  salt, hash: scryptSync(password, Buffer.from(salt, 'hex'), 32).toString('hex'),
});
const demoHashes = new Map(demoAccounts.map(({ id, password }) => [id, hashPassword(password)]));
const unknownAccountHash = { salt: randomBytes(24).toString('hex'), hash: randomBytes(32).toString('hex') };

function assignmentAccess(user: Account, item: Assignment, delegation?: Delegation) {
  return ((user.role === 'supervisor' || delegation) && user.room === item.issuer)
    || (user.id === item.assignee && user.room === item.room);
}

function assignmentActions(user: Account, item: Assignment, delegation?: Delegation) {
  if (user.id === item.assignee) return ['open', 'returned'].includes(item.state) ? ['submit'] : [];
  return (user.role === 'supervisor' || delegation) && user.room === item.issuer && item.state === 'submitted' ? ['approve', 'return'] : [];
}

export function createApp(store: OperationsStore = memoryStore(), { demoLogin = false, onlinePreview = false } = {}) {
  const app = express();
  const incidents = incidentService(store);
  const documents = documentService(store);
  const sessions = new Map<string, { userId: string; expiry: number }>();
  const prefix = '/api';
  app.disable('x-powered-by');
  if (onlinePreview) app.set('trust proxy', 'loopback');
  const loginCounts = new Map<string, number>();
  let resetLogins = 0;
  app.use((req, res, next) => {
    if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(req.headers.host ?? '')) {
      res.sendStatus(403);
      return;
    }
    next();
  });
  app.use(prefix, express.json({ limit: '32kb' }), (req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    if (req.body !== undefined && (req.body === null || typeof req.body !== 'object' || Array.isArray(req.body))) {
      fail(400, 'بيانات الطلب غير صالحة');
    }
    req.body ??= {};
    next();
  });
  app.get(prefix + '/login-options', (_req, res) => {
    const accounts = demoLogin ? store.read(state => [...state.accounts.values()]
      .sort((a, b) => a.name.localeCompare(b.name, 'ar'))
      .map(({ id, name }) => ({ id, name }))) : [];
    res.json({ demoLogin, accounts });
  });
  app.post(prefix + '/session', (req, res) => {
    if (onlinePreview) {
      if (Date.now() >= resetLogins) {
        loginCounts.clear();
        resetLogins = Date.now() + 60_000;
      }
      const address = req.ip ?? 'unknown';
      const count = loginCounts.get(address) ?? 0;
      if (count >= 8 || (!loginCounts.has(address) && loginCounts.size >= 10_000)) fail(429, 'حاول تسجيل الدخول لاحقًا');
      loginCounts.set(address, count + 1);
    }
    const username = required(req.body.username, 'اسم المستخدم', 60).toLowerCase();
    const password = req.body.password;
    if (typeof password !== 'string' || !password || password.length > 128) fail(400, 'تحقق من حقل كلمة المرور');
    const saved = store.read(state => state.passwords.get(username)) ?? (onlinePreview ? undefined : demoHashes.get(username)) ?? unknownAccountHash;
    const candidate = hashPassword(password, saved.salt);
    const matches = timingSafeEqual(Buffer.from(candidate.hash, 'hex'), Buffer.from(saved.hash, 'hex'));
    const user = store.read(state => state.accounts.get(username));
    if (!user || !(matches || (demoLogin && password === '12345'))) fail(401, 'اسم المستخدم أو كلمة المرور غير صحيحة');
    for (const [token, session] of sessions) {
      if (session.expiry <= Date.now()) sessions.delete(token);
    }
    const token = randomUUID();
    sessions.set(token, { userId: user.id, expiry: Date.now() + 8 * 3_600_000 });
    res.status(201).json({ token, user });
  });
  app.get(prefix + '/verify/:token', (req, res) => res.json(documents.verify(req.params.token)));
  app.use(prefix, (req, res, next) => {
    const token = req.get('Authorization')?.match(/^Bearer (.+)$/)?.[1] ?? '';
    const session = sessions.get(token);
    if (!session || session.expiry <= Date.now()) fail(401, 'سجّل الدخول من جديد');
    const user = store.read(state => state.accounts.get(session.userId));
    if (!user) fail(401, 'سجّل الدخول من جديد');
    res.locals.user = user;
    res.locals.token = token;
    next();
  });
  app.get(prefix + '/session', (_req, res) => res.json(res.locals.user));
  app.get(prefix + '/accounts', (_req, res) => {
    const user: Account = res.locals.user;
    res.json(store.read(state => [...state.accounts.values()].filter(account => account.room === user.room && ['officer', 'supervisor', 'coordinator'].includes(account.role))));
  });
  app.delete(prefix + '/session', (_req, res) => {
    sessions.delete(res.locals.token);
    res.sendStatus(204);
  });
  app.get(prefix + '/organization', (_req, res) => res.json(store.read(state => [...state.units.values()])));
  app.use(prefix + '/admin', (_req, res, next) => {
    if (res.locals.user.role !== 'admin') fail(403, 'إدارة الحسابات من صلاحية مدير النظام');
    next();
  });
  app.post(prefix + '/admin/units', (req, res) => {
    const name = required(req.body.name, 'اسم القسم أو الوحدة', 100);
    const parent = required(req.body.parent, 'الجهة أو اللواء');
    const kind = req.body.kind as Unit['kind'];
    const unit = store.update(state => {
      const organization = Object.hasOwn(rooms, parent) && parent !== 'joint';
      const brigade = state.units.get(parent)?.kind === 'brigade';
      if (!((kind === 'department' && organization) ||
        (kind === 'brigade' && parent === 'abyan-axis') ||
        (kind === 'unit' && (parent === 'abyan-axis' || brigade)))) fail(400, 'نوع الوحدة لا يتبع الجهة المختارة');
      if ([...state.units.values()].some(item => item.parent === parent && item.name === name)) fail(409, 'الاسم مسجل تحت الجهة نفسها');
      const unit = { id: randomUUID(), name, parent, kind };
      state.units.set(unit.id, unit);
      return unit;
    });
    res.status(201).json(unit);
  });
  const accountDetails = (body: Record<string, unknown>) => {
    const name = required(body.name, 'الاسم المعروض', 100);
    const room = required(body.room, 'الغرفة');
    const role = required(body.role, 'الدور');
    const unit = store.read(state => state.units.get(room));
    const parent = unit && store.read(state => state.units.get(unit.parent));
    const agency = parent?.parent ?? unit?.parent ?? room;
    if (!Object.hasOwn(rooms, agency) || (body.agency !== undefined && body.agency !== agency)) fail(400, 'الوحدة لا تتبع الجهة المختارة');
    if (!Object.hasOwn(roles, role) || role === 'admin') fail(400, 'الدور غير متاح');
    if (role === 'coordinator' && room !== 'joint') fail(400, 'دور المنسق مخصص للغرفة المشتركة');
    return { name, room: room as Room, role: role as Role };
  };
  registerAccessReviewAdmin(app, store);
  app.get(prefix + '/admin/users', (_req, res) => res.json(store.read(state => [...state.accounts.values()])));
  app.post(prefix + '/admin/users', (req, res) => {
    const id = required(req.body.username, 'اسم المستخدم', 40).toLowerCase();
    if (!/^[a-z][a-z0-9_.-]{2,39}$/.test(id)) fail(400, 'استخدم 3 إلى 40 حرفًا لاتينيًا أو رقمًا أو علامة . أو _ أو - وابدأ بحرف');
    const password = req.body.password;
    if (typeof password !== 'string' || password.trim().length < 10 || password.length > 128) fail(400, 'أدخل كلمة مرور من 10 إلى 128 حرفًا');
    const account = { id, ...accountDetails(req.body) };
    const hash = hashPassword(password);
    store.updateAccounts(state => {
      if (state.accounts.has(id)) fail(409, 'اسم المستخدم مستخدم بالفعل');
      state.accounts.set(id, account);
      state.passwords.set(id, hash);
    });
    res.status(201).json(account);
  });
  app.patch(prefix + '/admin/users/:id', (req, res) => {
    const account = store.updateAccounts(state => {
      const current = state.accounts.get(req.params.id);
      if (!current) fail(404, 'الحساب غير متاح');
      if (current.role === 'admin') fail(403, 'حساب مدير النظام مخصص لإدارة المستخدمين');
      const updated = { ...current, ...accountDetails(req.body) };
      state.accounts.set(current.id, updated);
      return updated;
    });
    res.json(account);
  });
  app.use(prefix, (_req, res, next) => {
    if (res.locals.user.role === 'admin') fail(403, 'هذا الحساب مخصص لإدارة المستخدمين');
    next();
  });
  registerMapMarks(app, store);
  registerAdministration(app, store);
  app.get(prefix + '/incidents', (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    res.json(incidents.list(res.locals.user).filter(record =>
      [record.ref, record.title, record.detail, record.district].some(field => field.toLowerCase().includes(q))));
  });
  app.post(prefix + '/incidents', (req, res) => res.status(201).json(incidents.create(res.locals.user, req.get('Idempotency-Key'), req.body)));
  app.get(prefix + '/tasks', (_req, res) => res.json(incidents.tasks(res.locals.user)));
  app.get(prefix + '/incidents/:id', (req, res) => res.json(incidents.detail(res.locals.user, req.params.id)));
  app.post(prefix + '/incidents/:id/actions', (req, res) => res.json(incidents.change(res.locals.user, req.params.id, req.body)));
  app.get(prefix + '/incidents/:id/files/:fileId', (req, res) => {
    const file = incidents.attachment(res.locals.user, req.params.id, req.params.fileId);
    res.attachment(file.name).type('text/plain').send(file.text);
  });
  app.get(prefix + '/reports/weekly', (_req, res) => res.json(incidents.report(res.locals.user)));
  app.get(prefix + '/assignments', (_req, res) => {
    const user: Account = res.locals.user;
    res.json(store.read(state => {
      const delegation = user.role === 'supervisor' ? undefined : activeDelegation(state, user, 'assignment-review');
      return [...state.assignments.values()].reverse().filter(item => assignmentAccess(user, item, delegation))
        .map(item => ({ ...item, actions: assignmentActions(user, item, delegation) }));
    }));
  });
  app.post(prefix + '/assignments/:id/actions', (req, res) => {
    const user: Account = res.locals.user;
    store.update(state => {
      const item = state.assignments.get(req.params.id);
      const delegation = user.role === 'supervisor' ? undefined : activeDelegation(state, user, 'assignment-review');
      if (!item || !assignmentAccess(user, item, delegation)) fail(404, 'التكليف غير متاح');
      const action = assignmentActions(user, item, delegation).find(value => value === req.body.action);
      if (!action || req.body.revision !== item.history.length) fail(409, 'حالة التكليف أو الإجراء غير متاح');
      const event = { at: new Date().toISOString(), by: user.name, actorId: user.id,
        ...(delegation && action !== 'submit' ? { delegationId: delegation.id } : {}) };
      if (action === 'submit') {
        item.evidence = required(req.body.note, 'إثبات الإنجاز');
        item.state = 'submitted';
        item.history.push({ ...event, text: 'تقديم إثبات الإنجاز', evidence: item.evidence });
      } else if (action === 'return') {
        item.reviewNote = required(req.body.note, 'سبب طلب الاستكمال');
        item.state = 'returned';
        item.history.push({ ...event, text: 'طلب استكمال', note: item.reviewNote });
      } else {
        item.state = 'closed';
        delete item.reviewNote;
        item.history.push({ ...event, text: 'اعتماد الإنجاز وإغلاق التكليف' });
      }
    });
    res.sendStatus(204);
  });
  app.get(prefix + '/circulars', (_req, res) => res.json(documents.circulars(res.locals.user)));
  app.post(prefix + '/circulars/actions', (req, res) => {
    documents.circularChange(res.locals.user, req.body);
    res.sendStatus(204);
  });
  app.get(prefix + '/permits', (_req, res) => res.json(documents.permits(res.locals.user)));
  app.post(prefix + '/permits/actions', (req, res) => {
    documents.permitChange(res.locals.user, req.body);
    res.sendStatus(204);
  });
  app.get(prefix + '/handovers', (_req, res) => {
    const user: Account = res.locals.user;
    res.json(store.read(state => [...state.handovers.values()].filter(item => item.room === user.room && (item.by === user.id || item.to === user.id || user.role === 'supervisor')).reverse()
      .map(item => item.by === user.id || item.to === user.id ? item : { ...item, note: '', items: [], assignments: [], responses: {},
        overview: { total: handoverKeys(item).length, received: handoverKeys(item).filter(key => item.responses?.[key]?.received || item.acceptedAt).length } })));
  });
  app.post(prefix + '/handovers', (req, res) => {
    const user: Account = res.locals.user;
    const to = store.read(state => state.accounts.get(String(req.body.to)));
    if (!to || to.room !== user.room || to.id === user.id || ![to.role, user.role].every(role => ['officer', 'supervisor', 'coordinator'].includes(role))) fail(400, 'اختر موظف عمليات أو مشرفًا في غرفتك');
    const eligible = new Set(incidents.list(to).map(record => record.id));
    const items = incidents.tasks(user).filter(record => eligible.has(record.id)).map(({ ref, due }) => ({ ref, due }));
    const id = randomUUID();
    const note = required(req.body.note, 'ملخص المناوبة');
    store.update(state => {
      const assignments = [...state.assignments.values()]
        .filter(item => item.state !== 'closed' && assignmentAccess(user, item) && assignmentAccess(to, item))
        .map(({ id, title, due, assigneeName, state }) => ({ id, title, due, assigneeName, state }));
      state.handovers.set(id, { id, by: user.id, to: to.id, sender: user.name, room: user.room, note, items, assignments, responses: {},
        at: new Date().toISOString() });
    });
    res.sendStatus(201);
  });
  app.post(prefix + '/handovers/:id/item', (req, res) => {
    const user: Account = res.locals.user;
    const key = required(req.body.key, 'بند المناوبة', 100);
    const received = req.body.received;
    if (typeof received !== 'boolean') fail(400, 'اختر حالة البند');
    store.update(state => {
      const item = state.handovers.get(req.params.id);
      if (!item || item.room !== user.room || item.to !== user.id) fail(404, 'محضر المناوبة غير متاح');
      if (item.acceptedAt || !handoverKeys(item).includes(key)) fail(409, 'البند غير متاح للتحديث');
      item.responses ??= {};
      const previous = item.responses[key];
      if (previous?.received) fail(409, 'تم تأكيد استلام هذا البند');
      const note = received ? previous?.note : required(req.body.note, 'التوضيح المطلوب');
      item.responses[key] = { received, note, clarification: received ? previous?.clarification : undefined, by: user.name, at: new Date().toISOString(),
        text: received ? 'تأكيد استلام البند' : 'طلب توضيح' };
    });
    res.sendStatus(204);
  });
  app.post(prefix + '/handovers/:id/clarify', (req, res) => {
    const user: Account = res.locals.user;
    const key = required(req.body.key, 'بند المناوبة', 100);
    const note = required(req.body.note, 'رد التوضيح');
    store.update(state => {
      const item = state.handovers.get(req.params.id);
      if (!item || item.room !== user.room || item.by !== user.id) fail(404, 'محضر المناوبة غير متاح');
      const response = handoverKeys(item).includes(key) ? item.responses?.[key] : undefined;
      if (item.acceptedAt || !response || response.received || response.clarification) fail(409, 'البند لا ينتظر توضيحاً');
      response.clarification = { by: user.name, at: new Date().toISOString(), text: 'توضيح البند', note };
    });
    res.sendStatus(204);
  });
  app.post(prefix + '/handovers/:id/accept', (req, res) => {
    store.update(state => {
      const item = state.handovers.get(req.params.id);
      if (!item || item.room !== res.locals.user.room || item.to !== res.locals.user.id) fail(404, 'ملخص المناوبة غير متاح');
      if (!item.acceptedAt && item.responses && handoverKeys(item).some(key => !item.responses?.[key]?.received)) {
        fail(409, 'أكد استلام جميع البنود أولاً');
      }
      item.acceptedAt ??= new Date().toISOString();
    });
    res.sendStatus(204);
  });
  const alertStarts = Date.now();
  app.get(prefix + '/map', (_req, res) => {
    const counts = new Map(incidents.report(res.locals.user).byDistrict);
    const features = [
      { geometry: { type: 'Polygon', coordinates: [[[0, 1], [4, 0], [5, 2], [4, 5], [0, 5], [0, 1]]] }, properties: { type: 'district', label: districts[0], count: counts.get(districts[0]) ?? 0 } },
      { geometry: { type: 'Polygon', coordinates: [[[4, 0], [9, 0], [10, 3], [8, 5], [4, 5], [5, 2], [4, 0]]] }, properties: { type: 'district', label: districts[1], count: counts.get(districts[1]) ?? 0 } },
      { geometry: { type: 'Polygon', coordinates: [[[0, 5], [8, 5], [10, 3], [10, 7], [6, 8], [1, 7], [0, 5]]] }, properties: { type: 'district', label: districts[2], count: counts.get(districts[2]) ?? 0 } },
      { geometry: { type: 'Point', coordinates: [2, 3] }, properties: { type: 'service', label: 'مركز خدمة تجريبي' } },
      { geometry: { type: 'Point', coordinates: [7.5, 6] }, properties: { type: 'service', label: 'مكتب تصاريح تجريبي' } },
      { geometry: { type: 'Polygon', coordinates: [[[6, 1], [8, 1], [9, 2.5], [7, 3.5], [6, 1]]] }, properties: {
        type: 'alert', label: 'تنبيه مدني تجريبي', starts: new Date(alertStarts).toISOString(),
        expires: new Date(alertStarts + 86_400_000).toISOString(),
        status: Date.now() >= alertStarts + 86_400_000 ? 'بحاجة إلى تحديث' : 'تنبيه',
      } },
    ];
    res.json({ type: 'FeatureCollection', features: features.map(feature => ({ type: 'Feature', ...feature })) });
  });
  app.use(prefix, (_req, res) => res.status(404).json({ error: 'المسار غير متاح' }));
  const handleError: express.ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof Problem) res.status(error.status).json({ error: error.message });
    else if (error.status === 400 || error.status === 413) res.status(error.status).json({ error: 'بيانات الطلب غير صالحة' });
    else { console.error(error); res.status(500).json({ error: 'تعذر تنفيذ الطلب' }); }
  };
  app.use(handleError);
  return app;
}







