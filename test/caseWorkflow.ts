import assert from 'node:assert/strict';
import { mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { execFile, fork, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

const emulatorProject = 'demo-abyan-case';
const restoreOnly = process.argv.includes('--verify-restore');
const withEmulators = restoreOnly || process.argv.includes('--emulators');

interface RestoreProof {
  password: string;
  referenceNumber: string;
  closedAt: string;
  finalId: string;
  selectedId: string;
  privateId: string;
  expectedBytes: string;
  paperId?: string;
  paperSearch?: string;
}

function requireEmulators() {
  for (const name of ['FIREBASE_AUTH_EMULATOR_HOST', 'FIRESTORE_EMULATOR_HOST', 'FIREBASE_STORAGE_EMULATOR_HOST']) {
    const host = process.env[name];
    assert.ok(host, name + ' is required. Start the Firebase Emulator Suite first.');
    assert.match(host, /^(127\.0\.0\.1|localhost):[0-9]+$/, name + ' must point to a local emulator');
  }
  process.env.FIREBASE_PROJECT_ID = emulatorProject;
  process.env.FIRESTORE_DATABASE_ID = '(default)';
  process.env.FIREBASE_STORAGE_BUCKET = emulatorProject + '.appspot.com';
  process.env.STORAGE_EMULATOR_HOST = 'http://' + process.env.FIREBASE_STORAGE_EMULATOR_HOST;
}

async function runWorker() {
  requireEmulators();
  const { probeCloudServices } = await import('../server/firebaseAdmin.js');
  assert.deepEqual(await probeCloudServices(), { firestore: true, storage: true, auth: true });
  if (process.env.ABYAN_CASE_WORKER === 'seed') {
    const { runDemoSeed } = await import('../server/seed.js');
    await runDemoSeed();
  }
  const { app } = await import('../server/app.js');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  process.send?.((server.address() as AddressInfo).port);
}

async function testWorkflow() {
  if (withEmulators) requireEmulators();
  const originalDir = process.cwd();
  const runtimeDir = await mkdtemp(join(tmpdir(), 'abyan-case-test-'));
  let server: Server | undefined;
  let worker: ChildProcess | undefined;
  let base = '';
  let runtime = runtimeDir;
  process.env.ABYAN_DEMO_MODE = withEmulators ? 'false' : 'true';
  process.env.NODE_ENV = 'test';
  process.chdir(runtimeDir);
  async function startWorker(phase: 'seed' | 'restart') {
    runtime = await mkdtemp(join(runtimeDir, 'server-'));
    worker = fork(fileURLToPath(import.meta.url), [], {
      cwd: runtime,
      execArgv: ['--import', import.meta.resolve('tsx')],
      env: { ...process.env, ABYAN_CASE_WORKER: phase },
    });
    const port = await Promise.race([
      once(worker, 'message', { signal: AbortSignal.timeout(45_000) }).then(([port]) => port),
      once(worker, 'exit').then(([code]) => { throw new Error('Application worker exited with status ' + code); }),
    ]);
    base = 'http://127.0.0.1:' + port;
  }

  async function stopWorker() {
    if (!worker || worker.exitCode !== null || worker.signalCode !== null) return;
    const exit = once(worker, 'exit');
    worker.kill();
    await exit;
  }

  const tokens = new Map<string, string>();
  let credentials: Record<string, string> = {};
  const proofPath = process.env.ABYAN_RESTORE_PROOF;
  const proof: RestoreProof | undefined = restoreOnly
    ? JSON.parse(await readFile(proofPath!, 'utf8')) : undefined;
  try {
    if (withEmulators) {
      await startWorker(restoreOnly ? 'restart' : 'seed');
      credentials = proof ? { 'health.clerk@abyan.example': proof.password }
        : JSON.parse(await readFile(join(runtime, '.demo-credentials.json'), 'utf8'));
      const authUrl = 'http://' + process.env.FIREBASE_AUTH_EMULATOR_HOST
        + '/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-abyan-case';
      for (const actor of (restoreOnly ? ['health.clerk'] : ['health.clerk', 'health.manager', 'governor.clerk', 'governor.manager', 'govfinance.clerk', 'govfinance.manager', 'finance.manager', 'edu.clerk', 'edu.manager', 'planning.clerk', 'planning.manager'])) {
        const email = actor + '@abyan.example';
        const response = await fetch(authUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password: credentials[email], returnSecureToken: true }),
        });
        const result = await response.json();
        assert.ok(response.ok && result.idToken, 'Emulator sign-in failed for ' + actor + ': ' + result.error?.message);
        tokens.set(actor, result.idToken);
      }
    } else {
      const { app } = await import('../server/app.js');
      const { runDemoSeed } = await import('../server/seed.js');
      await runDemoSeed({ localOnly: true });
      server = app.listen(0, '127.0.0.1');
      await once(server, 'listening');
      base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
    }

    const health = 'health.clerk';
    const governor = 'governor.clerk';
    const treasury = 'govfinance.clerk';

    async function request(actor: string, path: string, status: number, method = 'GET', body?: unknown) {
      const token = withEmulators ? tokens.get(actor) : `demo-token-${actor}@abyan.example`;
      assert.ok(token);
      const headers = new Headers({ Authorization: 'Bearer ' + token });
      const isForm = body instanceof FormData;
      if (body !== undefined && !isForm) headers.set('Content-Type', 'application/json');
      const response = await fetch(base + '/api' + path, {
        method, headers, body: isForm ? body : body === undefined ? undefined : JSON.stringify(body),
      });
      if (response.status !== status) {
        assert.fail(`${actor} ${method} ${path}: expected ${status}, received ${response.status}: ${await response.text()}`);
      }
      if (response.headers.get('content-type')?.includes('application/json')) return response.json();
      return Buffer.from(await response.arrayBuffer());
    }

    const ocr = withEmulators && process.env.ABYAN_OCR_ENABLED === 'true';
    const scanFixtures = ocr ? await import('./scanFixtures.js') : undefined;
    const route = (id: string) => `/letters/${id}`;
    if (proof) {
      const archive = (await request(health, '/case-archive', 200)).cases;
      const entry = archive.find((item: { referenceNumber: string }) => item.referenceNumber === proof.referenceNumber);
      assert.equal(entry?.closedAt, proof.closedAt);
      const restored = await request(health, route(proof.finalId), 200);
      assert.equal(restored.caseView.corrections[0].text, 'تصحيح للرد الرسمي');
      assert.ok(restored.caseView.archiveVersions.some((version: { id: string }) => version.id === proof.finalId));
      assert.ok(entry.documents.some((document: { id: string }) => document.id === proof.finalId));
      const selected = await request(health, route(proof.finalId) + '/attachments/' + proof.selectedId + '/download', 200);
      assert.equal(selected.toString(), proof.expectedBytes);
      await request(health, route(proof.finalId) + '/attachments/' + proof.privateId + '/download', 404);
      if (proof.paperId && proof.paperSearch) {
        const indexed = (await request(health, '/case-archive?search=' + encodeURIComponent(proof.paperSearch), 200)).cases;
        assert.ok(indexed.some((entry: { id: string; ocrMatch?: unknown }) => entry.id === proof.paperId && entry.ocrMatch));
      }
      console.log('✓ Restored Firebase export: closed case, final reply, selected attachment bytes and access restrictions.');
      return;
    }

    if (withEmulators) {
      async function citizenPublic(path: string, body: unknown, status: number) {
        const response = await fetch(base + '/api/citizen/' + path, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
        });
        const payload = await response.json();
        assert.equal(response.status, status, JSON.stringify(payload));
        assert.equal(response.headers.get('cache-control'), 'no-store');
        return payload;
      }
      const complaint = await citizenPublic('submit', {
        kind: 'complaint', subject: 'شكوى تجريبية', details: 'تفاصيل الشكوى', phone: '٧٧١٢٣٤٥٦٧',
      }, 201);
      const suggestion = await citizenPublic('submit', {
        kind: 'suggestion', subject: 'مقترح تجريبي', details: 'تفاصيل المقترح', phone: '771234568',
      }, 201);
      const citizenPath = (reference: string) => '/citizen/requests/' + reference;
      const complaintPath = citizenPath(complaint.reference);
      const suggestionPath = citizenPath(suggestion.reference);
      const manager = 'governor.manager';
      const citizenAction = (actor: string, path: string, action: string, revision: number,
        result = 204, fields: Record<string, string> = {}) =>
        request(actor, path + '/actions', result, 'POST', { action, revision, ...fields });

      assert.equal((await fetch(base + '/api/citizen/requests')).status, 401);
      assert.match(complaint.reference, /^[0-9]{6}$/);
      assert.match(suggestion.reference, /^[0-9]{6}$/);
      assert.deepEqual(Object.keys(complaint), ['reference']);
      complaint.phone = '+967 771 234 567';
      suggestion.phone = '771234568';
      const received = await citizenPublic('track', complaint, 200);
      assert.deepEqual(Object.keys(received).sort(), ['createdAt', 'reference', 'reply', 'status', 'updatedAt']);
      assert.equal(received.status, 'received');
      const wrong = await citizenPublic('track', { ...complaint, phone: suggestion.phone }, 404);
      assert.deepEqual(wrong, await citizenPublic('track', {
        ...complaint, reference: '000000',
      }, 404));
      await request('health.manager', complaintPath, 404);
      const queue = await request(governor, '/citizen/requests?kind=complaint&status=received', 200);
      assert.ok(queue.items.some((item: { reference: string }) => item.reference === complaint.reference));
      assert.equal(Object.hasOwn(queue.items[0], 'trackingHash'), false);

      await citizenAction(manager, complaintPath, 'refer', 0, 204, { officeId: 'health' });
      await request('finance.manager', complaintPath, 404);
      assert.deepEqual((await request('finance.manager', '/citizen/requests', 200)).items, []);
      assert.equal((await request(health, complaintPath, 200)).request.stage, 'referred');
      assert.equal((await citizenPublic('track', complaint, 200)).status, 'processing');
      await citizenAction('health.manager', complaintPath, 'close', 1, 403, { text: 'غير مصرح' });
      await citizenAction(health, complaintPath, 'advise', 1, 403, { text: 'غير مصرح' });
      await citizenAction('health.manager', complaintPath, 'advise', 1, 204, { text: 'إفادة داخلية' });
      await citizenAction(manager, complaintPath, 'return', 2, 204, { text: 'ملاحظة داخلية' });
      await citizenAction('health.manager', complaintPath, 'advise', 2, 409, { text: 'نسخة قديمة' });
      await citizenAction('health.manager', complaintPath, 'advise', 3, 204, { text: 'إفادة مستكملة' });
      await citizenAction(manager, complaintPath, 'close', 4, 204, { text: 'الرد المنشور على الشكوى' });
      const closed = await citizenPublic('track', complaint, 200);
      assert.deepEqual({ ...closed, updatedAt: received.updatedAt }, { ...received, status: 'closed', reply: 'الرد المنشور على الشكوى' });
      const detail = await request(governor, complaintPath, 200);
      assert.deepEqual(detail.events.map((event: { action: string }) => event.action), ['refer', 'advise', 'return', 'advise', 'close']);
      assert.ok(detail.events.every((event: { actorId: string; at: string }) => event.actorId && Number.isFinite(Date.parse(event.at))));

      await citizenAction(manager, suggestionPath, 'start', 0);
      await citizenAction(governor, suggestionPath, 'close', 1, 403, { text: 'غير مصرح' });
      await citizenAction(manager, suggestionPath, 'request_citizen', 1, 204, { text: 'أضف الموقع' });
      const waiting = await citizenPublic('track', suggestion, 200);
      assert.equal(waiting.status, 'awaiting_citizen');
      assert.equal(waiting.supplementRequest, 'أضف الموقع');
      await citizenPublic('supplement', { ...suggestion, text: 'زنجبار' }, 200);
      await citizenPublic('supplement', { ...suggestion, text: 'مكرر' }, 409);
      await citizenAction(manager, suggestionPath, 'close', 3, 409, { text: 'إغلاق مباشر' });
      await citizenAction(manager, suggestionPath, 'proposal', 3, 204, { proposalState: 'rejected', text: 'الرد على المقترح' });
      assert.equal((await citizenPublic('track', suggestion, 200)).reply, 'الرد على المقترح');
      for (let i = 0; i < 6; i++) {
        await citizenPublic('submit', { kind: 'other' }, 400);
      }
      await citizenPublic('submit', { kind: 'other' }, 429);
      console.log('✓ Citizen complaint and suggestion, office isolation, internal opinions and public reply.');
    }

    async function checkApprovalGuard(id: string, sender: string) {
      if (withEmulators) return;
      const { localLettersMap } = await import('../server/lettersService.js');
      const original = localLettersMap.get(id)!;
      const signature = original.digitalSignature!;
      const variants = [
        { digitalSignature: undefined },
        ...[
          { algorithm: 'legacy' }, { signatureHash: '' }, { signatureHash: 'ABY-SIG-' + '0'.repeat(64) },
          { signedByUid: '' }, { signedByUid: 'different' }, { signedAt: '2020-01-01T00:00:00Z' },
          { officeId: undefined },
        ].map(fields => ({ digitalSignature: { ...signature, ...fields } })),
        { body: original.body + ' changed' },
      ];
      try {
        for (const change of variants) {
          localLettersMap.set(id, { ...structuredClone(original), ...change });
          await request(sender, route(id) + '/send', 409, 'POST');
          assert.equal(localLettersMap.get(id)?.status, 'approved');
          assert.equal(localLettersMap.get(id)?.sentAt, undefined);
        }
      } finally {
        localLettersMap.set(id, original);
      }
      console.log('Approval guard passed', variants.length, 'rejections for', sender);
    }

    async function approve(id: string, clerk: string, manager: string) {
      await request(clerk, route(id) + '/submit', 200, 'POST');
      await request(manager, route(id) + '/approve', 200, 'POST');
    }
    async function upload(id: string, name: string, content: string | Buffer, mime = 'application/pdf') {
      const form = new FormData();
      form.append('file', new Blob([typeof content === 'string' ? content : new Uint8Array(content)], { type: mime }), name);
      return (await request(treasury, route(id) + '/attachments', 201, 'POST', form)).attachment;
    }

    const { user: delegate } = await request('edu.clerk', '/auth/me', 200);
    const { user: otherOffice } = await request('planning.clerk', '/auth/me', 200);
    const expiresAt = new Date(Date.now() + 86_400_000).toISOString();
    await request('edu.manager', '/approval-delegation', 400, 'PUT', { delegateUid: otherOffice.uid, expiresAt });
    await request('edu.manager', '/approval-delegation', 204, 'PUT', { delegateUid: delegate.uid, expiresAt });
    assert.equal((await request('edu.clerk', '/auth/me', 200)).user.canApprove, true);
    const { letter: delegated } = await request('edu.clerk', '/letters', 201, 'POST', {
      destinationOfficeId: 'finance', title: 'اختبار تفويض الاعتماد', body: 'اعتماد المفوّض ضمن المكتب.',
    });
    await request('edu.clerk', route(delegated.id) + '/submit', 200, 'POST');
    const delegatedApproval = await request('edu.clerk', route(delegated.id) + '/approve', 200, 'POST');
    assert.equal(delegatedApproval.letter.digitalSignature.signedByRole, 'مفوّض بالاعتماد');
    await request('edu.manager', '/approval-delegation', 204, 'PUT', { delegateUid: null });
    assert.equal((await request('edu.clerk', '/auth/me', 200)).user.canApprove, false);
    await request('edu.manager', '/archive-retention', 403, 'PUT', { policy: { normal: 30 } });
    await request('governor.manager', '/archive-retention', 204, 'PUT', { policy: { normal: 30 } });

    const { letter: ordinary } = await request('edu.clerk', '/letters', 201, 'POST', {
      destinationOfficeId: 'finance', title: 'اختبار مراسلة التربية إلى المالية', body: 'اختبار حفظ الاعتماد والإرسال.',
    });
    await request('edu.clerk', route(ordinary.id) + '/submit', 200, 'POST');
    await request('edu.manager', route(ordinary.id) + '/return', 200, 'POST', { note: 'ملاحظة تجريبية' });
    await approve(ordinary.id, 'edu.clerk', 'edu.manager');
    const approvedOrdinary = (await request('edu.manager', route(ordinary.id), 200)).letter;
    assert.equal(approvedOrdinary.status, 'approved');
    assert.equal(approvedOrdinary.returnNote, undefined);
    await request('finance.manager', route(ordinary.id), 404);
    if (!withEmulators) await request('edu.clerk2', route(ordinary.id) + '/send', 403, 'POST');
    assert.match(approvedOrdinary.digitalSignature.signatureHash, /^ABY-SIG-[A-F0-9]{64}$/);
    await checkApprovalGuard(ordinary.id, 'edu.manager');
    await request('edu.manager', route(ordinary.id) + '/send', 200, 'POST');
    assert.equal((await request('finance.manager', route(ordinary.id), 200)).letter.status, 'sent');
    const financeInbox = await request('finance.manager', '/letters?box=inbox', 200);
    assert.ok(financeInbox.letters.some((letter: { id: string }) => letter.id === ordinary.id));

    const { letter: initial } = await request(health, '/letters', 201, 'POST', {
      destinationOfficeId: 'governor_office', title: 'طلب دعم صحي', body: 'طلب دراسة الاعتماد المالي.',
    });
    await request(governor, route(initial.id), 404);
    await approve(initial.id, health, 'health.manager');
    await checkApprovalGuard(initial.id, health);
    await request(health, route(initial.id) + '/send', 200, 'POST');
    const { caseView: opened } = await request(governor, route(initial.id), 200);
    assert.equal(opened.status, 'awaiting_governor');
    assert.equal(opened.referenceNumber, initial.referenceNumber);
    assert.equal(opened.nextDraft.step, 'consultation');
    await request('finance.manager', route(initial.id), 404);

    const draft = (actor: string, id: string, title: string, expected = 201, attachmentIds?: string[]) =>
      request(actor, route(id) + '/case-draft', expected, 'POST', { title, body: title, attachmentIds });
    const { letter: consultation } = await draft(governor, initial.id, 'طلب إفادة مالية');
    await draft(governor, initial.id, 'طلب إفادة مكرر', 409);
    await request(governor, route(consultation.id), 200);
    await request(treasury, route(consultation.id), 404);
    await request(health, route(consultation.id), 404);
    await approve(consultation.id, governor, 'governor.manager');
    await request(governor, route(consultation.id) + '/send', 200, 'POST');
    await request('finance.manager', route(consultation.id), 404);
    await request(treasury, route(ordinary.id), 404);
    const { caseView: pending } = await request(treasury, route(consultation.id), 200);
    assert.equal(pending.status, 'awaiting_finance');
    assert.equal(pending.nextDraft.step, 'opinion');
    assert.deepEqual(pending.letters.map((item: { step: string }) => item.step), ['consultation']);

    const { letter: opinion } = await draft(treasury, consultation.id, 'إفادة المالية');
    const publicContent = '%PDF-1.4\nfinance-shareable\n%%EOF';
    const shared = await upload(opinion.id, 'share.pdf', publicContent);
    const privateFile = scanFixtures
      ? await upload(opinion.id, 'internal.png', scanFixtures.scannedImage('المخصصات السرية'), 'image/png')
      : await upload(opinion.id, 'internal.pdf', '%PDF-1.4\ninternal\n%%EOF');
    await request(governor, route(opinion.id), 404);
    await approve(opinion.id, treasury, 'govfinance.manager');
    await request(treasury, route(opinion.id) + '/send', 200, 'POST');
    await request(health, route(opinion.id), 404);
    const opinionDetails = await request(governor, route(opinion.id), 200);
    assert.equal(opinionDetails.caseView.status, 'awaiting_final_reply');
    assert.deepEqual(opinionDetails.caseView.nextDraft.attachments.map((file: { id: string }) => file.id).sort(),
      [shared.id, privateFile.id].sort());
    await request('governor.manager', route(opinion.id) + '/forward', 403, 'POST', { targetOfficeId: 'health' });
    await request(health, '/verify/' + opinion.referenceNumber, 404);
    await draft(governor, opinion.id, 'مرفق غير موجود', 400, ['unknown-id']);

    const { letter: final } = await draft(governor, opinion.id, 'الرد النهائي', 201, [shared.id]);
    await request(health, route(final.id), 404);
    await request(governor, route(final.id) + '/send', 400, 'POST');
    assert.equal((await request(health, route(initial.id), 200)).caseView.status, 'awaiting_final_reply');
    await request(governor, route(final.id) + '/case-attachments', 200, 'PUT', { attachmentIds: [] });
    assert.deepEqual((await request(governor, route(final.id), 200)).attachments, []);
    await request(governor, route(final.id) + '/case-attachments', 200, 'PUT', { attachmentIds: [shared.id] });
    await request(governor, route(final.id) + '/case-attachments', 200, 'PUT', { attachmentIds: [shared.id] });
    await request(governor, route(final.id) + '/submit', 200, 'POST');
    await request(governor, route(final.id) + '/case-attachments', 409, 'PUT', { attachmentIds: [privateFile.id] });
    await request('governor.manager', route(final.id) + '/return', 200, 'POST', { note: 'تحديث صياغة الرد' });
    await request(governor, route(final.id), 200, 'PUT', {
      destinationOfficeId: 'health', title: 'الرد النهائي المعتمد', body: 'تمت دراسة الطلب.',
    });
    await approve(final.id, governor, 'governor.manager');

    if (!withEmulators) {
      const attachmentPath = join(runtimeDir, '.runtime_storage', shared.id + '.pdf');
      await rename(attachmentPath, attachmentPath + '.bak');
      try {
        await request(governor, route(final.id) + '/send', 409, 'POST');
        assert.equal((await request(health, route(initial.id), 200)).caseView.status, 'awaiting_final_reply');
        await request(health, route(final.id), 404);
      } finally {
        await rename(attachmentPath + '.bak', attachmentPath);
      }
    }

    const sends = await Promise.all([
      request(governor, route(final.id) + '/send', 200, 'POST'),
      request(governor, route(final.id) + '/send', 200, 'POST'),
    ]);
    assert.equal(sends[0].letter.sentAt, sends[1].letter.sentAt);
    if (withEmulators) {
      const before = await request(health, route(final.id), 200);
      assert.equal(before.caseView.status, 'closed');
      assert.equal((await request(health, route(final.id) + `/attachments/${shared.id}/download`, 200)).toString(), publicContent);
      const previousPid = worker!.pid;
      await stopWorker();
      await startWorker('restart');
      assert.notEqual(worker!.pid, previousPid);
      console.log('Application process restarted in a fresh runtime directory without reseeding Firebase.');
    }
    const inbox = await request(health, '/letters?box=inbox', 200);
    assert.equal((await request('finance.manager', route(ordinary.id), 200)).letter.status, 'sent');
    assert.equal(inbox.letters.filter((letter: { id: string }) => letter.id === final.id).length, 1);
    const result = await request(health, route(final.id), 200);
    assert.equal(result.letter.title, 'الرد النهائي المعتمد');
    assert.equal(result.caseView.status, 'closed');
    assert.equal(result.caseView.closedAt, sends[0].letter.sentAt);
    assert.equal(result.caseView.referenceNumber, initial.referenceNumber);
    assert.deepEqual(result.caseView.letters.map((item: { step: string }) => item.step), ['request', 'final_reply']);
    assert.equal((await request(health, route(initial.id), 200)).caseView.closedAt, result.caseView.closedAt);
    assert.deepEqual(result.attachments.map((file: { id: string }) => file.id), [shared.id]);
    assert.equal((await request(health, route(final.id) + `/attachments/${shared.id}/download`, 200)).toString(), publicContent);
    await request(health, route(final.id) + `/attachments/${privateFile.id}/download`, 404);
    await request(health, route(opinion.id) + `/attachments/${shared.id}/download`, 404);
    await draft(governor, opinion.id, 'رد مكرر بعد الإغلاق', 409);
    assert.equal(result.caseView.archiveVersions.length, 2);
    const finalVersion = result.caseView.archiveVersions.find((version: { id: string }) => version.id === final.id);
    assert.match(finalVersion.sha256, /^[a-f0-9]{64}$/);
    assert.equal(finalVersion.attachments.length, 1);
    const governance = route(final.id) + '/archive-governance';
    await request('health.manager', governance, 403, 'POST', { action: 'correct', reason: 'تجربة', text: 'غير مخول' });
    await request('governor.manager', governance, 204, 'POST', { action: 'correct', reason: 'تصحيح مطبعي', text: 'تصحيح للرد الرسمي' });
    const corrected = await request(health, route(final.id), 200);
    assert.equal(corrected.caseView.corrections[0].text, 'تصحيح للرد الرسمي');
    assert.equal(corrected.letter.title, result.letter.title);
    await request('governor.manager', governance, 204, 'POST', { action: 'hold', reason: 'مراجعة' });
    await request(governor, governance, 204, 'POST', { action: 'recommend', reason: 'انتهاء المدة', decision: 'dispose' });
    await request('governor.manager', governance, 409, 'POST', { action: 'decide', reason: 'اختبار الحجز' });
    await request(governor, governance, 204, 'POST', { action: 'recommend', reason: 'تمديد للمراجعة', decision: 'extend', days: 20 });
    await request('governor.manager', governance, 204, 'POST', { action: 'decide', reason: 'تمديد معتمد' });
    const { events: audit } = await request('governor.manager', '/audit-events', 200);
    assert.equal(audit.filter((event: { action: string; letterId: string }) => event.action === 'case_closed' && event.letterId === final.id).length, 1);
    assert.ok(audit.some((event: { action: string; details?: string }) => event.action === 'case_attachments_selected' && event.details?.includes(shared.id)));
    const { letter: plan } = await request('edu.clerk', '/letters', 201, 'POST', {
      destinationOfficeId: 'governor_office', caseTemplate: 'plan_approval', title: 'اعتماد خطة تشغيلية',
      body: 'مراجعة مالية وفنية متوازية.',
    });
    const work = (await request('edu.manager', '/work-items', 200)).items;
    assert.ok(!work.some((item: { letterId: string }) => item.letterId === plan.id));
    await approve(plan.id, 'edu.clerk', 'edu.manager');
    await request('edu.clerk', route(plan.id) + '/send', 200, 'POST');
    const { caseView: planView } = await request(governor, route(plan.id), 200);
    assert.deepEqual(planView.draftOptions.map((option: { reviewerOffice: string }) => option.reviewerOffice), ['governor_finance', 'planning']);
    assert.ok(planView.deadline);
    const governorWork = (await request(governor, '/work-items', 200)).items;
    assert.equal(governorWork.filter((item: { letterId: string; action: string }) => item.letterId === plan.id && item.action === 'consultation').length, 2);
    await request(governor, route(plan.id) + '/case-followup', 200, 'POST', { action: 'request', message: 'أرفق ملخص نطاق التنفيذ' });
    const senderWork = (await request('edu.clerk', '/work-items', 200)).items;
    assert.ok(senderWork.some((item: { letterId: string; action: string }) => item.letterId === plan.id && item.action === 'clarification'));
    const supplement = new FormData();
    supplement.append('action', 'respond');
    supplement.append('message', 'تنفيذ الخطة في مديريتين');
    supplement.append('file', new Blob(['%PDF-1.4\nsupplement\n%%EOF'], { type: 'application/pdf' }), 'supplement.pdf');
    await request('edu.clerk', route(plan.id) + '/case-followup', 200, 'POST', supplement);
    const supplementFile = (await request(governor, route(plan.id), 200)).caseView.clarification.attachment;
    assert.equal(supplementFile.fileName, 'supplement.pdf');
    const supplementRoute = route(plan.id) + '/case-followup/' + supplementFile.id + '/download';
    assert.equal((await request(governor, supplementRoute, 200)).toString(), '%PDF-1.4\nsupplement\n%%EOF');
    await request('finance.manager', supplementRoute, 404);
    for (const [office, clerk, manager] of [
      ['governor_finance', treasury, 'govfinance.manager'],
      ['planning', 'planning.clerk', 'planning.manager'],
    ]) {
      const { letter: review } = await request(governor, route(plan.id) + '/case-draft', 201, 'POST', {
        title: 'مراجعة ' + office, body: 'أفيدونا بملاحظاتكم', reviewerOffice: office,
      });
      await approve(review.id, governor, 'governor.manager');
      await request(governor, route(review.id) + '/send', 200, 'POST');
      const { letter: response } = await draft(clerk, review.id, 'إفادة ' + office);
      await approve(response.id, clerk, manager);
      await request(clerk, route(response.id) + '/send', 200, 'POST');
      const stage = (await request(governor, route(plan.id), 200)).caseView;
      assert.equal(stage.status, office === 'planning' ? 'awaiting_final_reply' : 'awaiting_finance');
      assert.equal(Boolean(stage.draftOptions?.some((option: { step: string }) => option.step === 'final_reply')), office === 'planning');
    }
    const { letter: planReply } = await draft(governor, plan.id, 'الرد النهائي على الخطة');
    await approve(planReply.id, governor, 'governor.manager');
    await request(governor, route(planReply.id) + '/send', 200, 'POST');
    await request('edu.clerk', route(plan.id) + '/case-followup', 200, 'POST', { action: 'acknowledge' });
    const archived = (await request('edu.clerk', '/case-archive', 200)).cases.find((entry: { id: string }) => entry.id === plan.id);
    assert.equal(archived.documents.length, 2);
    assert.equal(Date.parse(archived.retentionReviewAt) - Date.parse(archived.closedAt), 30 * 86_400_000);
    assert.ok(archived.acknowledgedAt);
    await request('edu.clerk', route(plan.id) + '/archive-view', 204, 'POST');
    await request('finance.manager', route(plan.id) + '/archive-view', 404, 'POST');

    if (!withEmulators) {
      const sender = 'edu.clerk';
      const { letter: circular } = await request(sender, '/letters', 201, 'POST', {
        title: 'تعميم تجريبي', body: 'اختبار التوزيع على جميع الجهات النشطة', destinationOfficeId: 'health', isCircular: true,
      });
      const send = route(circular.id) + '/send';
      await request(sender, send, 400, 'POST');
      await approve(circular.id, sender, 'edu.manager');
      const { letter: sent } = await request(sender, send, 200, 'POST');
      await request(sender, send, 400, 'POST');
      const { offices } = await request(sender, '/offices', 200);
      const recipients = offices.map((o: {id:string}) => o.id).filter((id:string) =>
        ![sent.sourceOfficeId, 'sensitive_complaints', 'governor_finance'].includes(id));
      assert.ok(recipients.length >= 3);
      assert.deepEqual([...sent.receivedOffices].sort(), recipients.sort());
      for (const actor of [health, governor, 'finance.manager']) {
        const { letter } = await request(actor, route(circular.id), 200);
        assert.equal(letter.referenceNumber, sent.referenceNumber);
      }
      console.log('Circular delivered to ' + recipients.length + ' eligible offices. Approval and no duplicates verified.');
      async function circularNotice(actor: string) {
        const { notifications } = await request(actor, '/notifications', 200);
        const matches = notifications.filter((n:{letterId:string}) => n.letterId === circular.id);
        assert.equal(matches.length, 1);
        return matches[0];
      }
      const notice = await circularNotice(health);
      assert.equal(notice.isRead, false);
      const readPath = '/notifications/' + notice.id + '/read';
      await request(sender, readPath, 404, 'POST');
      assert.equal((await circularNotice(health)).isRead, false);
      await request(health, readPath, 200, 'POST');
      assert.equal((await circularNotice(health)).isRead, true);
      assert.equal((await circularNotice(governor)).isRead, false);
      console.log('Local notification read state isolated between offices.');
    }

    const { letter: paper } = await request('edu.clerk', '/letters', 201, 'POST', {
      title: 'تسجيل وارد ورقي', body: 'أصل ورقي وارد.', destinationOfficeId: ocr ? 'health' : 'finance',
      paperIntake: { sender: 'جهة خارجية', reference: 'WR-2026-042', receivedOn: '2026-11-12' },
    });
    await request('edu.clerk', route(paper.id), 400, 'PUT', {
      destinationOfficeId: paper.originalDestinationOfficeId, title: 'قيد', body: 'اختبار', isCircular: true
    });
    const filtered = await request('edu.clerk','/letters?box=outbox&size=10&page=1&search=WR-2026-042&status=draft',200);
    assert.equal(filtered.total,1);
    assert.equal(filtered.letters[0].id,paper.id);
    await request('edu.clerk','/letters?box=archive&size=0',400);
    await request('edu.clerk', route(paper.id) + '/submit', 400, 'POST');
    const scan = new FormData();
    const paperSearch = 'الْمُسْتَدَامَة';
    const scanBytes = scanFixtures ? new Uint8Array(scanFixtures.scannedPdf('التنمية المستدامة')) : '%PDF-1.4\nscan\n%%EOF';
    scan.append('file', new Blob([scanBytes], { type: 'application/pdf' }), 'scan.pdf');
    const uploadedPaper = await request('edu.clerk', route(paper.id) + '/attachments', 201, 'POST', scan);
    await approve(paper.id, 'edu.clerk', 'edu.manager');
    if (!withEmulators) {
      const file = join(runtimeDir, '.runtime_storage', uploadedPaper.attachment.id + '.pdf');
      const original = await readFile(file);
      try {
        await writeFile(file, Buffer.concat([original,Buffer.from('changed')]));
        await request('edu.clerk', route(paper.id) + '/send', 409, 'POST');
      } finally { await writeFile(file,original); }
      const { localLettersMap } = await import('../server/lettersService.js');
      const record = localLettersMap.get(paper.id)!;
      const body = record.body;
      try {
        record.body += ' تعديل';
        await request('edu.clerk', route(paper.id) + '/send', 409, 'POST');
      } finally { record.body = body; }
      console.log('PASS: changed attachment bytes and altered body both rejected before dispatch');
    }
    await request('edu.clerk', route(paper.id) + '/send', 200, 'POST');
    const paperDetails = await request(ocr ? health : 'finance.manager', route(paper.id), 200);
    assert.equal(paperDetails.letter.paperIntake.reference, 'WR-2026-042');
    assert.equal(paperDetails.attachments.length, 1);
    if (ocr) {
      async function waitForOcr(actor: string, query: string, id: string) {
        const path = '/case-archive?search=' + encodeURIComponent(query);
        for (let attempt = 0; attempt < 60; attempt++) {
          const result = await request(actor, path, 200);
          const hit = result.cases.find((entry: { id: string; ocrMatch?: unknown }) => entry.id === id && entry.ocrMatch);
          if (hit) return hit.ocrMatch;
          await new Promise(resolve => setTimeout(resolve, 2000));
        }
        assert.fail('OCR search did not find ' + query);
      }
      const hit = await waitForOcr(health, paperSearch, paper.id);
      assert.equal(hit.fileName, 'scan.pdf');
      const privateHit = await waitForOcr(governor, 'المخصصات', initial.id);
      assert.equal(privateHit.fileName, 'internal.png');
      const restricted = await request(health, '/case-archive?search=' + encodeURIComponent('المخصصات'), 200);
      assert.equal(restricted.cases.length, 0);
      console.log('✓ Arabic OCR: scanned PDF and PNG indexed; unauthorized internal text excluded.');
    }
    if (withEmulators && proofPath) {
      const data: RestoreProof = {
        password: credentials['health.clerk@abyan.example'], referenceNumber: result.caseView.referenceNumber,
        closedAt: result.caseView.closedAt, finalId: final.id, selectedId: shared.id,
        privateId: privateFile.id, expectedBytes: publicContent, ...(ocr ? { paperId: paper.id, paperSearch } : {}),
      };
      await writeFile(proofPath, JSON.stringify(data), 'utf8');
    }
    if (withEmulators && process.env.ABYAN_BACKUP_DIR) {
      const script = fileURLToPath(new URL('../scripts/backup.mjs', import.meta.url));
      const backup = await promisify(execFile)(process.execPath, [script, '--emulator'], {
        env: { ...process.env, ABYAN_BACKUP_PROJECT: emulatorProject },
      });
      console.log(backup.stdout.trim());
    }
    if (!withEmulators) {
      const { saveUserProfile } = await import('../server/userService.js');
      const { setPlatformAdminUid } = await import('../server/platformAccess.js');
      await saveUserProfile({ uid: 'qa-portal-reader', email: 'portal.reader@abyan.example', displayName: 'اختبار مسؤول البوابة', officeId: 'digital_portal', role: 'reader', isActive: true });
      setPlatformAdminUid('qa-portal-reader');
      const inspector = 'portal.reader';
      const overview = await request(inspector, route(initial.id), 200);
      assert.ok(overview.caseView.letters.some((item: { id: string }) => item.id === opinion.id));
      assert.equal(overview.caseView.status, 'closed');
      assert.equal((await request(inspector, route(final.id) + '/attachments/' + shared.id + '/download', 200)).toString(), publicContent);
      await request(inspector, route(opinion.id) + '/attachments/' + privateFile.id + '/download', 200);
      const archive = await request(inspector, '/case-archive', 200);
      assert.ok(archive.cases.some((item: { id: string }) => item.id === initial.id));
      const search = await request(inspector, '/case-archive?search=' + encodeURIComponent(paper.title), 200);
      assert.ok(search.cases.some((item: { id: string }) => item.id === paper.id));
      await request(inspector, route(final.id) + '/send', 403, 'POST');
      await request(inspector, route(final.id) + '/archive-governance', 403, 'POST', { action: 'correct', text: 'غير مسموح' });
      console.log('✓ Platform administrator: closed case, internal opinions, private attachments and archive search visible; executive writes denied.');
    }
    console.log('✓ Templates, parallel opinions, work queue, clarification, receipt confirmation, archive permissions and paper intake.');
    console.log(withEmulators
      ? '✓ Firebase Emulator Suite: full workflow and restart persistence (reply, selected file bytes, closed case, audit, access restrictions).'
      : '✓ Local HTTP workflow: request, consultation, opinion upload, attachment selection, approval, final delivery and closure.');
  } finally {
    await stopWorker();
    if (server?.listening) await new Promise<void>((resolve, reject) => server!.close(err => err ? reject(err) : resolve()));
    process.chdir(originalDir);
    await rm(runtimeDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(error => {
      if (process.platform !== 'win32' || error.code !== 'EBUSY') throw error;
      console.warn('Windows still holds the temporary test directory; retained for later cleanup:', runtimeDir);
    });
  }
}

(process.env.ABYAN_CASE_WORKER ? runWorker() : testWorkflow()).catch(error => {
  console.error(error);
  process.exitCode = 1;
});

