import { isPlatformAdmin } from './platformAccess.js';
import { getAdminFirestore, isCloudFirestoreAvailable } from './firebaseAdmin.js';
import { makeAuditEvent, rememberAuditEvent } from './audit.js';
import type { AppUser, OfficeId } from './types.js';
import { getUserProfile, localUsersMap } from './userService.js';

interface Delegation {
  officeId: OfficeId;
  delegateUid: string;
  delegateName: string;
  managerUid: string;
  expiresAt: string;
}

const localDelegations = new Map<OfficeId, Delegation>();

async function activeDelegation(officeId: OfficeId): Promise<Delegation | undefined> {
  const delegation = isCloudFirestoreAvailable()
    ? (await getAdminFirestore().collection('approvalDelegations').doc(officeId).get()).data() as Delegation | undefined
    : localDelegations.get(officeId);
  if (delegation && Date.parse(delegation.expiresAt) > Date.now()) return delegation;
}

export async function canApprove(user: AppUser, transaction?: FirebaseFirestore.Transaction): Promise<boolean> {
  if (user.isActive !== true || isPlatformAdmin(user)) return false;
  if (user.role === 'manager') return true;
  if (user.role !== 'clerk') return false;
  try {
    const db: FirebaseFirestore.Firestore | undefined = transaction ? getAdminFirestore() : undefined;
    const delegation = transaction
      ? (await transaction.get(db!.collection('approvalDelegations').doc(user.officeId))).data() as Delegation | undefined
      : await activeDelegation(user.officeId);
    if (!delegation || delegation.officeId !== user.officeId || delegation.delegateUid !== user.uid
      || !(Date.parse(delegation.expiresAt) > Date.now())) return false;
    const manager = transaction
      ? (await transaction.get(db!.collection('users').doc(delegation.managerUid))).data() as AppUser | undefined
      : await getUserProfile(delegation.managerUid);
    return manager?.isActive === true && !isPlatformAdmin(manager) && manager.role === 'manager' && manager.officeId === user.officeId;
  } catch (error) {
    console.error('Approval delegation lookup failed:', error);
    return false;
  }
}

export async function getDelegationSettings(manager: AppUser) {
  const profiles: AppUser[] = isCloudFirestoreAvailable()
    ? (await getAdminFirestore().collection('users').where('officeId', '==', manager.officeId).get()).docs.map(
        (doc: FirebaseFirestore.QueryDocumentSnapshot) => doc.data() as AppUser,
      )
    : [...localUsersMap.values()];
  return {
    active: await activeDelegation(manager.officeId),
    candidates: profiles.filter(user => user.isActive && user.officeId === manager.officeId && user.role === 'clerk')
      .map(({ uid, displayName }) => ({ uid, displayName })),
  };
}

export async function setDelegation(manager: AppUser, delegateUid: unknown, expiration: unknown): Promise<void> {
  if (manager.isActive !== true || isPlatformAdmin(manager) || manager.role !== 'manager') throw { status: 403, message: 'إدارة التفويض من صلاحية مدير المكتب' };
  let value: Delegation | undefined;
  if (delegateUid !== null) {
    if (typeof delegateUid !== 'string' || typeof expiration !== 'string'
      || !Number.isFinite(Date.parse(expiration)) || Date.parse(expiration) <= Date.now()) {
      throw { status: 400, message: 'حدد المفوض وتاريخ انتهاء مستقبلياً' };
    }
    const delegate = await getUserProfile(delegateUid);
    if (!delegate?.isActive || delegate.officeId !== manager.officeId || delegate.role !== 'clerk') {
      throw { status: 400, message: 'اختر موظف مراسلات نشطاً من مكتبك' };
    }
    value = {
      officeId: manager.officeId, delegateUid, delegateName: delegate.displayName,
      managerUid: manager.uid, expiresAt: new Date(expiration).toISOString(),
    };
  }
  const event = makeAuditEvent(manager.officeId, manager, value ? 'approval_delegated' : 'approval_delegation_revoked',
    manager.officeId, undefined, value ? `${value.delegateName} حتى ${value.expiresAt}` : 'إلغاء تفويض الاعتماد');
  if (isCloudFirestoreAvailable()) {
    const db: FirebaseFirestore.Firestore = getAdminFirestore();
    const ref = db.collection('approvalDelegations').doc(manager.officeId);
    const batch = db.batch();
    if (value) batch.set(ref, value);
    else batch.delete(ref);
    batch.create(db.collection('auditEvents').doc(event.id), event);
    await batch.commit();
  } else {
    if (process.env.ABYAN_DEMO_MODE !== 'true' || process.env.NODE_ENV === 'production') {
      throw { status: 503, message: 'خدمة حفظ التفويض غير متاحة' };
    }
    if (value) localDelegations.set(manager.officeId, value);
    else localDelegations.delete(manager.officeId);
    rememberAuditEvent(event);
  }
}

