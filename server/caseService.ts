import { canAdministerPlatform } from './platformAccess.js';
import { canUserAccessLetter, requireCurrentApproval } from './lettersService.js';
import { createHash } from 'node:crypto';
import { getPrivateAttachmentStream } from './storage.js';
import type { ArchiveVersion, ArchiveCorrection, RetentionReview } from '../shared/cases.js';
import { getRetentionPolicy, retentionReviewDate } from './retentionService.js';
import { canApprove } from './delegationService.js';
import { randomUUID } from 'node:crypto';
import { caseTemplates, type ArchivedCase, type CaseStatus, type CaseStep, type CaseTemplate, type CaseView, type DraftOption, type ReviewerOffice, type WorkItem } from '../shared/cases.js';
import { makeAuditEvent, rememberAuditEvent } from './audit.js';
import { getAdminFirestore, isCloudFirestoreAvailable } from './firebaseAdmin.js';
import { buildDraftLetter, canOfficeAccessLetter, cleanLetter, getNextReferenceNumber, localAttachmentsMap, localLettersMap } from './lettersService.js';
import { isPrivateAttachmentAvailable, MAX_ATTACHMENTS } from './storage.js';
import type { AppUser, Attachment, AuditAction, AuditEvent, Letter, OfficeId } from './types.js';

const GOVERNOR = 'governor_office';
export const INTERNAL_FINANCE = 'governor_finance';
const HEALTH = 'health';

interface ReviewBranch {
  officeId: ReviewerOffice;
  consultationId?: string;
  opinionId?: string;
  completed?: boolean;
}

type StoredClarification = Omit<NonNullable<CaseView['clarification']>, 'attachment'> & { attachment?: Attachment };

function publicClarification(entry: StoredClarification): NonNullable<CaseView['clarification']> {
  const { attachment, ...text } = entry;
  return { ...text, ...(attachment ? { attachment: { id: attachment.id, fileName: attachment.fileName } } : {}) };
}

interface CaseRecord {
  id: string;
  referenceNumber: string;
  template?: CaseTemplate;
  status: CaseStatus;
  letters: Partial<Record<CaseStep, string>>;
  branches?: ReviewBranch[];
  openedAt?: string;
  manifest?: ArchiveVersion[];
  corrections?: ArchiveCorrection[];
  retention?: RetentionReview;
  deadline?: string;
  stageStartedAt?: string;
  stages?: ArchivedCase['stages'];
  closedAt?: string;
  acknowledgedAt?: string;
  clarification?: StoredClarification;
  clarificationHistory?: StoredClarification[];
}

const localCases = new Map<string, CaseRecord>();
let localQueue = Promise.resolve();

export function isCaseRequest(letter: Letter): boolean {
  return (letter.sourceOfficeId === HEALTH || Boolean(letter.caseTemplate)) && letter.originalDestinationOfficeId === GOVERNOR && !letter.isCircular;
}

function problem(status: number, message: string): never {
  throw { status, message };
}

function repository(transaction?: FirebaseFirestore.Transaction) {
  const db: FirebaseFirestore.Firestore | undefined = transaction ? getAdminFirestore() : undefined;
  const letterRef = (id: string) => db!.collection('letters').doc(id);
  const caseRef = (id: string) => db!.collection('cases').doc(id);
  const attachmentsRef = (id: string) => letterRef(id).collection('attachments');

  return {
    approvalAllowed: (caller: AppUser) => canApprove(caller, transaction),
    async letter(id: string): Promise<Letter | undefined> {
      if (transaction) return (await transaction.get(letterRef(id))).data() as Letter | undefined;
      return structuredClone(localLettersMap.get(id));
    },
    async record(id: string): Promise<CaseRecord | undefined> {
      if (transaction) return (await transaction.get(caseRef(id))).data() as CaseRecord | undefined;
      return structuredClone(localCases.get(id));
    },
    async attachments(id: string): Promise<Attachment[]> {
      if (transaction) return (await transaction.get(attachmentsRef(id))).docs.map(doc => doc.data() as Attachment);
      return structuredClone(localAttachmentsMap.get(id) ?? []);
    },
    saveLetter(letter: Letter) {
      const clean = cleanLetter(letter);
      if (transaction) transaction.set(letterRef(letter.id), clean);
      else localLettersMap.set(letter.id, structuredClone(clean));
    },
    saveRecord(record: CaseRecord) {
      if (transaction) transaction.set(caseRef(record.id), record);
      else localCases.set(record.id, structuredClone(record));
    },
    saveAttachment(id: string, attachment: Attachment) {
      if (transaction) transaction.set(attachmentsRef(id).doc(attachment.id), attachment);
      else localAttachmentsMap.set(id, [...(localAttachmentsMap.get(id) ?? []).filter(file => file.id !== attachment.id), attachment]);
    },
    removeAttachment(id: string, attachmentId: string) {
      if (transaction) transaction.delete(attachmentsRef(id).doc(attachmentId));
      else localAttachmentsMap.set(id, (localAttachmentsMap.get(id) ?? []).filter(file => file.id !== attachmentId));
    },
    audit(event: AuditEvent) {
      if (transaction) transaction.set(db!.collection('auditEvents').doc(event.id), event);
      else rememberAuditEvent(event);
    },
  };
}

