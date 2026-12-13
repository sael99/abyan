import { randomUUID } from 'node:crypto';
import { DEFAULT_OFFICES } from './defaultOffices.js';
import { getAdminFirestore, isCloudFirestoreAvailable } from './firebaseAdmin.js';
import { canAdministerPlatform, setPlatformAdminUid, setGovernorUid } from './platformAccess.js';
import { makeAuditEvent } from './audit.js';
import type { AppUser, Office } from './types.js';

export const DIGITAL_OFFICE = 'digital_portal';
export const OFFICES: Office[] = [...DEFAULT_OFFICES];
export async function initializeRegistry() {
  if (!isCloudFirestoreAvailable()) return;
  const db: FirebaseFirestore.Firestore = getAdminFirestore();
  await db.runTransaction(async tx => {
    const refs = DEFAULT_OFFICES.map(office => db.collection('offices').doc(office.id));
    const existing = await tx.getAll(...refs);
    existing.forEach((doc, index) => { if (!doc.exists) tx.create(refs[index], { ...DEFAULT_OFFICES[index], kind: 'office' }); });
  });
  await refreshRegistry();
  const config = (await db.doc('platform/administration').get()).data();
  setPlatformAdminUid(config?.administratorUid);
  setGovernorUid(config?.governorUid);
}

export async function refreshRegistry() {
  const db: FirebaseFirestore.Firestore = getAdminFirestore();
  const offices = (await db.collection('offices').get()).docs.map(doc => ({ ...doc.data(), id: doc.id }) as Office);
  OFFICES.splice(0, OFFICES.length, ...offices);
}

function requireAdministrator(user: AppUser) {
  if (!canAdministerPlatform(user)) throw { status: 403, message: 'هذا الإجراء من صلاحية مسؤول البوابة الرقمية وحده' };
  if (!isCloudFirestoreAvailable()) throw { status: 503, message: 'سجل المكاتب غير متاح' };
}

export async function saveOffice(user: AppUser, input: Record<string, unknown>) {
  requireAdministrator(user);
  const { nameAr, code, reason, kind = 'office', parentOfficeId, districtId, id } = input;
  if (typeof nameAr !== 'string' || !nameAr.trim() || nameAr.length > 150 || typeof code !== 'string'
    || !/^[A-Za-z0-9-]{2,24}$/.test(code) || typeof reason !== 'string' || !reason.trim() || reason.length > 1000
    || !['office', 'branch'].includes(String(kind)) || (id !== undefined && (typeof id !== 'string' || !/^[\w-]{1,100}$/.test(id)))) {
    throw { status: 400, message: 'أدخل الاسم والرمز اللاتيني وسبب التغيير بصورة صحيحة' };
  }
  const db: FirebaseFirestore.Firestore = getAdminFirestore();
  if (input.isActive !== undefined && typeof input.isActive !== 'boolean') throw {status:400, message:'حالة الجهة غير صالحة'};
  const officeId = typeof id === 'string' ? id : 'office_' + randomUUID();
  await db.runTransaction(async tx => {
    // Reading the registry within the transaction serializes duplicate code/branch checks.
    const snapshot = await tx.get(db.collection('offices'));
    const offices = snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }) as Office);
    const previous = offices.find(office => office.id === officeId);
    if (id && !previous) throw { status: 404, message: 'المكتب غير موجود' };
    if (previous && (kind !== (previous.kind ?? 'office') || (kind === 'branch'
      && (parentOfficeId !== previous.parentOfficeId || districtId !== previous.districtId)))) {
      throw { status: 400, message: 'لا يمكن تغيير هوية المكتب أو ارتباط الفرع بعد إنشائه' };
    }
    const normalizedCode = code.toUpperCase();
    if (offices.some(office => office.id !== officeId && office.code.toUpperCase() === normalizedCode)) {
      throw { status: 409, message: 'رمز المكتب مستخدم بالفعل' };
    }
    if (kind === 'branch') {
      if (!offices.some(office => office.id === parentOfficeId && office.kind !== 'branch' && office.category !== 'directorate')
        || !DEFAULT_OFFICES.some(office => office.id === districtId && office.category === 'directorate')) {
        throw { status: 400, message: 'حدد المكتب الرئيسي والمديرية' };
      }
      if (offices.some(office => office.id !== officeId && office.parentOfficeId === parentOfficeId && office.districtId === districtId)) {
        throw { status: 409, message: 'يوجد فرع لهذا المكتب في المديرية المختارة' };
      }
    }
    const office: Office = { ...previous, isActive: typeof input.isActive === "boolean" ? input.isActive : previous?.isActive !== false, id: officeId, nameAr: nameAr.trim(), code: normalizedCode,
      category: previous?.category ?? 'executive', kind: kind as Office['kind'],
      createdAt: previous?.createdAt ?? new Date().toISOString(),
      ...(kind === 'branch' ? { parentOfficeId: String(parentOfficeId), districtId: String(districtId) } : {}) };
    tx.set(db.collection('offices').doc(officeId), office);
    const event = makeAuditEvent(user.officeId, user, 'office_changed', officeId, undefined,
      JSON.stringify({ reason: reason.trim(), before: previous ?? null, after: office }));
    tx.create(db.collection('auditEvents').doc(event.id), event);
  });
  await refreshRegistry();
  return OFFICES.find(office => office.id === officeId)!;
}

export async function getTechnicalSettings(user: AppUser) {
  requireAdministrator(user);
  const data = (await getAdminFirestore().doc('platform/technical').get()).data();
  return { supportContact: data?.supportContact ?? '', loginNotice: data?.loginNotice ?? '' };
}

export async function saveTechnicalSettings(user: AppUser, input: Record<string, unknown>) {
  requireAdministrator(user);
  const { supportContact, loginNotice, reason } = input;
  if (typeof supportContact !== 'string' || supportContact.length > 200 || typeof loginNotice !== 'string'
    || loginNotice.length > 1000 || typeof reason !== 'string' || !reason.trim() || reason.length > 1000) {
    throw { status: 400, message: 'تحقق من إعدادات الدعم وإشعار الدخول وسبب التغيير' };
  }
  const db: FirebaseFirestore.Firestore = getAdminFirestore();
  await db.runTransaction(async tx => {
    const ref = db.doc('platform/technical');
    const before = (await tx.get(ref)).data() ?? null;
    const after = { supportContact: supportContact.trim(), loginNotice: loginNotice.trim() };
    tx.set(ref, after);
    const event = makeAuditEvent(user.officeId, user, 'platform_settings_changed', 'technical', undefined,
      JSON.stringify({ reason, before, after }));
    tx.create(db.collection('auditEvents').doc(event.id), event);
  });
}
