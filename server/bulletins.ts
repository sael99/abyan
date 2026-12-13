import { createCanvas, loadImage } from '@napi-rs/canvas';
import { Router, type RequestHandler } from 'express';
import { randomUUID } from 'node:crypto';
import { validateMagicBytes } from './storage.js';
import { postgres } from './postgresServices.js';
import { authenticateToken, type AuthenticatedRequest } from './middleware.js';
import { isPlatformAdmin } from './platformAccess.js';
import { makeAuditEvent } from './audit.js';
import { MAX_BULLETIN_IMAGES, MAX_BULLETIN_IMAGE_BYTES, type Bulletin, type BulletinImage, type BulletinText } from '../shared/bulletins.js';

export const bulletins = Router();
const storage = () => postgres?.documents.collection('portalBulletins');

const isId = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value);
const imageStore = () => postgres?.documents.collection('portalBulletinImages');
type ImageRecord = { mimeType: 'image/png' | 'image/jpeg'; base64: string };
type ImageInput = BulletinImage & { record?: ImageRecord };

function validateImages(value: unknown): ImageInput[] | undefined {
  if (!Array.isArray(value) || value.length > MAX_BULLETIN_IMAGES) return;
  const images: ImageInput[] = [];
  for (const image of value) {
    if (!image || typeof image !== 'object' || typeof image.alt !== 'string' ||
      !image.alt.trim() || image.alt.trim().length > 180) return;
    const alt = image.alt.trim();
    if (isId(image.id) && image.base64 === undefined) {
      if (images.some(item => item.id === image.id)) return;
      images.push({ id: image.id, alt });
      continue;
    }
    const { mimeType, base64 } = image;
    if ((mimeType !== 'image/png' && mimeType !== 'image/jpeg') || typeof base64 !== 'string' ||
      base64.length > 4 * Math.ceil(MAX_BULLETIN_IMAGE_BYTES / 3)) return;
    const bytes = Buffer.from(base64, 'base64');
    if (bytes.length > MAX_BULLETIN_IMAGE_BYTES || bytes.toString('base64') !== base64 ||
      !validateMagicBytes(bytes, mimeType, mimeType === 'image/png' ? 'photo.png' : 'photo.jpg').valid) return;
    images.push({ id: randomUUID(), alt, record: { mimeType, base64 } });
  }
  return images;
}

function validate(value: unknown): BulletinText | undefined {
  if (!value || typeof value !== 'object') return;
  const { kind, title, summary, body, issuer, deadline } = value as Record<string, unknown>;
  const validText = (text: unknown, max: number): text is string =>
    typeof text === 'string' && text.trim().length > 0 && text.trim().length <= max;
  if ((kind !== 'news' && kind !== 'announcement') || !validText(title, 160) || !validText(summary, 500)
    || !Array.isArray(body) || !body.length || body.length > 50 || !body.every(line => validText(line, 4000))
    || body.join('\n').length > 20000) return;
  const result: BulletinText = { kind, title: title.trim(), summary: summary.trim(), body: body.map(line => line.trim()) };
  if (kind === 'announcement') {
    if (issuer !== undefined && issuer !== '') {
      if (!validText(issuer, 150)) return;
      result.issuer = issuer.trim();
    }
    if (deadline !== undefined && deadline !== '') {
      if (typeof deadline !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(deadline)) return;
      const date = new Date(deadline + 'T00:00:00Z');
      if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== deadline) return;
      result.deadline = deadline;
    }
  }
  return result;
}

const respond: (handler: RequestHandler) => RequestHandler = handler => (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  Promise.resolve().then(() => handler(req, res, next)).catch(error => {
    if (error?.status === 403 || error?.status === 400 || error?.status === 409 || error?.status === 404) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    console.error('Bulletins request failed:', error?.code ?? error?.name);
    res.status(503).json({ error: 'تعذر الوصول إلى محتوى البوابة مؤقتًا.' });
  });
};

bulletins.get('/public/bulletins', respond(async (_req, res) => {
  const collection = storage();
  if (!collection) { res.json({ articles: [] }); return; }
  const { docs } = await collection.get();
  const articles = docs.flatMap(doc => {
    const entry = doc.data() as unknown as Bulletin;
    return entry.published ? [entry.published] : [];
  }).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  res.json({ articles });
}));