type CaseRepository = ReturnType<typeof repository>;

function run<T>(operation: (repo: CaseRepository) => Promise<T>): Promise<T> {
  if (isCloudFirestoreAvailable()) {
    const db: FirebaseFirestore.Firestore = getAdminFirestore();
    return db.runTransaction(transaction => operation(repository(transaction)));
  }
  if (process.env.ABYAN_DEMO_MODE !== 'true' || process.env.NODE_ENV === 'production') return Promise.reject({ status: 503, message: 'خدمة حفظ المعاملات غير متاحة' });
  const result = localQueue.then(() => operation(repository()));
  localQueue = result.then(() => undefined, () => undefined);
  return result;
}

function audit(repo: CaseRepository, caller: AppUser, letter: Letter, action: AuditAction, details: string) {
  repo.audit(makeAuditEvent(caller.officeId, caller, action, letter.id, letter.referenceNumber, details));
}

function stageDeadline(template: CaseTemplate, date: string): string {
  return new Date(Date.parse(date) + caseTemplates[template].stageDays * 86_400_000).toISOString();
}

function finishStage(record: CaseRecord, completedAt: string) {
  if (!record.stageStartedAt) return;
  record.stages = [...(record.stages ?? []), {
    status: record.status, startedAt: record.stageStartedAt, completedAt,
    ...(record.deadline ? { deadline: record.deadline } : {}),
  }];
}

function newCase(letter: Letter, openedAt = letter.sentAt ?? letter.updatedAt): CaseRecord {
  const template = letter.caseTemplate ?? 'financial_opinion';
  return {
    id: letter.id, referenceNumber: letter.referenceNumber, template, openedAt,
    stageStartedAt: openedAt, status: 'awaiting_governor', letters: { request: letter.id },
    branches: caseTemplates[template].reviewers.map(officeId => ({ officeId })),
    deadline: letter.dueDate && Number.isFinite(Date.parse(letter.dueDate + 'T20:59:59.999Z'))
      ? new Date(letter.dueDate + 'T20:59:59.999Z').toISOString() : stageDeadline(template, openedAt),
  };
}

export async function saveCaseLetter(
  letter: Letter, caller: AppUser, action: AuditAction, details: string
): Promise<Letter> {
  return run(async repo => {
    const current = await repo.letter(letter.id);
    if (action !== 'letter_created' && (!current || current.caseRevision !== letter.caseRevision || !canOfficeAccessLetter(current, caller.officeId))) {
      problem(409, 'تغيّرت المراسلة. حدّث الصفحة وأعد المحاولة.');
    }
    if ((action === 'letter_approved' || action === 'letter_returned') && !(await repo.approvalAllowed(caller))) {
      problem(403, 'تفويض الاعتماد غير متاح');
    }
    letter.caseRevision = randomUUID();
    repo.saveLetter(letter);
    audit(repo, caller, letter, action, details);
    return letter;
  });
}

function visibleLetter(letter: Letter | undefined, caller: AppUser): Letter {
  if (!letter || !canUserAccessLetter(letter, caller)) problem(404, 'المراسلة غير موجودة');
  return letter;
}

async function resolveCase(repo: CaseRepository, anchor: Letter): Promise<CaseRecord | undefined> {
  if (anchor.caseId) {
    return repo.record(anchor.caseId);
  }
  if (anchor.status === 'sent' && isCaseRequest(anchor)) return newCase(anchor);
}

function reviewers(record: CaseRecord): ReviewBranch[] {
  return record.branches ?? [{
    officeId: INTERNAL_FINANCE,
    ...(record.letters.consultation ? { consultationId: record.letters.consultation } : {}),
    ...(record.letters.opinion ? { opinionId: record.letters.opinion } : {}),
    ...(record.letters.opinion && (record.status === 'awaiting_final_reply' || record.status === 'closed') ? { completed: true } : {}),
  }];
}

function templateOf(record: CaseRecord): CaseTemplate {
  return record.template ?? 'financial_opinion';
}

function recordLetters(record: CaseRecord): { id: string; step: CaseStep; reviewerOffice?: ReviewerOffice }[] {
  const results: ReturnType<typeof recordLetters> = [];
  if (record.letters.request) results.push({ id: record.letters.request, step: 'request' });
  for (const branch of reviewers(record)) {
    if (branch.consultationId) results.push({ id: branch.consultationId, step: 'consultation', reviewerOffice: branch.officeId });
    if (branch.opinionId) results.push({ id: branch.opinionId, step: 'opinion', reviewerOffice: branch.officeId });
  }
  if (record.letters.final_reply) results.push({ id: record.letters.final_reply, step: 'final_reply' });
  return results;
}

function nextOptions(record: CaseRecord, anchor: Letter, caller: AppUser): DraftOption[] {
  if (caller.role === 'reader' || anchor.status !== 'sent' || record.status === 'closed') return [];
  const branches = reviewers(record);
  if (caller.officeId === GOVERNOR) {
    if (record.letters.request === anchor.id && record.status !== 'awaiting_final_reply') {
      return branches.filter(branch => !branch.consultationId)
        .map(branch => ({ step: 'consultation', reviewerOffice: branch.officeId, attachments: [] }));
    }
    if (record.status === 'awaiting_final_reply' && !record.letters.final_reply
      && !clarificationPending(record)
      && (record.letters.request === anchor.id || branches.some(branch => branch.opinionId === anchor.id))) {
      return [{ step: 'final_reply', attachments: [] }];
    }
    return [];
  }
  const branch = branches.find(item => item.officeId === caller.officeId && item.consultationId === anchor.id);
  return branch && !branch.opinionId ? [{ step: 'opinion', reviewerOffice: branch.officeId, attachments: [] }] : [];
}

