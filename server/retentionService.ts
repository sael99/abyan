import { getAdminFirestore, isCloudFirestoreAvailable } from './firebaseAdmin.js';
import { makeAuditEvent, rememberAuditEvent } from './audit.js';
import type { AppUser, ConfidentialityLevel } from './types.js';

export type RetentionPolicy = Partial<Record<ConfidentialityLevel, number>>;
export const retentionLevels: ConfidentialityLevel[] = ['normal', 'confidential', 'top_secret'];
let localPolicy: RetentionPolicy = {};

export async function getRetentionPolicy(): Promise<RetentionPolicy> {
  if (!isCloudFirestoreAvailable()) return localPolicy;
  const db: FirebaseFirestore.Firestore = getAdminFirestore();
  return (await db.collection('archiveSettings').doc('retention').get()).data() as RetentionPolicy | undefined ?? {};
}

export function retentionReviewDate(closedAt: string, level: ConfidentialityLevel, policy: RetentionPolicy): string | undefined {
  const days = policy[level];
  return days ? new Date(Date.parse(closedAt) + days * 86_400_000).toISOString() : undefined;
}

export async function saveRetentionPolicy(caller: AppUser, raw: unknown): Promise<void> {
  if (caller.role !== 'manager' || caller.officeId !== 'governor_office') {
    throw { status: 403, message: 'سياسة الاحتفاظ من صلاحية مدير مكتب المحافظ' };
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw { status: 400, message: 'أدخل مدد الاحتفاظ بالأيام' };
  const policy: RetentionPolicy = {};
  for (const level of retentionLevels) {
    const days = (raw as Record<string, unknown>)[level];
    if (days === undefined || days === null) continue;
    if (typeof days !== 'number' || !Number.isSafeInteger(days) || days < 1 || days > 36500) {
      throw { status: 400, message: 'مدة الاحتفاظ يجب أن تكون عدداً صحيحاً من 1 إلى 36500 يوم' };
    }
    policy[level] = days;
  }
  const event = makeAuditEvent(caller.officeId, caller, 'archive_retention_updated', 'retention', undefined,
    Object.entries(policy).map(([level, days]) => level + '=' + days).join(', ') || 'إلغاء مدد المراجعة');
  if (isCloudFirestoreAvailable()) {
    const db: FirebaseFirestore.Firestore = getAdminFirestore();
    const batch = db.batch();
    batch.set(db.collection('archiveSettings').doc('retention'), policy);
    batch.create(db.collection('auditEvents').doc(event.id), event);
    await batch.commit();
  } else {
    if (process.env.ABYAN_DEMO_MODE !== 'true' || process.env.NODE_ENV === 'production') throw { status: 503, message: 'خدمة الأرشيف غير متاحة' };
    localPolicy = policy;
    rememberAuditEvent(event);
  }
}

