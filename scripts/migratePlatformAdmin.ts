/** One-time, idempotent migration of the named account. Run only after a backup. */
import { getAdminAuth, getAdminFirestore, probeCloudServices } from '../server/firebaseAdmin.js';
import { DIGITAL_OFFICE, initializeRegistry } from '../server/officeRegistry.js';
import { makeAuditEvent } from '../server/audit.js';
import type { AppUser } from '../server/types.js';

if (!process.env.FIREBASE_PROJECT_ID?.startsWith('demo-') || !process.env.FIRESTORE_EMULATOR_HOST?.startsWith('127.0.0.1:')) {
  throw new Error('This migration entrypoint is restricted to local emulators.');
}
await probeCloudServices();
const db: FirebaseFirestore.Firestore = getAdminFirestore();
const record = await getAdminAuth().getUserByEmail('sael@2021.com');
await db.runTransaction(async tx => {
  const configRef = db.doc('platform/administration');
  const userRef = db.collection('users').doc(record.uid);
  const officeRef = db.collection('offices').doc(DIGITAL_OFFICE);
  const [config, profile, office] = await tx.getAll(configRef, userRef, officeRef);
  const previous = profile.data() as AppUser | undefined;
  if (!previous || previous.email !== record.email || !previous.isActive) throw new Error('Expected active Sael account was not found.');
  if (config.exists && config.data()?.administratorUid !== record.uid) throw new Error('Another administrator is already configured.');
  if (config.exists && previous.officeId === DIGITAL_OFFICE && previous.role === 'reader' && office.exists) return;
  const delegations = await tx.get(db.collection('approvalDelegations'));
  const user: AppUser = { ...previous, officeId: DIGITAL_OFFICE, role: 'reader', department: 'إدارة البوابة الرقمية لمنصة أبين' };
  if (!office.exists) tx.create(officeRef, { id: DIGITAL_OFFICE, nameAr: 'إدارة البوابة الرقمية لمنصة أبين', code: 'DIGITAL', kind: 'office', category: 'executive', createdAt: new Date().toISOString() });
  tx.set(configRef, { administratorUid: record.uid });
  tx.set(userRef, user);
  for (const delegation of delegations.docs) if ([delegation.data().delegateUid, delegation.data().managerUid].includes(record.uid)) tx.delete(delegation.ref);
  const audit = makeAuditEvent(DIGITAL_OFFICE, user, 'account_changed', user.uid, undefined,
    JSON.stringify({ reason: 'تخصيص إدارة مستقلة وحصر إدارة البوابة بصائل منير بناء على طلب مالك المنصة', before: previous, after: user }));
  tx.create(db.collection('auditEvents').doc(audit.id), audit);
});
await getAdminAuth().revokeRefreshTokens(record.uid);
await initializeRegistry();
console.log('Migrated administrator:', record.email, record.uid);