function clarificationPending(record: CaseRecord): boolean {
  return Boolean(record.clarification && !record.clarification.respondedAt);
}

async function opinionAttachments(repo: CaseRepository, record: CaseRecord): Promise<Attachment[]> {
  const ids = reviewers(record).flatMap(branch => branch.completed && branch.opinionId ? [branch.opinionId] : []);
  return (await Promise.all(ids.map(id => repo.attachments(id)))).flat();
}

function publicAttachments(files: Attachment[]) {
  return files.map(({ id, fileName }) => ({ id, fileName }));
}

function canRequestClarification(record: CaseRecord, caller: AppUser): boolean {
  return caller.officeId === GOVERNOR && caller.role !== 'reader' && record.status !== 'closed' && !clarificationPending(record);
}

export function getCaseView(letterId: string, caller: AppUser): Promise<CaseView | undefined> {
  return run(async repo => {
    const letter = visibleLetter(await repo.letter(letterId), caller);
    const record = await resolveCase(repo, letter);
    if (!record) return;
    const root = record.letters.request === letter.id ? letter : await repo.letter(record.letters.request!);
    if (!root) return;
    const letters: CaseView['letters'] = [];
    for (const entry of recordLetters(record)) {
      const item = entry.id === letter.id ? letter : await repo.letter(entry.id);
      if (item && canUserAccessLetter(item, caller)) {
        letters.push({ ...entry, referenceNumber: item.referenceNumber });
      }
    }
    const isRequester = caller.officeId === root.sourceOfficeId;
    const view: CaseView = {
      referenceNumber: record.referenceNumber, template: templateOf(record), status: record.status,
      closedAt: record.closedAt, acknowledgedAt: record.acknowledgedAt, deadline: record.deadline, letters,
      canAcknowledge: isRequester && caller.role !== 'reader' && record.status === 'closed' && !record.acknowledgedAt,
      canRequestClarification: canRequestClarification(record, caller),
      canRespondToClarification: isRequester && caller.role !== 'reader' && clarificationPending(record),
    };
    if (canAdministerPlatform(caller) || isRequester || caller.officeId === GOVERNOR) {
      if (record.clarification) view.clarification = publicClarification(record.clarification);
      view.clarificationHistory = record.clarificationHistory?.map(publicClarification);
    }
    if (record.status === 'closed') {
      view.archiveVersions = record.manifest?.filter(version => letters.some(item => item.id === version.id));
      view.corrections = record.corrections?.filter(correction => letters.some(item => item.id === correction.documentId));
      if (canAdministerPlatform(caller) || caller.officeId === GOVERNOR) view.retention = record.retention;
      view.canCorrect = caller.role === 'manager' && letter.sourceOfficeId === caller.officeId;
    }
    const options = nextOptions(record, letter, caller);
    if (options.length) {
      if (options[0].step === 'final_reply') options[0].attachments = publicAttachments(await opinionAttachments(repo, record));
      view.nextDraft = options[0];
      view.draftOptions = options;
    }
    if (letter.caseStep === 'final_reply' && letter.status === 'draft' && letter.authorUid === caller.uid && caller.officeId === GOVERNOR && caller.role !== 'reader') {
      view.editableSelection = publicAttachments(await opinionAttachments(repo, record));
    }
    return view;
  });
}


function attachmentSelection(files: Attachment[], ids: unknown): Attachment[] {
  if (!Array.isArray(ids) || ids.length > MAX_ATTACHMENTS || ids.some(id => typeof id !== 'string') || new Set(ids).size !== ids.length) {
    problem(400, 'اختيار المرفقات غير صالح');
  }
  return ids.map(id => {
    const file = files.find(attachment => attachment.id === id);
    if (!file) problem(400, 'أحد المرفقات المختارة غير موجود في الإفادات');
    return { ...file, sharedFromOpinion: true };
  });
}

function selectionAudit(repo: CaseRepository, caller: AppUser, letter: Letter, selected: Attachment[]) {
  audit(repo, caller, letter, 'case_attachments_selected',
    selected.length ? selected.map(file => `${file.fileName} (${file.id})`).join('، ') : 'رد بدون مرفقات من الإفادة');
}

