import { canAdministerPlatform, platformAdminUid, configuredGovernorUid } from './platformAccess.js';
import { getAdminAuth, getAdminFirestore, isCloudFirestoreAvailable } from './firebaseAdmin.js';
import { makeAuditEvent } from './audit.js';
import type { AppUser, Office, OfficeId, UserRole } from './types.js';

export function isAccountOperator(user: AppUser): boolean {
  return canAdministerPlatform(user);
}

export async function listManagedAccounts(user: AppUser): Promise<AppUser[]> {
  if (!isAccountOperator(user)) throw { status: 403, message: 'إدارة الحسابات من صلاحية مسؤول المنصة' };
  if (!isCloudFirestoreAvailable()) throw { status: 503, message: 'قاعدة الحسابات غير متاحة' };
  const db: FirebaseFirestore.Firestore = getAdminFirestore();
  return (await db.collection('users').limit(500).get()).docs.map(doc => doc.data() as AppUser);
}

export async function manageAccount(operator: AppUser, offices: Office[], input: Record<string, unknown>) {
  if (!isAccountOperator(operator)) throw { status: 403, message: 'إدارة الحسابات من صلاحية مسؤول المنصة' };
  if (!isCloudFirestoreAvailable()) throw { status: 503, message: 'قاعدة الحسابات غير متاحة' };
  const { uid, email, password, officeId, role, isActive, reason, displayName } = input;
  if (!offices.some(office => office.id === officeId) || !['manager', 'clerk', 'reader'].includes(String(role))
    || typeof isActive !== 'boolean' || typeof reason !== 'string' || !reason.trim() || reason.length > 1000) {
    throw { status: 400, message: 'حدد المكتب والدور والحالة وسبب التغيير' };
  }
  const db: FirebaseFirestore.Firestore = getAdminFirestore();
  const auth = getAdminAuth();
  let created: string | undefined;
  let id: string;
  if (uid === undefined) {
    if (typeof email !== 'string' || !/^\S+@\S+\.\S+$/.test(email) || email.length > 254
      || typeof password !== 'string' || password.length < 12 || password.length > 128
      || typeof displayName !== 'string' || !displayName.trim() || displayName.length > 120) {
      throw { status: 400, message: 'أدخل اسمًا وبريدًا وكلمة مرور من 12 حرفًا على الأقل' };
    }
    const record = await auth.createUser({ email, password, displayName, disabled: true });
    id = created = record.uid;
  } else {
    if (typeof uid !== 'string' || !uid || uid.includes('/') || uid.length > 128 || uid === operator.uid
      || uid === platformAdminUid() || uid === configuredGovernorUid()) {
      throw { status: 400, message: 'لا يمكن تعديل حساب مسؤول المنصة من هذه الشاشة' };
    }
    id = uid;
  }
  const ref = db.collection('users').doc(id);
  try {
    if (!created && !(await ref.get()).exists) throw { status: 404, message: 'الحساب غير موجود' };
    await auth.updateUser(id, { disabled: true });
    await auth.revokeRefreshTokens(id);
    await db.runTransaction(async tx => {
      const old = (await tx.get(ref)).data() as AppUser | undefined;
      if (!created && !old) throw { status: 404, message: 'الحساب غير موجود' };
      const profile: AppUser = {
        ...(old ?? { uid: id, email: String(email).trim().toLowerCase(), displayName: String(displayName).trim() }),
        officeId: officeId as OfficeId, role: role as UserRole, isActive,
      };
      const delegationRef = db.collection('approvalDelegations').doc(old?.officeId ?? profile.officeId);
      const changedAuthority = old && (old.officeId !== profile.officeId || old.role !== profile.role || !isActive);
      const delegation = changedAuthority ? (await tx.get(delegationRef)).data() : undefined;
      tx.set(ref, profile);
      const event = makeAuditEvent(operator.officeId, operator, 'account_changed', id, undefined,
        [reason.trim(), old ? old.officeId + '/' + old.role + '/' + old.isActive : 'إنشاء حساب', profile.officeId + '/' + profile.role + '/' + profile.isActive].join(' · '));
      tx.create(db.collection('auditEvents').doc(event.id), event);
      if (delegation && (delegation.delegateUid === id || delegation.managerUid === id)) tx.delete(delegationRef);
    });
    if (isActive) await auth.updateUser(id, { disabled: false });
  } catch (error) {
    if (created && !(await ref.get()).exists) await auth.deleteUser(created);
    throw error;
  }
}

