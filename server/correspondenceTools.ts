import { Router, type RequestHandler } from 'express';
import { postgres } from './postgresServices.js';
import { authenticateToken, type AuthenticatedRequest } from './middleware.js';
import { canUserAccessLetter, getLetterById } from './lettersService.js';
import { canAdministerPlatform, isPlatformAdmin } from './platformAccess.js';
import type { AppUser, Letter } from './types.js';

export const correspondenceTools = Router();

const withDatabase: RequestHandler = (_req, res, next) => {
  if (!postgres) { res.status(503).json({ error: 'هذه الخدمة تتطلب قاعدة PostgreSQL.' }); return; }
  res.set('Cache-Control', 'no-store');
  next();
};
const handle = (handler: RequestHandler): RequestHandler => (req, res, next) => {
  Promise.resolve().then(() => handler(req, res, next)).catch(() => {
    if (!res.headersSent) res.status(503).json({ error: 'تعذر إتمام الطلب. أعد المحاولة.' });
    else res.end();
  });
};

correspondenceTools.get('/inbox', authenticateToken, withDatabase, handle(async (req: AuthenticatedRequest, res) => {
  const caller = req.user!;
  const page = Number(req.query.page ?? 1);
  const size = Number(req.query.size ?? 25);
  const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 200) : '';
  const source = typeof req.query.source === 'string' ? req.query.source : '';
  const priority = typeof req.query.priority === 'string' ? req.query.priority : '';
  if (!Number.isSafeInteger(page) || page < 1 || page > 1000000 || ![10, 25, 50].includes(size) ||
      source.length > 128 || !['', 'normal', 'urgent', 'top_urgent'].includes(priority)) {
    res.status(400).json({ error: 'بيانات التصفية أو الصفحة غير صحيحة.' }); return;
  }
  const { rows } = await postgres!.documents.pool.query(`
    WITH matches AS MATERIALIZED (
      SELECT id, body FROM abyan_documents
      WHERE collection = 'letters' AND body->>'status' = 'sent'
        AND ($2 OR (body->'receivedOffices' @> jsonb_build_array($1::text)
          AND NOT COALESCE(body->'archivedOffices' @> jsonb_build_array($1::text),false)))
        AND ($3 = '' OR body->>'sourceOfficeId' = $3)
        AND ($4 = '' OR body->>'priority' = $4)
        AND ($5 = '' OR strpos(lower(concat_ws(' ', body->>'referenceNumber', body->>'title', body->>'body',
          body#>>'{paperIntake,reference}', body#>>'{paperIntake,sender}')),lower($5)) > 0
          OR EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(body->'directives','[]'::jsonb)) AS d
            WHERE strpos(lower(d->>'notes'),lower($5)) > 0))
    )
    SELECT (SELECT count(*) FROM matches) AS total, coalesce((
      SELECT jsonb_agg(items.body ORDER BY items.sort_date DESC, items.id DESC)
      FROM (SELECT id,body,coalesce(body->>'sentAt',body->>'createdAt') AS sort_date
        FROM matches ORDER BY sort_date DESC,id DESC LIMIT $6 OFFSET $7) items
    ),'[]'::jsonb) AS letters
  `, [caller.officeId, canAdministerPlatform(caller), source, priority, search, size, (page - 1) * size]);
  const letters = (rows[0].letters as Letter[]).filter(letter => canUserAccessLetter(letter, caller));
  res.json({ letters, total: Number(rows[0].total), page, size });
}));

correspondenceTools.get('/letters/:id/followup', authenticateToken, withDatabase, handle(async (req: AuthenticatedRequest, res) => {
  const caller = req.user!;
  if (!await getLetterById(req.params.id, caller)) { res.sendStatus(404); return; }
  const db = postgres!.documents;
  const entry = (await db.collection('letterAssignments').doc(req.params.id + ':' + caller.officeId).get()).data();
  const read = (await db.collection('letterReads').doc(req.params.id + ':' + caller.uid).get()).data();
  const people = caller.role === 'manager' ? (await db.collection('users').where('officeId', '==', caller.officeId).get())
    .docs.map(doc => doc.data() as unknown as AppUser).filter(user => user.isActive)
    .map(({ uid, displayName }) => ({ uid, displayName })) : [];
  res.json({ assignment: entry, read, people });
}));

correspondenceTools.post('/letters/:id/read', authenticateToken, withDatabase, handle(async (req: AuthenticatedRequest, res) => {
  const caller = req.user!;
  if (!await getLetterById(req.params.id, caller)) { res.sendStatus(404); return; }
  const db = postgres!.documents;
  const ref = db.collection('letterReads').doc(req.params.id + ':' + caller.uid);
  const read = await db.runTransaction(async tx => {
    const old = (await tx.get(ref)).data();
    if (old) return old;
    const value = { firstReadAt: new Date().toISOString(), officeId: caller.officeId };
    tx.set(ref, value);
    return value;
  });
  res.json({ read });
}));