export async function createCaseDraft(
  anchorId: string, caller: AppUser, payload: { title?: unknown; body?: unknown; attachmentIds?: unknown; reviewerOffice?: unknown }
): Promise<Letter> {
  if (caller.role === 'reader' || ![GOVERNOR, INTERNAL_FINANCE, 'planning'].includes(caller.officeId)) {
    problem(403, 'إنشاء هذه المسودة مقتصر على المكتب المسؤول عن المرحلة');
  }
  const referenceNumber = await getNextReferenceNumber(true);
  return run(async repo => {
    const anchor = visibleLetter(await repo.letter(anchorId), caller);
    const record = await resolveCase(repo, anchor);
    if (!record) problem(404, 'المعاملة غير موجودة');
    const options = nextOptions(record, anchor, caller);
    const option = options.find(item => payload.reviewerOffice === undefined || item.reviewerOffice === payload.reviewerOffice);
    if (!option) problem(409, 'لا يمكن إنشاء مسودة أخرى لهذه المرحلة. افتح المسودة المرتبطة بالمعاملة.');
    const { step, reviewerOffice } = option;
    const root = await repo.letter(record.letters.request!);
    if (!root) problem(409, 'الطلب الأصلي غير متاح');
    const selected = attachmentSelection(step === 'final_reply' ? await opinionAttachments(repo, record) : [], payload.attachmentIds ?? []);
    const letter = buildDraftLetter(caller, {
      title: typeof payload.title === 'string' ? payload.title : '',
      body: typeof payload.body === 'string' ? payload.body : '',
      destinationOfficeId: step === 'consultation' ? reviewerOffice! : step === 'opinion' ? GOVERNOR : root.sourceOfficeId,
      priority: anchor.priority,
      confidentiality: anchor.confidentiality,
    }, referenceNumber);
    letter.caseId = record.id;
    letter.caseStep = step;
    letter.caseRevision = randomUUID();
    if (reviewerOffice) {
      letter.caseReviewerOffice = reviewerOffice;
      record.branches = reviewers(record).map(branch => branch.officeId !== reviewerOffice ? branch : {
        ...branch, ...(step === 'consultation' ? { consultationId: letter.id } : { opinionId: letter.id }),
      });
    } else {
      record.letters.final_reply = letter.id;
    }
    if (!anchor.caseId) repo.saveLetter({ ...anchor, caseId: record.id, caseStep: 'request', caseRevision: randomUUID() });
    repo.saveLetter(letter);
    repo.saveRecord(record);
    for (const file of selected) repo.saveAttachment(letter.id, file);
    audit(repo, caller, letter, 'letter_created', `إنشاء مسودة مرتبطة بالمعاملة ${record.referenceNumber}`);
    if (step === 'final_reply') selectionAudit(repo, caller, letter, selected);
    return letter;
  });
}

export function updateCaseSelection(letterId: string, caller: AppUser, ids: unknown): Promise<void> {
  return run(async repo => {
    const letter = visibleLetter(await repo.letter(letterId), caller);
    if (caller.officeId !== GOVERNOR || caller.role === 'reader' || letter.authorUid !== caller.uid) problem(403, 'اختيار المرفقات مقتصر على كاتب الرد');
    if (letter.status !== 'draft' || letter.caseStep !== 'final_reply') problem(409, 'يمكن اختيار المرفقات في مسودة الرد النهائي فقط');
    const record = await repo.record(letter.caseId!);
    if (!record || record.status !== 'awaiting_final_reply' || record.letters.final_reply !== letter.id) problem(409, 'الرد النهائي غير متاح للتعديل');
    const selected = attachmentSelection(await opinionAttachments(repo, record), ids);
    const previous = await repo.attachments(letter.id);
    for (const file of previous) {
      if (!selected.some(item => item.id === file.id)) repo.removeAttachment(letter.id, file.id);
    }
    for (const file of selected) repo.saveAttachment(letter.id, file);
    repo.saveLetter({ ...letter, caseRevision: randomUUID(), updatedAt: new Date().toISOString() });
    selectionAudit(repo, caller, letter, selected);
  });
}

