import assert from 'node:assert/strict';
import { writeFile, readFile, readdir } from 'node:fs/promises';
import { getAdminAuth, getAdminFirestore, probeCloudServices } from '../server/firebaseAdmin.js';
const base = 'http://127.0.0.1:3006/api';
if (process.env.FIREBASE_PROJECT_ID !== 'demo-abyan-local') throw new Error('Local test only');
await probeCloudServices();
const db: FirebaseFirestore.Firestore = getAdminFirestore();
const auth = getAdminAuth();
const tokens = new Map<string, string>();
async function token(email: string) {
  if (tokens.has(email)) return tokens.get(email)!;
  const user = await auth.getUserByEmail(email);
  const custom = await auth.createCustomToken(user.uid);
  const response = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=local-test', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: custom, returnSecureToken: true }) });
  const result = await response.json(); assert.ok(response.ok, JSON.stringify(result)); tokens.set(email, result.idToken); return result.idToken as string;
}
let checks = 0;
async function request(email: string, path: string, expected = 200, method = 'GET', body?: unknown) {
  const response = await fetch(base + path, { method, headers: { Authorization: 'Bearer ' + await token(email), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await response.text(); assert.equal(response.status, expected, method + ' ' + path + ': ' + text); checks++;
  return response.headers.get('content-type')?.includes('application/json') ? JSON.parse(text) : text;
}
const admin = 'sael@2021.com', governor = 'governor.manager@abyan.example', health = 'health.manager@abyan.example';
const proofPath = '.backups/platform-test-proof.json';
const profile = (await request(admin, '/auth/me')).user;
assert.equal(profile.officeId, 'digital_portal'); assert.equal(profile.canManageAccounts, true); assert.equal(profile.canApprove, false);
assert.equal((await request(governor, '/auth/me')).user.canManageAccounts, false);
await request(governor, '/admin/accounts', 403); await request(governor, '/admin/offices', 403, 'PUT', {});
await request(governor, '/admin/accounts', 403, 'PUT', {}); await request(governor, '/admin/settings', 403, 'PUT', {});
await request(admin, '/admin/accounts', 400, 'PUT', { uid: profile.uid, officeId: 'health', role: 'manager', isActive: false, reason: 'اختبار حماية الحساب' });
await request(admin, '/approval-delegation', 403, 'PUT', {});
await request(admin, '/archive-retention', 403, 'PUT', {});
const snapshot = async (collection: string) => Object.fromEntries((await db.collection(collection).get()).docs.map(doc => [doc.id, doc.data()]));
// Compare each restored blob with the exact pre-migration backup bytes through the authorized download route.
for (const filename of await readdir('.backups/pre-platform-admin-20261113/storage_export/metadata')) {
  const metadata = JSON.parse(await readFile('.backups/pre-platform-admin-20261113/storage_export/metadata/' + filename, 'utf8'));
  const parts = metadata.name.split('/');
  const letterId = parts[1];
  const details = await request(admin, '/letters/' + letterId);
  const file = details.attachments.find((item: any) => item.storagePath === metadata.name);
  assert.ok(file, 'Restored attachment metadata missing');
  const response = await fetch(base + '/letters/' + letterId + '/attachments/' + file.id + '/download', { headers: { Authorization: 'Bearer ' + await token(admin) } });
  assert.equal(response.status, 200);
  const expected = await readFile('.backups/pre-platform-admin-20261113/storage_export/blobs/' + filename.replace(/\.json$/, ''));
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), expected);
  checks++;
}
let proof: any;
if (process.argv.includes('--verify-restart')) {
  proof = JSON.parse(await readFile(proofPath, 'utf8'));
} else {
  const baseline = { letters: await snapshot('letters'), cases: await snapshot('cases'), attachments: await snapshot('attachments') };
  const suffix = Date.now().toString(36).toUpperCase();
  const reason = 'اختبار إدارة البوابة الرقمية محلياً';
  const office = (await request(admin, '/admin/offices', 200, 'PUT', { nameAr: 'مكتب اختبار البوابة ' + suffix, code: 'QA-' + suffix, kind: 'office', reason })).office;
  const branch = (await request(admin, '/admin/offices', 200, 'PUT', { nameAr: 'فرع اختبار البوابة في زنجبار ' + suffix, code: 'BR-' + suffix, kind: 'branch', parentOfficeId: office.id, districtId: 'dir_zingibar', reason })).office;
  await request(admin, '/admin/offices', 409, 'PUT', { nameAr: 'رمز مكرر', code: office.code.toLowerCase(), reason });
  await request(admin, '/admin/offices', 409, 'PUT', { nameAr: 'فرع مكرر', code: 'DUP-' + suffix, kind: 'branch', parentOfficeId: office.id, districtId: 'dir_zingibar', reason });
  await request(admin, '/admin/offices', 400, 'PUT', { nameAr: 'فرع خاطئ', code: 'BAD-' + suffix, kind: 'branch', parentOfficeId: branch.id, districtId: 'dir_zingibar', reason });
  await request(admin, '/admin/offices', 200, 'PUT', { ...office, nameAr: office.nameAr + ' المعدل', reason });
  const branchEmail = 'qa.branch.' + suffix.toLowerCase() + '@abyan.example';
  const parentEmail = 'qa.parent.' + suffix.toLowerCase() + '@abyan.example';
  const impostorEmail = 'qa.digital.' + suffix.toLowerCase() + '@abyan.example';
  for (const [email, officeId] of [[branchEmail, branch.id], [parentEmail, office.id], [impostorEmail, 'digital_portal']]) {
    await request(admin, '/admin/accounts', 204, 'PUT', { email, displayName: 'حساب اختبار البوابة ' + email.split('@')[0], password: 'Local-QA-12345!', officeId, role: 'manager', isActive: true, reason });
  }
  await request(impostorEmail, '/admin/accounts', 403);
  assert.equal((await request(impostorEmail, '/auth/me')).user.canManageAccounts, false);
  const list = await (await fetch(base + '/demo/users-list')).json(); assert.ok(list.users.some((item: any) => item.email === branchEmail));
  const draft = (await request(branchEmail, '/letters', 201, 'POST', { title: 'اختبار فرع مستقل ' + suffix, body: 'مراسلة تجريبية للتحقق من الصلاحيات وحفظ البيانات', destinationOfficeId: 'health', priority: 'normal', confidentiality: 'normal' })).letter;
  const id = draft.id;
  await request(parentEmail, '/letters/' + id, 404); await request(health, '/letters/' + id, 404);
  await request(admin, '/letters/' + id);
  await request(admin, '/letters/' + id + '/approve', 403, 'POST');
  await request(admin, '/letters/' + id + '/send', 403, 'POST');
  await request(admin, '/letters/' + id + '/archive-governance', 403, 'POST', { action: 'hold' });
  await request(branchEmail, '/letters/' + id + '/submit', 200, 'POST');
  await request(branchEmail, '/letters/' + id + '/approve', 200, 'POST');
  await request(branchEmail, '/letters/' + id + '/send', 200, 'POST');
  await request(health, '/letters/' + id);
  await request(parentEmail, '/letters/' + id, 404);
  const settings = await request(admin, '/admin/settings');
  await request(admin, '/admin/settings', 204, 'PUT', { ...settings, reason });
  proof = { office, branch, branchEmail, parentEmail, id, baseline };
  await writeFile(proofPath, JSON.stringify(proof, null, 2));
}
const offices = (await request(admin, '/offices')).offices;
assert.ok(offices.some((item: any) => item.id === proof.branch.id && item.parentOfficeId === proof.office.id));
assert.ok((await request(admin, '/admin/accounts')).accounts.some((item: any) => item.email === proof.branchEmail));
assert.equal((await request(admin, '/letters/' + proof.id)).letter.status, 'sent');
await request(proof.parentEmail, '/letters/' + proof.id, 404);
const all = (await request(admin, '/letters?box=outbox&limit=500')).letters;
assert.ok(all.some((item: any) => item.id === proof.id));
const analytics = (await request(admin, '/analytics')).analytics;
assert.ok(analytics.totalLetters >= Object.keys(proof.baseline.letters).length + 1);
const events = (await request(admin, '/audit-events?limit=500')).events;
assert.ok(events.some((item: any) => item.action === 'office_changed' && item.performedByUid === profile.uid));
assert.ok(events.some((item: any) => item.officeId === proof.branch.id));
await request(admin, '/case-archive'); await request(admin, '/citizen/requests');
for (const [collection, documents] of Object.entries(proof.baseline)) {
  const current = await snapshot(collection);
  for (const [id, original] of Object.entries(documents as object)) assert.deepEqual(current[id], original, 'Existing data changed: ' + collection + '/' + id);
}
console.log(JSON.stringify({ passed: checks, restart: process.argv.includes('--verify-restart'), preserved: Object.fromEntries(Object.entries(proof.baseline).map(([key, values]) => [key, Object.keys(values as object).length])), branch: proof.branch.id }));
