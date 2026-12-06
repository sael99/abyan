import { postgres } from '../server/postgresServices.js';
import { DIGITAL_OFFICE, initializeRegistry, OFFICES } from '../server/officeRegistry.js';
import { probeCloudServices } from '../server/firebaseAdmin.js';
import type { AppUser } from '../server/types.js';

const mode = process.argv[2];
if (!postgres || (mode !== 'admin' && mode !== 'office-user')) {
  throw new Error('Configure PostgreSQL and specify admin or office-user.');
}

const chunks = [];
for await (const chunk of process.stdin) {
  chunks.push(String(chunk));
  if (chunks.join('').length > 4096) throw new Error('Input too large.');
}
const input = JSON.parse(chunks.join(''));
const { email, password, displayName, officeId, role } = input;
if (typeof email !== 'string' || email.length > 254 || !/^\S+@\S+\.\S+$/.test(email)
  || typeof password !== 'string' || password.length < 16 || password.length > 128
  || typeof displayName !== 'string' || !displayName.trim() || displayName.length > 120) {
  throw new Error('Invalid account configuration.');
}

try {
  await probeCloudServices();
  await initializeRegistry();
  if (mode === 'office-user' && (!OFFICES.some(office => office.id === officeId) || !['manager', 'clerk', 'reader'].includes(role))) {
    throw new Error('Invalid office or role.');
  }
  const db = postgres.documents;
  const config = db.doc('platform/administration');
  if (mode === 'admin' && (await config.get()).exists) throw new Error('The platform already has an administrator.');
  const { uid } = await postgres.auth.createUser({ email, password, disabled: true });
  const user: AppUser = {
    uid, email: email.trim().toLowerCase(), displayName: displayName.trim(), isActive: true,
    officeId: mode === 'admin' ? DIGITAL_OFFICE : officeId,
    role: mode === 'admin' ? 'reader' : role,
  };
  await db.runTransaction(async tx => {
    if (mode === 'admin') {
      const office = db.collection('offices').doc(DIGITAL_OFFICE);
      if (!(await tx.get(office)).exists) {
        tx.create(office, { id: DIGITAL_OFFICE, nameAr: 'إدارة البوابة الرقمية', code: 'DIGITAL', kind: 'office', category: 'executive' });
      }
      tx.create(config, { administratorUid: uid });
    }
    tx.create(db.collection('users').doc(uid), user);
  });
  await postgres.auth.updateUser(uid, { disabled: false });
  console.log('Account created:', user.email, user.role);
} finally {
  await postgres.documents.pool.end();
}