export function sendCaseLetter(letterId: string, caller: AppUser): Promise<{ letter: Letter; newlySent: boolean }> {
  return run(async repo => {
    const letter = visibleLetter(await repo.letter(letterId), caller);
    if (caller.officeId !== letter.sourceOfficeId || caller.role === 'reader') problem(403, 'إرسال المراسلة مقتصر على المكتب المصدر');
    if (letter.status === 'sent' && letter.caseId) return { letter, newlySent: false };
    if (letter.status !== 'approved') problem(400, 'يجب اعتماد المراسلة أولاً');
    await requireCurrentApproval(letter, await repo.attachments(letter.id));
    const step = letter.caseStep ?? (isCaseRequest(letter) ? 'request' : undefined);
    if (!step || letter.isCircular) problem(409, 'المراسلة غير مؤهلة لمسار المعاملة');
    const now = new Date().toISOString();
    let record: CaseRecord;
    if (step === 'request') {
      if (!isCaseRequest(letter)) problem(409, 'وجهة الطلب غير صالحة');
      record = newCase(letter, now);
    } else {
      const existing = await repo.record(letter.caseId!);
      if (!existing || existing.status === 'closed') problem(409, 'المعاملة غير متاحة للإرسال');
      record = existing;
      const template = templateOf(record);
      const branches = reviewers(record);
      if (step === 'final_reply') {
        const root = await repo.letter(record.letters.request!);
        if (record.status !== 'awaiting_final_reply' || record.letters.final_reply !== letter.id
          || letter.sourceOfficeId !== GOVERNOR || letter.originalDestinationOfficeId !== root?.sourceOfficeId
          || clarificationPending(record)) problem(409, 'يلزم استكمال الإفادات والبيانات المطلوبة قبل إرسال الرد النهائي');
        finishStage(record, now);
        record.status = 'closed';
        record.closedAt = now;
        delete record.deadline;
      } else {
        const branch = branches.find(item => (step === 'consultation' ? item.consultationId : item.opinionId) === letter.id);
        if (!branch || (step === 'consultation' && (letter.sourceOfficeId !== GOVERNOR || letter.originalDestinationOfficeId !== branch.officeId))
          || (step === 'opinion' && (letter.sourceOfficeId !== branch.officeId || letter.originalDestinationOfficeId !== GOVERNOR))) {
          problem(409, 'المراسلة لا تطابق جهة الإفادة');
        }
        if (step === 'opinion') branch.completed = true;
        const newStatus = branches.every(item => item.completed) ? 'awaiting_final_reply' : 'awaiting_finance';
        if (record.status !== newStatus) {
          finishStage(record, now);
          record.deadline = stageDeadline(template, now);
          record.stageStartedAt = now;
        }
        record.status = newStatus;
        record.branches = branches;
      }
    }
    if (step === 'final_reply') {
      const selected = await repo.attachments(letter.id);
      const available = await Promise.all(selected.map(file =>
        isPrivateAttachmentAvailable(file.storagePath, file.id, isCloudFirestoreAvailable())
      ));
      if (available.some(exists => !exists)) problem(409, 'أحد مرفقات الرد النهائي غير متاح. بقيت المعاملة مفتوحة.');
    }
    const sent: Letter = {
      ...letter, caseId: record.id, caseStep: step, caseRevision: randomUUID(),
      status: 'sent', sentAt: now, updatedAt: now, receivedOffices: [letter.originalDestinationOfficeId],
    };
    if (step === 'final_reply') {
      const versions: ArchiveVersion[] = [];
      for (const entry of recordLetters(record)) {
        const document = entry.id === sent.id ? sent : await repo.letter(entry.id);
        if (!document?.approvedAt || !document.sentAt) problem(409, 'إحدى وثائق المعاملة غير معتمدة أو غير مرسلة');
        const attachments: ArchiveVersion['attachments'] = [];
        for (const file of await repo.attachments(document.id)) {
          const source = await getPrivateAttachmentStream(file.storagePath, file.id);
          if (!source) problem(409, 'تعذّر تثبيت الأرشيف بسبب مرفق غير متاح');
          const hash = createHash('sha256');
          for await (const chunk of source.stream) hash.update(chunk);
          attachments.push({ id: file.id, fileName: file.fileName, sha256: hash.digest('hex') });
        }
        const sha256 = createHash('sha256').update(JSON.stringify([
          document.referenceNumber, document.title, document.body, document.sourceOfficeId,
          document.originalDestinationOfficeId, document.approvedAt, document.sentAt, document.digitalSignature ?? null,
        ])).digest('hex');
        versions.push({ id: document.id, revision: document.caseRevision ?? document.updatedAt, sha256,
          approvedAt: document.approvedAt, sentAt: document.sentAt, attachments });
      }
      record.manifest = versions;
    }
    repo.saveLetter(sent);
    repo.saveRecord(record);
    audit(repo, caller, sent, step === 'final_reply' ? 'case_closed' : 'letter_sent',
      step === 'final_reply' ? `إرسال الرد النهائي وإغلاق المعاملة ${record.referenceNumber}` : `إرسال مراسلة المعاملة ${record.referenceNumber}`);
    repo.audit(makeAuditEvent(sent.originalDestinationOfficeId, caller, 'letter_received', sent.id, sent.referenceNumber));
    return { letter: sent, newlySent: true };
  });
}

export function changeCaseAttachment(
  letterId: string, caller: AppUser, operation: { upload: Attachment } | { remove: string }
): Promise<Attachment> {
  return run(async repo => {
    const letter = visibleLetter(await repo.letter(letterId), caller);
    if (letter.sourceOfficeId !== caller.officeId || letter.authorUid !== caller.uid || caller.role === 'reader') {
      problem(403, 'إدارة المرفقات مقتصرة على كاتب المسودة');
    }
    if (letter.status !== 'draft' || letter.caseStep === 'final_reply') problem(409, 'المرفقات غير قابلة للتعديل في هذه المرحلة');
    const files = await repo.attachments(letterId);
    if ('upload' in operation) {
      if (files.length >= MAX_ATTACHMENTS) problem(409, 'تم بلوغ الحد الأقصى للمرفقات');
      repo.saveAttachment(letterId, operation.upload);
      repo.saveLetter({ ...letter, caseRevision: randomUUID(), ...(letter.paperIntake ? { updatedAt: new Date(Math.max(Date.now(), Date.parse(letter.updatedAt) + 1)).toISOString() } : {}) });
      audit(repo, caller, letter, 'attachment_uploaded', operation.upload.fileName);
      return operation.upload;
    }
    const target = files.find(file => file.id === operation.remove);
    if (!target) problem(404, 'المرفق غير موجود');
    repo.removeAttachment(letterId, target.id);
    repo.saveLetter({ ...letter, caseRevision: randomUUID(), ...(letter.paperIntake ? { updatedAt: new Date(Math.max(Date.now(), Date.parse(letter.updatedAt) + 1)).toISOString() } : {}) });
    audit(repo, caller, letter, 'attachment_deleted', target.fileName);
    return target;
  });
}