const imageVariants = new Map<string, Buffer>();

async function resizeBulletinImage(bytes: Buffer, key: string, width: number) {
  try {
    const image = await loadImage(bytes);
    const scale = Math.min(1, width / image.width);
    const canvas = createCanvas(
      Math.max(1, Math.round(image.width * scale)),
      Math.max(1, Math.round(image.height * scale)),
    );
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    const webp = await canvas.encode('webp', 74);
    if (webp.length <= 256 * 1024) {
      const oldest = imageVariants.keys().next().value;
      if (imageVariants.size >= 64 && oldest !== undefined) imageVariants.delete(oldest);
      imageVariants.set(key, webp);
    }
    return webp;
  } catch {
    return undefined;
  }
}

function serveImage(allowDraft: boolean) {
  return respond(async (req, res) => {
    const { id, imageId } = req.params;
    const collection = storage();
    if (!collection || !isId(id) || !isId(imageId)) { res.sendStatus(404); return; }
    const entry = (await collection.doc(id).get()).data() as unknown as Bulletin | undefined;
    if (allowDraft && !isPlatformAdmin((req as AuthenticatedRequest).user!) && entry?.createdByUid !== (req as AuthenticatedRequest).user!.uid) { res.sendStatus(403); return; }
    const visible = (allowDraft && entry?.draft.images?.some(image => image.id === imageId))
      || entry?.published?.images?.some(image => image.id === imageId);
    if (!visible) { res.sendStatus(404); return; }
    res.set('X-Content-Type-Options', 'nosniff');
    const width = !allowDraft && ['480', '960', '1600'].includes(String(req.query.width))
      ? Number(req.query.width)
      : 0;
    const key = imageId + ':' + width;
    const cached = width ? imageVariants.get(key) : undefined;
    if (cached) { res.type('webp').send(cached); return; }
    const record = (await imageStore()!.doc(imageId).get()).data() as ImageRecord | undefined;
    if (!record) { res.sendStatus(404); return; }
    const bytes = Buffer.from(record.base64, 'base64');
    const variant = width ? await resizeBulletinImage(bytes, key, width) : undefined;
    if (variant) { res.type('webp').send(variant); return; }
    res.type(record.mimeType).send(bytes);
  });
}
bulletins.get('/public/articles/:id/images/:imageId', serveImage(false));

bulletins.put('/admin/accounts/:uid/publishing', authenticateToken, respond(async (req: AuthenticatedRequest, res) => {
  if (!req.user || !isPlatformAdmin(req.user)) { res.sendStatus(403); return; }
  const enabled = req.body?.enabled;
  if (typeof enabled !== 'boolean' || req.params.uid.length > 128) { res.sendStatus(400); return; }
  if (!postgres) { res.sendStatus(503); return; }
  const db = postgres.documents;
  const ref = db.collection('users').doc(req.params.uid);
  const operator = req.user;
  await db.runTransaction(async tx => {
    const profile = (await tx.get(ref)).data();
    if (!profile) throw {status:404, message:'الحساب غير موجود'};
    if (enabled && profile.isActive !== true) throw {status:400, message:'الحساب غير نشط'};
    if ((profile.canPublishBulletins === true) === enabled) return;
    tx.set(ref, {...profile, canPublishBulletins:enabled});
    const event = makeAuditEvent(operator.officeId, operator, 'account_changed', ref.id, undefined,
      enabled ? 'منح صلاحية نشر الأخبار والإعلانات' : 'سحب صلاحية نشر الأخبار والإعلانات');
    tx.create(db.collection('auditEvents').doc(event.id), event);
  });
  res.json({enabled});
}));

bulletins.use('/admin/bulletins', authenticateToken, (req: AuthenticatedRequest, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (!req.user || (!isPlatformAdmin(req.user) && req.user.canPublishBulletins !== true)) { res.status(403).json({ error: 'النشر من صلاحيات مسؤول المنصة.' }); return; }
  if (!postgres) { res.status(503).json({ error: 'تتطلب إدارة المحتوى PostgreSQL.' }); return; }
  next();
});

bulletins.get('/admin/bulletins/:id/images/:imageId', serveImage(true));

