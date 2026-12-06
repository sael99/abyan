import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { accountFile } from './account-file.ts';
import { memoryStore } from './store.ts';
import { recordsFile } from './records-file.ts';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { createApp } from './app.ts';
import { districts } from './model.ts';

test('تدفقات العمليات وعزل بيانات الغرف عبر HTTP', async context => {
  const directory = mkdtempSync(join(tmpdir(), 'abyan-account-test-'));
  const path = join(directory, 'accounts.json');
  const start = () => createApp(memoryStore(new Date(), accountFile(path), recordsFile(join(directory, 'records.json')))).listen(0, '127.0.0.1');
  let server = start();
  await once(server, 'listening');
  context.after(() => { server.close(); rmSync(directory, { recursive: true, force: true }); });
  const address = server.address();
  assert(address && typeof address !== 'string');
  let root = `http://127.0.0.1:${address.port}/api`;
  async function request(path: string, status: number, options: { token?: string; body?: object; key?: string } = {}) {
    const response = await fetch(root + path, {
      method: options.body ? 'POST' : 'GET',
      headers: {
        ...(options.token ? { Authorization: 'Bearer ' + options.token } : {}),
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.key ? { 'Idempotency-Key': options.key } : {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
    assert.equal(response.status, status, `${path}: ${await response.clone().text()}`);
    if (response.headers.get('Content-Type')?.includes('application/json')) return response.json();
    return response.text();
  }
  const login = async ([username, password]: string[]) =>
    (await request('/session', 201, { body: { username, password, role: 'approver' } })).token as string;
  await request('/accounts', 401);
  await request('/session', 400, { body: { account: 'approver' } });
  await request('/session', 401, { body: { username: 'approver', password: 'Demo-Report-41' } });
  const [officer, supervisor, coordinator, other, reviewer, approver] = await Promise.all(
    [
      ['officer', 'Demo-Report-41'], ['supervisor', 'Demo-Supervise-57'], ['coordinator', 'Demo-Coordinate-63'],
      ['other', 'Demo-SecondRoom-28'], ['reviewer', 'Demo-Review-72'], ['approver', 'Demo-Approve-86'],
    ].map(login));
  assert.equal((await request('/session', 200, { token: officer })).role, 'officer');
  assert.deepEqual((await request('/accounts', 200, { token: other })).map((user: { id: string }) => user.id), ['other', 'police-supervisor']);
  await request('/incidents', 401);
  const submission = { title: 'بلاغ اختبار', detail: 'نص داخلي فريد', district: districts[0] };
  const created = await request('/incidents', 201, { token: officer, body: submission, key: 'request-1' });
  const retried = await request('/incidents', 201, { token: officer, body: submission, key: 'request-1' });
  assert.equal(retried.ref, created.ref);
  const record = '/incidents/' + created.id;
  const action = (token: string, status: number, body: object) => request(record + '/actions', status, { token, body });
  await request(record, 404, { token: coordinator });
  await action(officer, 403, { action: 'refer', version: 1, note: 'ملخص', attachmentIds: [] });
  const [shared, privateFile] = created.attachments;
  await action(supervisor, 200, { action: 'refer', version: 1, note: 'ملخص للنشر', attachmentIds: [shared.id] });
  await action(officer, 409, { action: 'edit', version: 1, note: 'نسخة قديمة' });
  const referral = await request(record, 200, { token: coordinator });
  assert.equal(referral.ref, created.ref);
  assert.equal(referral.detail, 'ملخص للنشر');
  assert.deepEqual(referral.attachments, [shared]);
  assert.equal(referral.district, '');
  await request(record, 404, { token: other });
  const fileContents = await request(record + '/files/' + shared.id, 200, { token: coordinator });
  await request(record + '/files/' + shared.id, 404, { token: other });
  await request(record + '/files/' + privateFile.id, 404, { token: coordinator });
  assert.deepEqual(await request('/incidents?q=' + encodeURIComponent(submission.detail), 200, { token: coordinator }), []);
  assert.equal((await request('/tasks', 200, { token: coordinator })).length, 1);
  assert.equal((await request('/reports/weekly', 200, { token: coordinator })).total, 1);
  await action(coordinator, 200, { action: 'request', version: 2, note: 'أضف إفادة' });
  assert.deepEqual(await request('/tasks', 200, { token: coordinator }), []);
  await action(supervisor, 403, { action: 'close', version: 3, note: 'قبل الرد' });
  await action(officer, 400, { action: 'respond', version: 3, note: 'رد', attachmentIds: ['invalid'] });
  await request(record + '/files/' + privateFile.id, 404, { token: coordinator });
  await action(officer, 200, { action: 'respond', version: 3, note: 'تم إرفاق الإفادة في الملخص', attachmentIds: [privateFile.id] });
  assert.deepEqual((await request(record, 200, { token: coordinator })).attachments, [shared, privateFile]);
  await request(record + '/files/' + privateFile.id, 200, { token: coordinator });
  await request(record + '/files/' + privateFile.id, 404, { token: other });
  const closed = await action(supervisor, 200, { action: 'close', version: 4, note: 'اكتملت المعالجة' });
  assert.equal(closed.status, 'closed');
  assert.equal(closed.history.length, 5);
  assert.deepEqual(await request('/tasks', 200, { token: coordinator }), []);
  assert.equal((await request('/reports/weekly', 200, { token: coordinator })).closed, 1);

  const [circular] = await request('/circulars', 200, { token: coordinator });
  const circularAction = (token: string, status: number, body: object) =>
    request('/circulars/actions', status, { token, body: { id: circular.id, ...body } });
  await circularAction(coordinator, 204, { action: 'ack', version: 1 });
  await circularAction(supervisor, 204, { action: 'draft', version: 1, title: 'الإصدار الثاني', body: 'محتوى جديد', rooms: ['north', 'joint'] });
  await circularAction(coordinator, 404, { action: 'ack', version: 2 });
  await circularAction(supervisor, 204, { action: 'review', version: 2 });
  const due = new Date(Date.now() + 86_400_000).toISOString();
  const plans = [
    { room: 'north', assignee: 'officer', due, instruction: 'إعداد محضر التسليم' },
    { room: 'joint', assignee: 'coordinator', due, instruction: 'مراجعة المحضر' },
  ];
  await circularAction(supervisor, 400, { action: 'approve', version: 2, assignments: [plans[0], plans[0]] });
  await circularAction(supervisor, 400, { action: 'approve', version: 2, assignments: [{ ...plans[0], assignee: 'other' }] });
  await circularAction(supervisor, 204, { action: 'approve', version: 2, assignments: plans });
  assert.deepEqual(await request('/assignments', 200, { token: officer }), []);
  await circularAction(supervisor, 204, { action: 'publish', version: 2 });
  await circularAction(supervisor, 409, { action: 'publish', version: 2 });
  const listAssignments = (token: string) => request('/assignments', 200, { token });
  const [northTask] = await listAssignments(officer);
  const [jointTask] = await listAssignments(coordinator);
  assert.equal(northTask.circularId, circular.id);
  assert.equal(northTask.circularVersion, 2);
  assert.equal(northTask.due, due);
  assert.equal(jointTask.assignee, 'coordinator');
  assert.equal((await listAssignments(supervisor)).length, 2);
  assert.deepEqual(await listAssignments(other), []);
  const changeTask = (token: string, status: number, body: object) =>
    request('/assignments/' + jointTask.id + '/actions', status, { token, body });
  await changeTask(officer, 404, { action: 'submit', revision: 1, note: 'اختبار العزل' });
  await changeTask(coordinator, 409, { action: 'approve', revision: 1 });
  await changeTask(coordinator, 204, { action: 'submit', revision: 1, note: 'محضر أولي' });
  await changeTask(supervisor, 409, { action: 'approve', revision: 1 });
  await changeTask(supervisor, 204, { action: 'return', revision: 2, note: 'أضف رقم المحضر' });
  await changeTask(coordinator, 204, { action: 'submit', revision: 3, note: 'محضر رقم 20' });
  const reviewGrant = await request('/delegations', 201, { token: supervisor, body: {
    delegate: 'officer', scope: 'assignment-review', starts: new Date(Date.now() - 1000).toISOString(), ends: due,
  } });
  await changeTask(officer, 204, { action: 'approve', revision: 4 });
  assert.equal((await listAssignments(coordinator))[0].history.at(-1).delegationId, reviewGrant.id);
  await request('/delegations/' + reviewGrant.id + '/revoke', 204, { token: supervisor, body: {} });
  assert.equal((await listAssignments(coordinator))[0].state, 'closed');
  let versions = await request('/circulars', 200, { token: coordinator });
  assert.deepEqual(versions.map((item: { acknowledged: boolean }) => item.acknowledged), [false, true]);
  assert.deepEqual(await request('/circulars', 200, { token: other }), []);

  const permitAction = (token: string, status: number, body: object) => request('/permits/actions', status, { token, body });
  await permitAction(officer, 204, { action: 'submit', subject: 'زيارة تجريبية', expires: new Date(Date.now() + 86_400_000).toISOString() });
  const [permit] = await request('/permits', 200, { token: reviewer });
  const verify = '/verify/' + permit.token;
  await request(verify, 404);
  await permitAction(approver, 403, { action: 'issue', id: permit.id });
  await permitAction(reviewer, 204, { action: 'review', id: permit.id });
  await permitAction(reviewer, 403, { action: 'issue', id: permit.id });
  await permitAction(approver, 204, { action: 'issue', id: permit.id });
  assert.deepEqual(await request(verify, 200), { status: 'ساري', expires: permit.expires });
  await permitAction(approver, 204, { action: 'revoke', id: permit.id, note: 'إلغاء تجريبي' });
  assert.deepEqual(await request(verify, 200), { status: 'ملغى', expires: permit.expires });

  await request('/handovers', 201, { token: officer, body: { to: 'supervisor', note: 'مهام المناوبة' } });
  const [handover] = await request('/handovers', 200, { token: supervisor });
  assert(handover.items.length > 0);
  assert.deepEqual(handover.assignments, [{ id: northTask.id, title: northTask.title, due,
    assigneeName: northTask.assigneeName, state: 'open' }]);
  const accept = '/handovers/' + handover.id + '/accept';
  await request(accept, 404, { token: other, body: {} });
  await request(accept, 409, { token: supervisor, body: {} });
  const handoverItem = '/handovers/' + handover.id + '/item';
  const clarify = '/handovers/' + handover.id + '/clarify';
  const key = 'assignment:' + northTask.id;
  await request(handoverItem, 404, { token: officer, body: { key, received: true } });
  await request(handoverItem, 409, { token: supervisor, body: { key: 'assignment:unknown', received: true } });
  await request(handoverItem, 204, { token: supervisor, body: { key, received: false, note: 'أين المرجع؟' } });
  await request(clarify, 404, { token: other, body: { key, note: 'غير مخول' } });
  await request(clarify, 204, { token: officer, body: { key, note: 'في سجل المخاطبات' } });
  for (const itemKey of [key, ...handover.items.map(({ ref }: { ref: string }) => 'incident:' + ref)]) {
    await request(handoverItem, 204, { token: supervisor, body: { key: itemKey, received: true } });
  }
  await request(accept, 204, { token: supervisor, body: {} });
  const [accepted] = await request('/handovers', 200, { token: officer });
  assert(accepted.acceptedAt);
  assert.equal(accepted.responses[key].clarification.note, 'في سجل المخاطبات');
  const map = await request('/map', 200, { token: other });
  assert.equal(map.type, 'FeatureCollection');
  assert.equal(map.features[0].properties.count, 0);
  const point = { name: 'نقطة اختبار', points: [[13.5, 45.5]], color: '#ff6600' };
  const sharedMark = await request('/map-marks', 201, { token: supervisor,
    body: { ...point, audience: { kind: 'account', id: 'coordinator' } } });
  await request('/map-marks', 403, { token: officer,
    body: { ...point, audience: { kind: 'room', id: 'south' } } });
  const area = await request('/map-marks', 201, { token: officer,
    body: { ...point, name: 'منطقة اختبار', points: [[13.5, 45.5], [13.6, 45.5], [13.5, 45.6]], audience: { kind: 'room', id: 'north' } } });
  assert.deepEqual(await request('/map-marks', 200, { token: coordinator }), [sharedMark]);
  assert.deepEqual(await request('/map-marks', 200, { token: other }), []);
  assert.deepEqual(await request('/map-marks', 200, { token: officer }), [area]);
  const denied = await fetch(root + '/map-marks/' + sharedMark.id, {
    method: 'DELETE', headers: { Authorization: 'Bearer ' + coordinator },
  });
  assert.equal(denied.status, 404);
  const admin = await login(['admin', 'Demo-Admin-94']);
  const before = new Date(Date.now() - 60_000).toISOString();
  const after = new Date(Date.now() + 172_800_000).toISOString();
  const delegation = { delegate: 'officer', scope: 'assignment-review', starts: before, ends: after };
  await request('/delegations', 403, { token: officer, body: delegation });
  await request('/delegations', 400, { token: supervisor, body: { ...delegation, delegate: 'other' } });
  await request('/delegations', 400, { token: supervisor, body: { ...delegation, starts: '2020-01-01', ends: '2020-01-02' } });
  const scheduled = await request('/delegations', 201, { token: supervisor, body: { ...delegation, starts: due } });
  assert.equal((await listAssignments(officer)).length, 1);
  await request('/delegations/' + scheduled.id + '/revoke', 204, { token: supervisor, body: {} });
  const grant = await request('/delegations', 201, { token: supervisor, body: delegation });
  assert.equal((await listAssignments(officer)).length, 2);
  assert.equal((await request('/delegations', 200, { token: other })).items.length, 0);
  await request('/delegations/' + grant.id + '/revoke', 204, { token: supervisor, body: {} });
  assert.equal((await listAssignments(officer)).length, 1);
  const circularGrant = await request('/delegations', 201, { token: supervisor, body: { ...delegation, scope: 'circular-approval' } });
  await circularAction(supervisor, 204, { action: 'draft', version: 2, title: 'نسخة للاعتماد بالإنابة', body: 'مسودة خاصة', rooms: ['north'] });
  await circularAction(supervisor, 204, { action: 'review', version: 3 });
  assert.equal((await request('/circulars', 200, { token: officer }))[0].delegatedApproval, true);
  await circularAction(officer, 403, { action: 'publish', version: 3 });
  await circularAction(officer, 204, { action: 'approve', version: 3 });
  assert.equal((await request('/circulars', 200, { token: supervisor }))[0].approval.delegationId, circularGrant.id);
  versions = await request('/circulars', 200, { token: coordinator });

  const incoming = { direction: 'incoming', number: 'AB-001', party: 'جهة اختبار', subject: 'طلب رد', date: before, replyDue: after,
    link: { type: 'incident', id: created.id } };
  await request('/letters', 404, { token: other, body: incoming });
  const letter = await request('/letters', 201, { token: officer, body: incoming });
  assert.equal(letter.link.ref, created.ref);
  await request('/letters', 409, { token: officer, body: incoming });
  const reply = { ...incoming, direction: 'outgoing', number: 'AB-002', replyTo: letter.id, link: undefined };
  await request('/letters', 404, { token: other, body: reply });
  await request('/letters', 201, { token: officer, body: reply });
  await request('/letters/' + letter.id + '/delivery', 403, { token: officer, body: { proof: 'استلام' } });
  await request('/letters/' + letter.id + '/delivery', 204, { token: supervisor, body: { proof: 'استلام 200' } });
  assert.deepEqual((await request('/letters', 200, { token: other })).items, []);
  assert.equal((await request('/letters', 200, { token: reviewer })).items.find(({ id }: { id: string }) => id === letter.id).link, undefined);

  const extension = { assignmentId: northTask.id, proposedDue: after, reason: 'بانتظار الرد' };
  await request('/exceptions', 404, { token: coordinator, body: extension });
  const exception = await request('/exceptions', 201, { token: officer, body: extension });
  await request('/exceptions', 409, { token: officer, body: extension });
  await request('/exceptions/' + exception.id + '/decision', 403, { token: officer, body: { approved: true, note: 'سبب القرار' } });
  await request('/exceptions/' + exception.id + '/decision', 204, { token: supervisor, body: { approved: true, note: 'اعتماد مهلة الرد' } });
  assert.equal((await listAssignments(officer))[0].due, after);
  assert.deepEqual(await request('/exceptions', 200, { token: other }), []);

  const keepReview = { kind: 'membership', targetId: 'officer', keep: true, nextReview: after, note: 'تبقى صالحة' };
  await request('/access-reviews', 403, { token: officer });
  await request('/access-reviews', 404, { token: supervisor, body: { ...keepReview, targetId: 'other' } });
  const kept = await request('/access-reviews', 201, { token: supervisor, body: keepReview });
  assert.equal(kept.nextReview, after);
  const review = await request('/access-reviews', 201, { token: supervisor,
    body: { kind: 'delegation', targetId: circularGrant.id, keep: false, note: 'طلبات السحب' } });
  await request('/admin/access-reviews', 403, { token: supervisor });
  await request('/admin/access-reviews/' + review.id + '/resolve', 204, { token: admin, body: { note: 'أحيل طلب السحب للمشرف' } });
  assert.equal((await request('/access-reviews', 200, { token: supervisor })).items[0].resolution.note, 'أحيل طلب السحب للمشرف');
  await request('/admin/units', 403, { token: officer, body: { name: 'لواء', kind: 'brigade', parent: 'abyan-axis' } });
  await request('/admin/units', 400, { token: admin, body: { name: 'لواء', kind: 'brigade', parent: 'south' } });
  const brigade = await request('/admin/units', 201, { token: admin, body: { name: 'لواء التجربة', kind: 'brigade', parent: 'abyan-axis' } });
  const subunit = await request('/admin/units', 201, { token: admin, body: { name: 'وحدة التجربة', kind: 'unit', parent: brigade.id } });
  const department = await request('/admin/units', 201, { token: admin, body: { name: 'قسم شرطة تجريبي', kind: 'department', parent: 'south' } });
  const unitUser = { username: 'unit-staff', password: 'Unit-Staff-123', name: 'موظف الوحدة', role: 'officer', room: subunit.id };
  await request('/admin/users', 400, { token: admin, body: { ...unitUser, agency: 'south' } });
  await request('/admin/users', 201, { token: admin, body: { ...unitUser, agency: 'abyan-axis' } });
  const unitToken = await login([unitUser.username, unitUser.password]);
  await request(record, 404, { token: unitToken });
  const unitIncident = await request('/incidents', 201, { token: unitToken, body: submission, key: 'unit-first' });
  await request('/incidents/' + unitIncident.id, 404, { token: officer });
  const newUser = { username: 'new-officer', password: 'Local-Test-987', name: 'موظف جديد', room: 'north', role: 'officer' };
  await request('/admin/users', 403, { token: officer, body: newUser });
  await request('/admin/users', 400, { token: admin, body: { ...newUser, role: 'admin' } });
  const added = await request('/admin/users', 201, { token: admin, body: newUser });
  assert.equal(added.id, newUser.username);
  assert.equal(added.password, undefined);
  await request('/admin/users', 409, { token: admin, body: newUser });
  await request('/incidents', 403, { token: admin });
  const createdToken = await login([newUser.username, newUser.password]);
  await request(record, 200, { token: createdToken });
  const edited = await fetch(root + '/admin/users/' + added.id, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer ' + admin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'مراجع جديد', room: 'south', role: 'reviewer' }),
  });
  assert.equal(edited.status, 200);
  assert.equal((await request('/session', 200, { token: createdToken })).role, 'reviewer');
  await request(record, 404, { token: createdToken });
  assert(!readFileSync(path, 'utf8').includes(newUser.password));
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  server = start();
  await once(server, 'listening');
  const restarted = server.address();
  assert(restarted && typeof restarted !== 'string');
  root = 'http://127.0.0.1:' + restarted.port + '/api';
  await request('/session', 401, { token: createdToken });
  const restoredToken = await login([newUser.username, newUser.password]);
  const restored = await request('/session', 200, { token: restoredToken });
  assert.equal(restored.role, 'reviewer');
  assert.equal(restored.room, 'south');
  assert.equal(restored.name, 'مراجع جديد');
  assert.deepEqual(await request('/incidents', 200, { token: restoredToken }), []);
  const reopenedCoordinator = await login(['coordinator', 'Demo-Coordinate-63']);
  const restoredIncident = await request(record, 200, { token: reopenedCoordinator });
  assert.equal(restoredIncident.status, 'closed');
  assert.equal(restoredIncident.ref, created.ref);
  assert.equal(await request(record + '/files/' + shared.id, 200, { token: reopenedCoordinator }), fileContents);
  await request(record + '/files/' + privateFile.id, 200, { token: reopenedCoordinator });
  assert.deepEqual(await request('/circulars', 200, { token: reopenedCoordinator }), versions);
  const [restoredTask] = await listAssignments(reopenedCoordinator);
  assert.equal(restoredTask.id, jointTask.id);
  assert.equal(restoredTask.state, 'closed');
  assert.equal(restoredTask.evidence, 'محضر رقم 20');
  assert.equal(restoredTask.history.length, 5);
  assert.deepEqual(await request(verify, 200), { status: 'ملغى', expires: permit.expires });
  const reopenedOfficer = await login(['officer', 'Demo-Report-41']);
  assert.equal((await request('/letters', 200, { token: reopenedOfficer })).items[1].delivery.proof, 'استلام 200');
  assert.equal((await request('/exceptions', 200, { token: reopenedOfficer }))[0].result.approved, true);
  assert.equal((await request('/delegations', 200, { token: reopenedOfficer })).items[0].id, circularGrant.id);
  const repeat = await request('/incidents', 201, { token: reopenedOfficer, body: submission, key: 'request-1' });
  assert.equal(repeat.id, created.id);
  const next = await request('/incidents', 201, { token: reopenedOfficer, body: submission, key: 'request-2' });
  assert.notEqual(next.ref, created.ref);
  assert.equal((await request('/handovers', 200, { token: reopenedOfficer }))[0].acceptedAt, accepted.acceptedAt);
  assert.deepEqual(await request('/map-marks', 200, { token: reopenedCoordinator }), [sharedMark]);
  assert.deepEqual(await request('/map-marks', 200, { token: reopenedOfficer }), [area]);
  const restoredUnitToken = await login([unitUser.username, unitUser.password]);
  assert.deepEqual(await request('/organization', 200, { token: restoredUnitToken }), [brigade, subunit, department]);
  assert.equal((await request('/session', 200, { token: restoredUnitToken })).room, subunit.id);
  await request('/incidents/' + unitIncident.id, 200, { token: restoredUnitToken });
  for (const [employee, manager, room, passwordPart] of [
    ['other', 'police-supervisor', 'south', 'Police'],
    ['state-officer', 'state-supervisor', 'state-security', 'State'],
    ['national-officer', 'national-supervisor', 'national-security', 'National'],
    ['special-officer', 'special-supervisor', 'special-security', 'Special'],
    ['rescue-officer', 'rescue-supervisor', 'rescue-police', 'Rescue'],
    ['axis-officer', 'axis-supervisor', 'abyan-axis', 'Axis'],
  ]) {
    const staffToken = await login([employee, employee === 'other' ? 'Demo-SecondRoom-28' : 'Demo-' + passwordPart + '-Officer']);
    const managerToken = await login([manager, 'Demo-' + passwordPart + '-Supervisor']);
    const item = await request('/incidents', 201, { token: staffToken, body: submission, key: 'agency-test' });
    assert.equal(item.owner, room);
    const path = '/incidents/' + item.id;
    const action = { action: 'refer', version: item.version, note: 'ملخص للغرفة المشتركة', attachmentIds: [] };
    await request(path, 404, { token: reopenedCoordinator });
    await request(path + '/actions', 403, { token: staffToken, body: action });
    await request(path + '/actions', 200, { token: managerToken, body: action });
    assert.equal((await request(path, 200, { token: reopenedCoordinator })).ref, item.ref);
  }
});