export function updateCaseFollowup(
  letterId: string, caller: AppUser, action: 'request' | 'respond' | 'acknowledge', rawMessage: unknown, attachment?: Attachment
): Promise<void> {
  return run(async repo => {
    const anchor = visibleLetter(await repo.letter(letterId), caller);
    const record = await resolveCase(repo, anchor);
    if (!record) problem(404, 'المعاملة غير موجودة');
    const root = await repo.letter(record.letters.request!);
    if (!root || caller.role === 'reader') problem(403, 'ليس لديك صلاحية لهذا الإجراء');
    const now = new Date().toISOString();
    if (action === 'acknowledge') {
      if (caller.officeId !== root.sourceOfficeId || record.status !== 'closed') problem(403, 'تأكيد الاستلام مقتصر على مكتب مقدم الطلب بعد الإغلاق');
      if (record.acknowledgedAt) return;
      record.acknowledgedAt = now;
      audit(repo, caller, anchor, 'case_acknowledged', 'تأكيد استلام الرد النهائي');
    } else {
      const message = typeof rawMessage === 'string' ? rawMessage.trim() : '';
      if (!message || message.length > 3000) problem(400, 'النص مطلوب ويجب ألا يتجاوز 3000 حرف');
      if (action === 'request') {
        if (!canRequestClarification(record, caller)) problem(409, 'لا يمكن طلب استكمال في الحالة الحالية');
        if (record.clarification) {
          record.clarificationHistory = [...(record.clarificationHistory ?? []), record.clarification];
        }
        record.clarification = { request: message, requestedAt: now };
        audit(repo, caller, anchor, 'case_clarification_requested', 'طلب استكمال البيانات من المكتب المرسل');
      } else {
        if (caller.officeId !== root.sourceOfficeId || !clarificationPending(record) || record.status === 'closed') {
          problem(403, 'لا يوجد استكمال متاح لمكتبك');
        }
        record.clarification = { ...record.clarification!, response: message, respondedAt: now, ...(attachment ? { attachment } : {}) };
        audit(repo, caller, anchor, 'case_clarification_responded', 'استكمال بيانات المعاملة');
      }
    }
    if (!root.caseId) repo.saveLetter({ ...root, caseId: record.id, caseStep: 'request', caseRevision: randomUUID() });
    repo.saveRecord(record);
  });
}

export function getClarificationAttachment(letterId: string, attachmentId: string, caller: AppUser): Promise<Attachment> {
  return run(async repo => {
    const anchor = visibleLetter(await repo.letter(letterId), caller);
    const record = await resolveCase(repo, anchor);
    const root = record && await repo.letter(record.letters.request!);
    if (!record || !root || (!canAdministerPlatform(caller) && caller.officeId !== GOVERNOR && caller.officeId !== root.sourceOfficeId)) {
      problem(404, 'المرفق غير متاح');
    }
    const attachment = [record.clarification, ...(record.clarificationHistory ?? [])]
      .map(entry => entry?.attachment).find(file => file?.id === attachmentId);
    if (!attachment) problem(404, 'المرفق غير متاح');
    audit(repo, caller, anchor, 'attachment_downloaded', 'تنزيل مرفق الاستكمال ' + attachment.fileName);
    return attachment;
  });
}

async function officeRecords(caller: AppUser) {
  let letters: Letter[];
  let records: CaseRecord[];
  if (isCloudFirestoreAvailable()) {
    const db: FirebaseFirestore.Firestore = getAdminFirestore();
    const collection = db.collection('letters');
    const [outgoing, incoming] = await Promise.all([
      (canAdministerPlatform(caller) ? collection : collection.where('sourceOfficeId', '==', caller.officeId)).get(),
      collection.where('receivedOffices', 'array-contains', caller.officeId).get(),
    ]);
    letters = [...outgoing.docs, ...incoming.docs].map(doc => doc.data() as Letter);
    const ids = [...new Set(letters.flatMap(letter => letter.caseId ? [letter.caseId] : []))];
    records = [];
    for (let index = 0; index < ids.length; index += 100) {
      const batch = ids.slice(index, index + 100).map(id => db.collection('cases').doc(id));
      const documents = await db.getAll(...batch);
      records.push(...documents.flatMap(doc => doc.exists ? [doc.data() as CaseRecord] : []));
    }
  } else {
    if (process.env.ABYAN_DEMO_MODE !== 'true' || process.env.NODE_ENV === 'production') problem(503, 'خدمة المعاملات غير متاحة');
    letters = [...localLettersMap.values()].filter(letter =>
      canAdministerPlatform(caller) || letter.sourceOfficeId === caller.officeId || letter.receivedOffices.includes(caller.officeId));
    records = [...localCases.values()];
  }
  const visible = new Map(letters.filter(letter => canUserAccessLetter(letter, caller)).map(letter => [letter.id, letter]));
  const cases = new Map(records.map(record => [record.id, record]));
  for (const letter of visible.values()) {
    if (letter.status === 'sent' && !letter.caseId && isCaseRequest(letter)) cases.set(letter.id, newCase(letter));
  }
  return { visible, cases };
}