bulletins.get('/admin/bulletins', respond(async (req: AuthenticatedRequest, res) => {
  const { docs } = await storage()!.get();
  res.json({ entries: docs.map(doc => doc.data() as unknown as Bulletin).filter(entry => isPlatformAdmin(req.user!) || entry.createdByUid === req.user!.uid).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)) });
}));

const save = respond(async (req: AuthenticatedRequest, res) => {
  const { draft, action, revision } = req.body ?? {};
  const text = action === 'withdraw' ? undefined : validate(draft);
  if (!['draft', 'publish', 'withdraw'].includes(action)
    || (action !== 'withdraw' && !text)
    || (req.params.id && (!Number.isInteger(revision) || !/^[a-f0-9-]{36}$/.test(req.params.id)))
    || (!req.params.id && action === 'withdraw')) {
    res.status(400).json({ error: 'تحقق من العنوان والملخص والنص وبيانات الإعلان.' });
    return;
  }
  const images = action === 'withdraw' || draft?.images === undefined ? undefined : validateImages(draft.images);
  if (action !== 'withdraw' && draft?.images !== undefined && !images) {
    res.status(400).json({ error: 'أضف وصفًا لكل صورة. الحد الأقصى أربع صور JPEG أو PNG، حتى 768 كيلوبايت للصورة.' });
    return;
  }
  const db = postgres!.documents;
  const ref = storage()!.doc(req.params.id);
  const saved = await db.runTransaction(async tx => {
    const old = (await tx.get(ref)).data() as unknown as Bulletin | undefined;
    if (!isPlatformAdmin(req.user!)) {
      const profile = (await tx.get(db.collection('users').doc(req.user!.uid))).data();
      if (!profile?.isActive || profile.canPublishBulletins !== true || (old && old.createdByUid !== req.user!.uid))
        throw {status:403, message:'لا تملك صلاحية تعديل هذه المادة'};
    }
    if (req.params.id && !old) throw { status: 404, message: 'المادة غير موجودة.' };
    if (old && old.revision !== revision) throw { status: 409, message: 'عدّل مستخدم آخر المادة. حدّث القائمة ثم أعد المحاولة.' };
    const existingImages = new Set([...(old?.draft.images ?? []), ...(old?.published?.images ?? [])].map(image => image.id));
    if (images?.some(image => !image.record && !existingImages.has(image.id))) {
      throw { status: 400, message: 'إحدى الصور غير مرتبطة بهذه المادة.' };
    }
    const nextText = text ? { ...text, images: images?.map(({ id, alt }) => ({ id, alt })) ?? old?.draft.images ?? [] } : old!.draft;
    const now = new Date().toISOString();
    const entry: Bulletin = { ...(old ? (old.createdByUid ? {createdByUid:old.createdByUid} : {}) : {createdByUid:req.user!.uid}), id: ref.id, revision: (old?.revision ?? 0) + 1, updatedAt: now, draft: nextText };
    if (action === 'publish') {
      entry.published = {
        ...entry.draft, id: entry.id, revision: entry.revision, status: 'published',
        category: entry.draft.kind === 'news' ? 'أخبار المحافظة' : 'إعلانات', updatedAt: now,
        publishedAt: old?.published?.publishedAt ?? now,
      };
    } else if (action === 'draft' && old?.published) {
      entry.published = old.published;
    }
    for (const image of images ?? []) {
      if (image.record) tx.create(imageStore()!.doc(image.id), image.record);
    }
    const retained = new Set([...(entry.draft.images ?? []), ...(entry.published?.images ?? [])].map(image => image.id));
    for (const id of existingImages) {
      if (!retained.has(id)) tx.delete(imageStore()!.doc(id));
    }
    tx.set(ref, entry);
    const user = req.user!;
    const labels = { draft: 'حفظ مسودة', publish: 'نشر', withdraw: 'سحب من النشر' };
    const audit = makeAuditEvent(user.officeId, user, 'portal_bulletin_changed', ref.id, undefined, labels[action as keyof typeof labels] + ' · ' + entry.draft.title);
    tx.create(db.collection('auditEvents').doc(audit.id), audit);
    return entry;
  });
  res.status(req.params.id ? 200 : 201).json({ entry: saved });
});

bulletins.post('/admin/bulletins', save);
bulletins.put('/admin/bulletins/:id', save);