correspondenceTools.put('/letters/:id/assignment', authenticateToken, withDatabase, handle(async (req: AuthenticatedRequest, res) => {
  const caller = req.user!;
  if (caller.role !== 'manager' || isPlatformAdmin(caller)) { res.sendStatus(403); return; }
  const letter = await getLetterById(req.params.id, caller);
  if (!letter || (letter.sourceOfficeId !== caller.officeId && !letter.receivedOffices.includes(caller.officeId))) {
    res.sendStatus(404); return;
  }
  const { uid } = req.body ?? {};
  if (typeof uid !== 'string' || uid.includes('/') || uid.length > 128) { res.sendStatus(400); return; }
  const db = postgres!.documents;
  const ref = db.collection('letterAssignments').doc(letter.id + ':' + caller.officeId);
  const entry = await db.runTransaction(async tx => {
    if (!uid) { tx.delete(ref); return null; }
    const user = (await tx.get(db.collection('users').doc(uid))).data() as unknown as AppUser | undefined;
    if (!user?.isActive || user.officeId !== caller.officeId) return undefined;
    const assignment = { uid, displayName: user.displayName, assignedBy: caller.uid, assignedAt: new Date().toISOString() };
    tx.set(ref, assignment);
    return assignment;
  });
  if (entry === undefined) { res.status(400).json({ error: 'اختر حسابًا نشطًا في مكتبك.' }); return; }
  res.json({ assignment: entry });
}));

async function notifications(caller: AppUser) {
  const { rows } = await postgres!.documents.pool.query(`
    SELECT event.id, event.body->>'timestamp' AS "createdAt", letter.id AS "letterId",
      letter.body->>'title' AS "message", letter.body->>'referenceNumber' AS "letterReference",
      CASE WHEN letter.body->>'priority' IN ('urgent','top_urgent') THEN 'urgent' ELSE 'incoming' END AS type,
      (seen.id IS NOT NULL) AS "isRead"
    FROM abyan_documents event
    JOIN abyan_documents letter ON letter.collection = 'letters' AND letter.id = event.body->>'letterId'
    LEFT JOIN abyan_documents seen ON seen.collection = 'notificationReads' AND seen.id = event.id || ':' || $2
    WHERE event.collection = 'auditEvents' AND event.body->>'action' = 'letter_received' AND event.body->>'officeId' = $1
      AND letter.body->>'status' = 'sent' AND letter.body->'receivedOffices' @> jsonb_build_array($1::text)
    ORDER BY event.body->>'timestamp' DESC, event.id DESC LIMIT 30
  `, [caller.officeId, caller.uid]);
  const { rows: citizenRows } = await postgres!.documents.pool.query(`
    SELECT notice.body || jsonb_build_object('isRead',seen.id IS NOT NULL) AS notice
    FROM abyan_documents notice
    JOIN abyan_documents request ON request.collection = 'citizenRequests' AND request.id = notice.body->>'citizenReference'
    LEFT JOIN abyan_documents seen ON seen.collection = 'notificationReads' AND seen.id = notice.id || ':' || $2
    WHERE notice.collection = 'notifications' AND notice.body->>'officeId' = $1 AND $3
      AND request.body->>'sensitive' IS DISTINCT FROM 'true'
      AND ($1 = 'governor_office' OR request.body->>'assignedOfficeId' = $1 OR request.body#>>'{proposalTask,officeId}' = $1)
    ORDER BY notice.body->>'createdAt' DESC, notice.id DESC LIMIT 30
  `, [caller.officeId, caller.uid, caller.role !== 'reader' || isPlatformAdmin(caller)]);
  const letterRows = rows.map(row => ({ ...row, officeId: caller.officeId, title: 'مراسلة واردة' }));
  return [...letterRows, ...citizenRows.map(row => row.notice)].sort((a,b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id)).slice(0,30);
}

correspondenceTools.get('/notifications', authenticateToken, withDatabase, handle(async (req: AuthenticatedRequest, res) => {
  res.json({ notifications: await notifications(req.user!) });
}));

correspondenceTools.post('/notifications/:id/read', authenticateToken, withDatabase, handle(async (req: AuthenticatedRequest, res) => {
  const caller = req.user!;
  const event = (await postgres!.documents.collection('auditEvents').doc(req.params.id).get()).data();
  const letterAllowed = event?.action === 'letter_received' && event.officeId === caller.officeId &&
    typeof event.letterId === 'string' && await getLetterById(event.letterId, caller);
  if (!letterAllowed) {
    if (caller.role === 'reader' && !isPlatformAdmin(caller)) { res.sendStatus(404); return; }
    const db = postgres!.documents;
    const notice = (await db.collection('notifications').doc(req.params.id).get()).data();
    if (!notice || notice.officeId !== caller.officeId || typeof notice.citizenReference !== 'string') { res.sendStatus(404); return; }
    const request = (await db.collection('citizenRequests').doc(notice.citizenReference).get()).data();
    const task = request?.proposalTask as { officeId?: string } | undefined;
    if (!request || request.sensitive || (caller.officeId !== 'governor_office' && request.assignedOfficeId !== caller.officeId && task?.officeId !== caller.officeId)) {
      res.sendStatus(404); return;
    }
  }
  await postgres!.documents.collection('notificationReads').doc(req.params.id + ':' + caller.uid).set({ readAt: new Date().toISOString() });
  res.json({ success: true });
}));

correspondenceTools.get('/notifications/stream', authenticateToken, withDatabase, handle(async (req: AuthenticatedRequest, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  let previous = '';
  let closed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  res.on('close', () => { closed = true; clearTimeout(timer); });
  const expires = Date.now() + 25000;
  async function tick() {
    try {
      if (closed || Date.now() >= expires) { res.end(); return; }
      const payload = JSON.stringify({ notifications: await notifications(req.user!) });
      if (closed) return;
      if (payload !== previous) {
        res.write('data: ' + payload + '\n\n');
        previous = payload;
      }
      timer = setTimeout(tick, 2000);
    } catch {
      res.end();
    }
  }
  await tick();
}));