export async function listWorkItems(caller: AppUser): Promise<WorkItem[]> {
  if (caller.role === 'reader') return [];
  const { visible, cases } = await officeRecords(caller);
  const items: WorkItem[] = [];
  const mayApprove = await canApprove(caller);
  for (const letter of visible.values()) {
    const record = cases.get(letter.caseId ?? letter.id);
    const deadline = record?.deadline ?? (letter.dueDate ? letter.dueDate + 'T23:59:59+03:00' : undefined);
    const common = { letterId: letter.id, referenceNumber: record?.referenceNumber ?? letter.referenceNumber, title: letter.title, deadline };
    if (letter.sourceOfficeId === caller.officeId) {
      const isAuthor = letter.authorUid === caller.uid;
      if (letter.status === 'draft' && (isAuthor || (caller.role === 'manager' && deadline && Date.parse(deadline) < Date.now()))) {
        items.push({ ...common, action: 'submit', assignee: letter.authorName, monitorOnly: !isAuthor });
      }
      if (letter.status === 'pending' && mayApprove) items.push({ ...common, action: 'approve' });
      if (letter.status === 'approved' && (isAuthor || caller.role === 'manager')
        && !(letter.caseStep === 'final_reply' && record && clarificationPending(record))) {
        items.push({ ...common, action: 'send' });
      }
    }
    if (!record) continue;
    for (const option of nextOptions(record, letter, caller)) {
      if (option.step === 'final_reply' && record.letters.request !== letter.id) continue;
      items.push({ ...common, action: option.step, reviewerOffice: option.reviewerOffice });
    }
    if (record.letters.request === letter.id && letter.sourceOfficeId === caller.officeId) {
      if (clarificationPending(record)) items.push({ ...common, action: 'clarification' });
      if (record.status === 'closed' && !record.acknowledgedAt) items.push({ ...common, action: 'acknowledge' });
    }
  }
  const now = new Date().toISOString();
  const db: FirebaseFirestore.Firestore | undefined = isCloudFirestoreAvailable() ? getAdminFirestore() : undefined;
  for (const item of items) {
    const letter = visible.get(item.letterId)!;
    const record = cases.get(letter.caseId ?? letter.id);
    item.receivedAt = item.action === 'approve' ? letter.submittedAt : item.action === 'send' ? letter.approvedAt
      : item.action === 'clarification' ? record?.clarification?.requestedAt
      : item.action === 'opinion' || item.action === 'consultation' ? letter.sentAt
      : record?.stageStartedAt ?? letter.createdAt;
    if (item.action === 'clarification') item.blockedReason = record?.clarification?.request;
    if (letter.status === 'draft' && letter.returnNote) item.blockedReason = letter.returnNote;
    if (caller.role !== 'manager' || !db || !item.deadline || Date.parse(item.deadline) >= Date.parse(now)) continue;
    const key = [caller.officeId, item.letterId, item.action, item.reviewerOffice, item.deadline].join('|');
    const ref = db.collection('workEscalations').doc(createHash('sha256').update(key).digest('hex'));
    item.escalatedAt = await db.runTransaction(async tx => {
      const existing = (await tx.get(ref)).data();
      if (existing) return existing.at as string;
      tx.create(ref, { at: now, officeId: caller.officeId, letterId: letter.id, action: item.action, deadline: item.deadline });
      const event = makeAuditEvent(caller.officeId, caller, 'work_escalated', letter.id, letter.referenceNumber, item.action);
      tx.create(db.collection('auditEvents').doc(event.id), event);
      return now;
    });
  }
  return items.sort((a, b) => (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999') || a.referenceNumber.localeCompare(b.referenceNumber));
}

export async function listArchivedCases(caller: AppUser): Promise<ArchivedCase[]> {
  const { visible, cases } = await officeRecords(caller);
  const policy = await getRetentionPolicy();
  const results: ArchivedCase[] = [];
  for (const record of cases.values()) {
    if (record.status !== 'closed' || !record.closedAt) continue;
    const documents = recordLetters(record).flatMap(entry => {
      const letter = visible.get(entry.id);
      return letter?.status === 'sent' ? [{ ...entry, referenceNumber: letter.referenceNumber, title: letter.title }] : [];
    });
    if (!documents.length) continue;
    const main = visible.get(documents[0].id)!;
    results.push({
      id: main.id, referenceNumber: record.referenceNumber, template: templateOf(record), title: main.title,
      officeId: main.sourceOfficeId, confidentiality: main.confidentiality ?? 'normal',
      closedAt: record.closedAt, openedAt: record.openedAt, acknowledgedAt: record.acknowledgedAt, documents,
      ...((canAdministerPlatform(caller) || caller.officeId === GOVERNOR) ? { stages: record.stages, clarificationCount: (record.clarificationHistory?.length ?? 0) + Number(Boolean(record.clarification)) } : {}),
      retentionReviewAt: record.retention?.decision?.reviewAt ?? retentionReviewDate(record.closedAt, main.confidentiality ?? 'normal', policy),
    });
  }
  for (const letter of visible.values()) {
    if (!letter.paperIntake || letter.caseId || letter.status !== 'sent' || !letter.sentAt) continue;
    results.push({
      id: letter.id, referenceNumber: letter.referenceNumber, template: 'paper_intake', paperIntake: letter.paperIntake,
      title: letter.title, officeId: letter.sourceOfficeId, confidentiality: letter.confidentiality ?? 'normal',
      closedAt: letter.sentAt, openedAt: letter.createdAt,
      retentionReviewAt: retentionReviewDate(letter.sentAt, letter.confidentiality ?? 'normal', policy),
      documents: [{ id: letter.id, referenceNumber: letter.referenceNumber, title: letter.title, step: 'request' }],
    });
  }
  return results.sort((a, b) => b.closedAt.localeCompare(a.closedAt));
}

export function recordArchiveAccess(letterId: string, caller: AppUser): Promise<void> {
  return run(async repo => {
    const letter = visibleLetter(await repo.letter(letterId), caller);
    const record = await resolveCase(repo, letter);
    if ((!record?.closedAt && !(letter.paperIntake && !letter.caseId)) || letter.status !== 'sent') problem(404, 'الملف الأرشيفي غير متاح');
    audit(repo, caller, letter, 'case_archive_viewed', 'استعراض ملف المعاملة من الأرشيف الإلكتروني');
  });
}

export function getArchivedCaseAttachments(letterId: string, caller: AppUser): Promise<{ file: Attachment; documentId: string }[]> {
  return run(async repo => {
    const anchor = visibleLetter(await repo.letter(letterId), caller);
    const record = await resolveCase(repo, anchor);
    if (!record?.closedAt) {
      if (!anchor.paperIntake || anchor.caseId || anchor.status !== 'sent') return [];
      return (await repo.attachments(anchor.id)).map(file => ({ file, documentId: anchor.id }));
    }
    const files: { file: Attachment; documentId: string }[] = [];
    for (const entry of recordLetters(record)) {
      const letter = entry.id === anchor.id ? anchor : await repo.letter(entry.id);
      if (letter?.status !== 'sent' || !canUserAccessLetter(letter, caller)) continue;
      for (const file of await repo.attachments(letter.id)) files.push({ file, documentId: letter.id });
    }
    const root = await repo.letter(record.letters.request!);
    if (canAdministerPlatform(caller) || caller.officeId === GOVERNOR || caller.officeId === root?.sourceOfficeId) {
      for (const entry of [record.clarification, ...(record.clarificationHistory ?? [])]) {
        if (entry?.attachment) files.push({ file: entry.attachment, documentId: anchor.id });
      }
    }
    return files;
  });
}


export function updateArchiveGovernance(letterId: string, caller: AppUser, input: Record<string, unknown>): Promise<void> {
  return run(async repo => {
    const letter = visibleLetter(await repo.letter(letterId), caller);
    const record = await resolveCase(repo, letter);
    if (!record?.closedAt || letter.status !== 'sent') problem(404, 'ملف المعاملة المغلقة غير متاح');
    const { action } = input;
    const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
    if (!reason || reason.length > 1000) problem(400, 'سبب الإجراء مطلوب');
    const at = new Date().toISOString();
    if (action === 'correct') {
      if (caller.role !== 'manager' || caller.officeId !== letter.sourceOfficeId) problem(403, 'التصحيح من صلاحية مدير المكتب المصدر');
      const text = typeof input.text === 'string' ? input.text.trim() : '';
      if (!text || text.length > 12000) problem(400, 'أدخل نص الإصدار التصحيحي');
      const correction = { id: randomUUID(), documentId: letter.id, at, reason, text };
      record.corrections = [...(record.corrections ?? []), correction];
    } else {
      if (caller.officeId !== GOVERNOR || caller.role === 'reader') problem(403, 'مراجعة الاحتفاظ من صلاحية مكتب المحافظ');
      const retention = record.retention ?? {};
      if (action === 'recommend') {
        if (caller.role !== 'clerk') problem(403, 'تُسجّل التوصية من حساب موظف الأرشيف');
        const decision = input.decision;
        const days = input.days;
        if (decision !== 'extend' && decision !== 'dispose') problem(400, 'حدد التمديد أو الإتلاف');
        if (decision === 'extend' && (typeof days !== 'number' || !Number.isInteger(days) || days < 1 || days > 36500)) problem(400, 'حدد مدة تمديد صالحة');
        retention.recommendation = { action: decision, reason, uid: caller.uid, ...(decision === 'extend' ? { days: days as number } : {}) };
      } else {
        if (caller.role !== 'manager') problem(403, 'القرار من صلاحية مدير مكتب المحافظ');
        if (action === 'hold') retention.hold = { at, reason };
        else if (action === 'release') delete retention.hold;
        else if (action === 'decide') {
          const proposal = retention.recommendation;
          if (!proposal || proposal.uid === caller.uid) problem(409, 'تلزم توصية مستقلة');
          if (proposal.action === 'dispose' && retention.hold) problem(409, 'الإتلاف مجمّد بسبب الحجز');
          retention.decision = { action: proposal.action, at, reason,
            ...(proposal.days ? { reviewAt: new Date(Date.parse(at) + proposal.days * 86_400_000).toISOString() } : {}) };
          delete retention.recommendation;
        } else problem(400, 'إجراء غير معروف');
      }
      record.retention = retention;
    }
    repo.saveRecord(record);
    audit(repo, caller, letter, 'archive_governance', String(action) + ' · ' + reason);
  });
}
