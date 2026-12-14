import { getPrivateAttachmentStream } from './storage.js';
import { canAdministerPlatform } from './platformAccess.js';
import { canApprove } from './delegationService.js';
import { caseTemplates, type CaseTemplate, type PaperIntake } from '../shared/cases.js';
import * as crypto from 'crypto';
import { makeAuditEvent, rememberAuditEvent } from './audit.js';
import { INTERNAL_FINANCE, isCaseRequest, saveCaseLetter, sendCaseLetter } from './caseService.js';
import { getAdminFirestore, isCloudFirestoreAvailable } from './firebaseAdmin.js';
import { postgres } from './postgresServices.js';
import {
  AnalyticsSummary,
  AppNotification,
  AppUser,
  Attachment,
  AuditAction,
  ConfidentialityLevel,
  Directive,
  DirectiveType,
  Letter,
  LetterPriority,
  LetterStatus,
  OfficeId,
} from './types.js';

// Local in-memory store for fallback/dev/test synchronization
export const localLettersMap = new Map<string, Letter>();
export const localAttachmentsMap = new Map<string, Attachment[]>();
export const localNotifications: AppNotification[] = [];
let localCounter = 1;

/**
 * توليد مرجع المراسلة التسلسلي المعتمد (مثال: ABY-000001)
 */
export async function getNextReferenceNumber(strict = false): Promise<string> {
  if (isCloudFirestoreAvailable()) {
    try {
      const db = getAdminFirestore();
      const counterRef = db.collection('counters').doc('letters');
      const result = await db.runTransaction(async (t: any) => {
        const doc = await t.get(counterRef);
        let current = 0;
        if (doc.exists) {
          current = doc.data()?.currentValue || 0;
        }
        const next = current + 1;
        t.set(counterRef, { currentValue: next }, { merge: true });
        return next;
      });
      return `ABY-${String(result).padStart(6, '0')}`;
    } catch (error) {
      if (postgres || strict) throw error;
    }
  }

  const num = localCounter++;
  return `ABY-${String(num).padStart(6, '0')}`;
}

/**
 * التحقق من صلاحية وصول مكتب المستخدم للمراسلة
 */
export function canUserAccessLetter(letter: Letter, caller: AppUser): boolean {
  return canAdministerPlatform(caller) || canOfficeAccessLetter(letter, caller.officeId);
}

export function canOfficeAccessLetter(letter: Letter, officeId: OfficeId): boolean {
  // ديوان المحافظة له صلاحية الاطلاع الرقابي الشامل على المراسلات الرسمية المتبادلة
  if (letter.caseStep || isCaseRequest(letter)) {
    return letter.sourceOfficeId === officeId || (letter.status === 'sent' && letter.receivedOffices.includes(officeId));
  }
  if (officeId === 'governor_office') {
    return true;
  }
  if (letter.sourceOfficeId === officeId) {
    return true;
  }
  if (letter.status === 'sent' && letter.receivedOffices.includes(officeId)) {
    return true;
  }
  return false;
}

/**
 * الحصول على مراسلة محددة مع التحقق الأمني
 */
export async function getLetterById(letterId: string, caller: AppUser): Promise<Letter | null> {
  let letter: Letter | null = null;
  if (isCloudFirestoreAvailable()) {
    try {
      const db = getAdminFirestore();
      const docSnap = await db.collection('letters').doc(letterId).get();
      if (docSnap.exists) {
        letter = docSnap.data() as Letter;
      }
    } catch {
      // Quiet fallback
    }
  }

  if (!letter && !postgres) {
    letter = localLettersMap.get(letterId) || null;
  }

  if (!letter) {
    return null;
  }

  // إذا لم يكن لمكتب المستخدم صلاحية الوصول، نعيد null ليتحول إلى 404
  if (!canUserAccessLetter(letter, caller)) {
    return null;
  }

  return structuredClone(letter);
}

/**
 * التحقق العام من صحة المراسلة (للجمهور أو الجهات دون الحاجة لتسجيل دخول)
 */
export async function verifyLetterByReference(ref: string): Promise<{
  isValid: boolean;
  letter?: {
    referenceNumber: string;
    title: string;
    sourceOfficeId: OfficeId;
    status: string;
    sentAt?: string;
    digitalSignature?: any;
    priority?: string;
  };
}> {
  const cleanRef = ref.trim().toUpperCase();
  const candidates = postgres
    ? (await postgres.documents.collection('letters').where('referenceNumber', '==', cleanRef).get()).docs.map(doc => doc.data() as unknown as Letter)
    : localLettersMap.values();
  for (const letter of candidates) {
    if (letter.referenceNumber.toUpperCase() === cleanRef && letter.status === 'sent' && !letter.caseStep && !isCaseRequest(letter)) {
      return {
        isValid: true,
        letter: {
          referenceNumber: letter.referenceNumber,
          title: !letter.confidentiality || letter.confidentiality === 'normal' ? letter.title : 'موضوع محجوب',
          sourceOfficeId: letter.sourceOfficeId,
          status: letter.status,
          sentAt: letter.sentAt,
          digitalSignature: letter.digitalSignature && (!letter.confidentiality || letter.confidentiality === 'normal') ? { signedByName: letter.digitalSignature.signedByName, signatureHash: letter.digitalSignature.signatureHash } : undefined,
          priority: letter.priority,
        },
      };
    }
  }
  return { isValid: false };
}

/**
 * جلب قائمة المرفقات لمراسلة محددة
 */
export async function getAttachmentsForLetter(letterId: string, strict = false): Promise<Attachment[]> {
  if (isCloudFirestoreAvailable()) {
    try {
      const db = getAdminFirestore();
      const snap = await db.collection('letters').doc(letterId).collection('attachments').get();
      if (postgres || strict || !snap.empty) {
        return snap.docs.map((d: any) => d.data() as Attachment);
      }
    } catch (error) {
      if (postgres || strict) throw error;
      // Quiet fallback
    }
  }

  return localAttachmentsMap.get(letterId) || [];
}

/**
 * إنشاء مسودة مراسلة جديدة مع دعم الأولويات ودرجات السرية ومواعيد الاستحقاق
 */
type DraftPayload = {
    title: string;
    body: string;
    destinationOfficeId: OfficeId;
    priority?: LetterPriority;
    confidentiality?: ConfidentialityLevel;
    dueDate?: string;
    isCircular?: boolean;
    caseTemplate?: CaseTemplate;
    paperIntake?: PaperIntake;
  };

export function buildDraftLetter(caller: AppUser, payload: DraftPayload, refNumber: string): Letter {
  const cleanTitle = (payload.title || '').trim();
  const cleanBody = (payload.body || '').trim();

  if (!cleanTitle || cleanTitle.length > 180) {
    throw { status: 400, message: 'عنوان المراسلة مطلوب ويجب ألا يتجاوز 180 حرفاً' };
  }

  if (!cleanBody || cleanBody.length > 12000) {
    throw { status: 400, message: 'نص المراسلة مطلوب ويجب ألا يتجاوز 12,000 حرف' };
  }

  if (payload.destinationOfficeId === caller.officeId && !payload.isCircular) {
    throw { status: 400, message: 'يجب أن يكون المكتب المستلم مختلفاً عن المكتب المصدر' };
  }

  const letterId = crypto.randomUUID();
  const now = new Date().toISOString();

  return {
    id: letterId,
    referenceNumber: refNumber,
    title: cleanTitle,
    body: cleanBody,
    authorUid: caller.uid,
    authorName: caller.displayName,
    sourceOfficeId: caller.officeId,
    originalDestinationOfficeId: payload.destinationOfficeId,
    status: 'draft',
    receivedOffices: [],
    archivedOffices: [],
    priority: payload.priority || 'normal',
    confidentiality: payload.confidentiality || 'normal',
    dueDate: payload.dueDate,
    isCircular: Boolean(payload.isCircular),
    directives: [],
    createdAt: now,
    updatedAt: now,
  };
}

export function cleanLetter(letter: Letter): Letter {
  return Object.fromEntries(Object.entries(letter).filter(([, value]) => value !== undefined)) as unknown as Letter;
}

async function persistLetter(
  letter: Letter,
  caller: AppUser,
  action: AuditAction,
  details: string,
  previousUpdatedAt?: string,
  recipients: OfficeId[] = []
): Promise<Letter> {
  const clean = cleanLetter(letter);
  if (previousUpdatedAt && clean.updatedAt <= previousUpdatedAt) {
    clean.updatedAt = new Date(Date.parse(previousUpdatedAt) + 1).toISOString();
  }
  const events = [
    makeAuditEvent(caller.officeId, caller, action, clean.id, clean.referenceNumber, details),
    ...recipients.map(office => makeAuditEvent(office, caller, 'letter_received', clean.id, clean.referenceNumber)),
  ];
  if (isCloudFirestoreAvailable()) {
    const db: FirebaseFirestore.Firestore = getAdminFirestore();
    try {
      await db.runTransaction(async transaction => {
        if ((action === 'letter_approved' || action === 'letter_returned') && !(await canApprove(caller, transaction))) {
          throw { status: 403, message: 'تفويض الاعتماد غير متاح' };
        }
        const ref = db.collection('letters').doc(clean.id);
        if (previousUpdatedAt !== undefined) {
          const current = (await transaction.get(ref)).data() as Letter | undefined;
          if (!current || current.updatedAt !== previousUpdatedAt || current.caseStep) {
            throw { status: 409, message: 'تغيّرت المراسلة. حدّث الصفحة وأعد المحاولة.' };
          }
          transaction.set(ref, clean);
        } else {
          transaction.create(ref, clean);
        }
        for (const event of events) transaction.create(db.collection('auditEvents').doc(event.id), event);
      });
    } catch (error) {
      if ([403, 409].includes((error as { status?: number }).status ?? 0)) throw error;
      console.error('Could not persist letter', clean.id, action, error);
      throw { status: 503, message: 'تعذّر حفظ المراسلة. أعد المحاولة.' };
    }
  } else if (process.env.NODE_ENV === 'production') {
    throw { status: 503, message: 'خدمة حفظ المراسلات غير متاحة.' };
  }
  localLettersMap.set(clean.id, clean);
  for (const event of events) rememberAuditEvent(event);
  return clean;
}

function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().startsWith(value);
}

export async function createDraftLetter(caller: AppUser, payload: DraftPayload): Promise<Letter> {
  if (caller.officeId === INTERNAL_FINANCE || payload.destinationOfficeId === INTERNAL_FINANCE) {
    throw { status: 403, message: 'مراسلات مالية مكتب المحافظ تُنشأ من داخل المعاملة' };
  }
  if (payload.caseTemplate !== undefined && (!Object.hasOwn(caseTemplates, payload.caseTemplate)
    || payload.destinationOfficeId !== 'governor_office' || payload.isCircular)) {
    throw { status: 400, message: 'قالب المعاملة يتطلب إرسال الطلب إلى مكتب المحافظ' };
  }
  if (payload.dueDate && !isCalendarDate(payload.dueDate)) {
    throw { status: 400, message: 'تاريخ الاستحقاق غير صالح' };
  }
  const paper = payload.paperIntake;
  if (paper && (typeof paper.sender !== 'string' || !paper.sender.trim() || paper.sender.length > 180
    || typeof paper.reference !== 'string' || !paper.reference.trim() || paper.reference.length > 80
    || !isCalendarDate(paper.receivedOn) || payload.isCircular)) {
    throw { status: 400, message: 'بيانات الوارد الورقي أو تاريخ استلامه غير صالح' };
  }
  const refNumber = await getNextReferenceNumber(true);
  const newLetter = buildDraftLetter(caller, payload, refNumber);
  if (payload.caseTemplate) newLetter.caseTemplate = payload.caseTemplate;
  if (paper) newLetter.paperIntake = { sender: paper.sender.trim(), reference: paper.reference.trim(), receivedOn: paper.receivedOn };
  const isRequest = isCaseRequest(newLetter);
  const letterId = newLetter.id;
  const details = `إنشاء مسودة ${payload.isCircular ? 'تعميم عام' : 'مراسلة رسمية'} برقم مرجعي ${refNumber} بأولوية (${newLetter.priority}) وسرية (${newLetter.confidentiality})`;
  if (isRequest) {
    newLetter.caseId = letterId;
    newLetter.caseStep = 'request';
    return saveCaseLetter(newLetter, caller, 'letter_created', details);
  }

  return persistLetter(newLetter, caller, 'letter_created', details);
}

/**
 * تعديل مسودة مراسلة
 */
export async function updateDraftLetter(
  letterId: string,
  caller: AppUser,
  payload: {
    title: string;
    body: string;
    destinationOfficeId: OfficeId;
    priority?: LetterPriority;
    confidentiality?: ConfidentialityLevel;
    dueDate?: string;
    isCircular?: boolean;
  }
): Promise<Letter> {
  const letter = await getLetterById(letterId, caller);
  if (!letter) {
    throw { status: 404, message: 'المراسلة غير موجودة' };
  }

  if (letter.status !== 'draft') {
    throw { status: 400, message: 'لا يمكن تعديل المراسلة إلا أثناء مرحلة المسودة (draft)' };
  }

  if (letter.authorUid !== caller.uid) {
    throw { status: 403, message: 'غير مصرح لك بتعديل هذه المسودة؛ التعديل مقتصر على كاتب المسودة نفسه' };
  }

  const cleanTitle = (payload.title || '').trim();
  const cleanBody = (payload.body || '').trim();

  if (!cleanTitle || cleanTitle.length > 180) {
    throw { status: 400, message: 'عنوان المراسلة مطلوب ويجب ألا يتجاوز 180 حرفاً' };
  }

  if (!cleanBody || cleanBody.length > 12000) {
    throw { status: 400, message: 'نص المراسلة مطلوب ويجب ألا يتجاوز 12,000 حرف' };
  }

  if (payload.destinationOfficeId === caller.officeId && !payload.isCircular) {
    throw { status: 400, message: 'يجب أن يكون المكتب المستلم مختلفاً عن المكتب المصدر' };
  }

  if (letter.paperIntake && payload.isCircular) {
    throw { status: 400, message: 'لا يمكن تحويل القيد الورقي إلى تعميم' };
  }
  if (letter.caseStep && (payload.destinationOfficeId !== letter.originalDestinationOfficeId || payload.isCircular)) {
    throw { status: 400, message: 'لا يمكن تغيير وجهة مراسلة المعاملة أو تحويلها إلى تعميم' };
  }
  if (!letter.caseStep && (caller.officeId === INTERNAL_FINANCE || payload.destinationOfficeId === INTERNAL_FINANCE)) {
    throw { status: 403, message: 'مراسلات مالية مكتب المحافظ تُنشأ من داخل المعاملة' };
  }

  const previousUpdatedAt = letter.updatedAt;
  letter.title = cleanTitle;
  letter.body = cleanBody;
  letter.originalDestinationOfficeId = payload.destinationOfficeId;
  if (payload.priority) letter.priority = payload.priority;
  if (payload.confidentiality) letter.confidentiality = payload.confidentiality;
  if (payload.dueDate !== undefined) {
    if (payload.dueDate && !isCalendarDate(payload.dueDate)) throw { status: 400, message: 'تاريخ الاستحقاق غير صالح' };
    letter.dueDate = payload.dueDate;
  }
  if (payload.isCircular !== undefined) letter.isCircular = payload.isCircular;
  letter.updatedAt = new Date().toISOString();

  if (letter.caseStep) return saveCaseLetter(letter, caller, 'letter_updated', 'تعديل المسودة');

  return persistLetter(letter, caller, 'letter_updated', `تعديل مسودة المراسلة ${letter.referenceNumber}`, previousUpdatedAt);
}

/**
 * إحالة المسودة للاعتماد (draft -> pending)
 */
export async function submitLetterForApproval(letterId: string, caller: AppUser): Promise<Letter> {
  const letter = await getLetterById(letterId, caller);
  if (!letter) {
    throw { status: 404, message: 'المراسلة غير موجودة' };
  }

  if (letter.status !== 'draft') {
    throw { status: 400, message: 'المراسلة ليست في حالة مسودة للإحالة' };
  }

  if (letter.authorUid !== caller.uid) {
    throw { status: 403, message: 'لا يمكن إحالة المسودة للاعتماد إلا من قبل كاتبها' };
  }

  if (letter.paperIntake && !(await getAttachmentsForLetter(letter.id, Boolean(letter.caseStep || letter.paperIntake))).length) {
    throw { status: 400, message: 'أرفق صورة ممسوحة من الوارد الورقي قبل الإحالة للاعتماد' };
  }
  const previousUpdatedAt = letter.updatedAt;
  letter.status = 'pending';
  letter.submittedAt = new Date().toISOString();
  letter.updatedAt = letter.submittedAt;

  if (letter.caseStep) return saveCaseLetter(letter, caller, 'letter_submitted', 'إحالة المراسلة للاعتماد');

  return persistLetter(letter, caller, 'letter_submitted', `إحالة المراسلة ${letter.referenceNumber} للاعتماد من مدير المكتب`, previousUpdatedAt);
}

/**
 * إرجاع المراسلة من قيد الاعتماد إلى مسودة مع ملاحظة (pending -> draft)
 */
export async function returnLetterToDraft(
  letterId: string,
  caller: AppUser,
  note: string
): Promise<Letter> {
  const letter = await getLetterById(letterId, caller);
  if (!letter) {
    throw { status: 404, message: 'المراسلة غير موجودة' };
  }

  if (letter.sourceOfficeId !== caller.officeId || !(await canApprove(caller))) {
    throw { status: 403, message: 'إرجاع المراسلة للاستدراك مقتصر على مدير المكتب المصدر' };
  }

  if (letter.status !== 'pending') {
    throw { status: 400, message: 'المراسلة ليست قيد الاعتماد لتتم إعادتها لمسودة' };
  }

  const cleanNote = (note || '').trim();
  if (!cleanNote) {
    throw { status: 400, message: 'يجب تقديم ملاحظة توضح سبب الإعادة لصاحب المسودة' };
  }

  const previousUpdatedAt = letter.updatedAt;
  letter.status = 'draft';
  letter.returnNote = cleanNote;
  letter.updatedAt = new Date().toISOString();

  if (letter.caseStep) return saveCaseLetter(letter, caller, 'letter_returned', 'إعادة المراسلة إلى مسودة');

  return persistLetter(letter, caller, 'letter_returned', `إعادة المراسلة لمسودة مع ملاحظة المدير: ${cleanNote}`, previousUpdatedAt);
}

// An internal digest detects changes before dispatch. It is not a digital signature.
const digestVersion = 'SHA-256 / approval-v1';
async function approvalDigest(letter: Letter, approver: string, at: string, snapshot?: Attachment[]) {
  const files = snapshot ?? await getAttachmentsForLetter(letter.id, true);
  const manifest = [];
  for (const file of [...files].sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)) {
    const data = await getPrivateAttachmentStream(file.storagePath, file.id);
    if (!data) throw { status: 409, message: 'تعذر التحقق من مرفق المراسلة' };
    const hash = crypto.createHash('sha256');
    for await (const chunk of data.stream) hash.update(chunk);
    manifest.push([file.id, file.fileName, file.fileType, hash.digest('hex')]);
  }
  const paper = letter.paperIntake;
  const content = [digestVersion, letter.id, letter.referenceNumber, letter.title, letter.body,
    letter.authorUid, letter.sourceOfficeId, letter.originalDestinationOfficeId,
    Boolean(letter.isCircular), letter.priority, letter.confidentiality, letter.dueDate,
    paper ? [paper.sender, paper.reference, paper.receivedOn] : null, approver, at, manifest];
  return 'ABY-SIG-' + crypto.createHash('sha256').update(JSON.stringify(content)).digest('hex').toUpperCase();
}

export async function requireCurrentApproval(letter: Letter, snapshot?: Attachment[]): Promise<void> {
  const approval = letter.digitalSignature;
  if (approval?.algorithm !== digestVersion || typeof approval.signedByUid !== 'string' ||
      !approval.signedByUid.trim() || approval.officeId !== letter.sourceOfficeId ||
      typeof approval.signedAt !== 'string' || approval.signedAt !== letter.approvedAt ||
      !Number.isFinite(Date.parse(approval.signedAt)) || typeof approval.signatureHash !== 'string' ||
      !/^ABY-SIG-[A-F0-9]{64}$/.test(approval.signatureHash)) {
    throw { status: 409, message: 'تعذر التحقق من سجل الاعتماد. يلزم مراجعة المراسلة وإعادة اعتمادها قبل الإرسال.' };
  }
  if (approval.signatureHash !== await approvalDigest(letter, approval.signedByUid, approval.signedAt, snapshot)) {
    throw { status: 409, message: 'تغير محتوى المراسلة أو مرفقاتها بعد الاعتماد' };
  }
}

export async function approveLetter(letterId: string, caller: AppUser): Promise<Letter> {
  const letter = await getLetterById(letterId, caller);
  if (!letter) {
    throw { status: 404, message: 'المراسلة غير موجودة' };
  }

  if (letter.sourceOfficeId !== caller.officeId || !(await canApprove(caller))) {
    throw { status: 403, message: 'اعتماد المراسلة مقتصر على مدير المكتب المصدر' };
  }

  if (letter.status !== 'pending') {
    throw { status: 400, message: 'المراسلة ليست في حالة قيد الاعتماد ليتم اعتمادها' };
  }

  const now = new Date().toISOString();

  // استخراج المسمى الوظيفي الرسمي المعتمد للمدير بحسب المكتب
  let managerTitle = 'مدير عام الإدارة المختصة بمحافظة أبين';
  if (caller.officeId === 'governor_office') {
    managerTitle = 'محافظ محافظة أبين - رئيس المجلس المحلي بالمحافظة';
  } else if (caller.officeId === 'education') {
    managerTitle = 'مدير عام مكتب التربية والتعليم بمحافظة أبين';
  } else if (caller.officeId === 'health') {
    managerTitle = 'مدير عام مكتب الصحة العامة والسكان بمحافظة أبين';
  } else if (caller.officeId === INTERNAL_FINANCE) {
    managerTitle = 'مدير مالية مكتب المحافظ';
  } else if (caller.officeId === 'finance') {
    managerTitle = 'مدير عام مكتب المالية بمحافظة أبين';
  } else if (caller.officeId === 'public_works') {
    managerTitle = 'مدير عام مكتب الأشغال العامة والطرق بمحافظة أبين';
  } else if (caller.officeId === 'agriculture') {
    managerTitle = 'مدير عام مكتب الزراعة والري بمحافظة أبين';
  } else if (caller.officeId === 'planning') {
    managerTitle = 'مدير عام مكتب التخطيط والتعاون الدولي بمحافظة أبين';
  } else if (caller.officeId === 'security') {
    managerTitle = 'مدير عام الأمن والشرطة بمحافظة أبين';
  } else if (caller.officeId.startsWith('dir_')) {
    managerTitle = 'مدير عام المديرية - رئيس المجلس المحلي';
  }

  if (caller.role !== 'manager') managerTitle = 'مفوّض بالاعتماد عن المكتب المصدر';

  // Stable internal identifier for the approval record.
  const certSerial = `APPROVER-${crypto
    .createHash('sha256')
    .update(`${caller.uid}|${caller.email}|ABYAN-GOV`)
    .digest('hex')
    .substring(0, 10)
    .toUpperCase()}`;

  const signatureHash = await approvalDigest(letter, caller.uid, now);
  const previousUpdatedAt = letter.updatedAt;
  letter.status = 'approved';
  letter.approvedAt = now;
  delete letter.returnNote;
  letter.updatedAt = now;
  letter.digitalSignature = {
    signedByName: caller.displayName,
    signedByUid: caller.uid,
    signedByEmail: caller.email,
    signedByRole: caller.role === 'manager' ? 'مدير المكتب (Manager)' : 'مفوّض بالاعتماد',
    signerTitle: managerTitle,
    officeId: caller.officeId,
    signedAt: now,
    signatureHash,
    certificateSerial: certSerial,
    algorithm: digestVersion,
    ...(!letter.caseStep && !isCaseRequest(letter) ? { verificationUrl: `/?verify=${letter.referenceNumber}` } : {}),
  };

  if (letter.caseStep) return saveCaseLetter(letter, caller, 'letter_approved', 'اعتماد المراسلة');

  return persistLetter(letter, caller, 'letter_approved', `اعتماد المراسلة ${letter.referenceNumber} ببصمة سجل الاعتماد: ${letter.digitalSignature.signatureHash}`, previousUpdatedAt);
}

/**
 * إرسال المراسلة المعتمدة إلى المكتب المستلم أو تعميمها (approved -> sent)
 */
export async function sendLetter(
  letterId: string,
  caller: AppUser,
  allOffices?: OfficeId[]
): Promise<Letter> {
  const letter = await getLetterById(letterId, caller);
  if (!letter) {
    throw { status: 404, message: 'المراسلة غير موجودة' };
  }

  if (letter.sourceOfficeId !== caller.officeId) {
    throw { status: 403, message: 'لا يمكن إرسال المراسلة إلا من قبل أعضاء المكتب المصدر المخولين' };
  }

  if (caller.role !== 'clerk' && caller.role !== 'manager') {
    throw { status: 403, message: 'غير مصرح لك بإرسال المراسلات' };
  }

  if (caller.role !== 'manager' && caller.uid !== letter.authorUid) {
    throw { status: 403, message: 'الإرسال مقتصر على المؤلف أو مدير المكتب المصدر' };
  }
  if (letter.paperIntake && letter.isCircular) throw { status: 400, message: 'لا يمكن تعميم قيد ورقي' };
  if (letter.caseStep || isCaseRequest(letter)) {
    const result = await sendCaseLetter(letterId, caller);
    if (result.newlySent) notifyRecipients(result.letter);
    return result.letter;
  }

  if (letter.status !== 'approved') {
    throw { status: 400, message: 'يجب اعتماد المراسلة أولاً من مدير المكتب قبل إرسالها' };
  }
  await requireCurrentApproval(letter);

  const destination = letter.originalDestinationOfficeId;
  if (!letter.isCircular && allOffices && !allOffices.includes(destination)) throw {status:400, message:'الجهة المستلمة غير نشطة'};
  const now = new Date().toISOString();

  const previousUpdatedAt = letter.updatedAt;
  letter.status = 'sent';
  letter.sentAt = now;
  letter.updatedAt = now;

  // في حال كان الخطاب تعميماً صادراً، يتم توزيعه لجميع المكاتب والمديريات
  if (letter.isCircular && allOffices && allOffices.length > 0) {
    for (const off of allOffices) {
      if (off !== INTERNAL_FINANCE && off !== letter.sourceOfficeId && !letter.receivedOffices.includes(off)) {
        letter.receivedOffices.push(off);
      }
    }
  } else {
    if (!letter.receivedOffices.includes(destination)) {
      letter.receivedOffices.push(destination);
    }
  }

  const sent = await persistLetter(
    letter, caller, letter.isCircular ? 'circular_issued' : 'letter_sent',
    `إرسال المراسلة ${letter.referenceNumber}`, previousUpdatedAt, letter.receivedOffices
  );

  notifyRecipients(sent);

  return sent;
}

function notifyRecipients(letter: Letter): void {
  if (postgres) return;
  // إرسال إشعارات لحظية للمكاتب المستلمة
  for (const recOff of letter.receivedOffices) {
    localNotifications.unshift({
      id: crypto.randomUUID(),
      officeId: recOff,
      title: letter.isCircular ? 'تعميم رسمي عام جديد' : 'مراسلة واردة رسمية جديدة',
      message: `${letter.title} (المرجع: ${letter.referenceNumber})`,
      letterId: letter.id,
      letterReference: letter.referenceNumber,
      type: letter.priority === 'urgent' || letter.priority === 'top_urgent' ? 'urgent' : 'incoming',
      isRead: false,
      createdAt: letter.sentAt ?? letter.updatedAt,
    });
  }
}

/**
 * إضافة تأشيرة / توجيه إداري داخلي على المراسلة
 */
export async function addDirectiveToLetter(
  letterId: string,
  caller: AppUser,
  payload: {
    targetDepartment: string;
    directiveType: DirectiveType;
    notes: string;
  }
): Promise<Letter> {
  const letter = await getLetterById(letterId, caller);
  if (!letter) {
    throw { status: 404, message: 'المراسلة غير موجودة أو غير مصرح لك بها' };
  }

  if (caller.role !== 'manager' && caller.role !== 'clerk') {
    throw { status: 403, message: 'إضافة التوجيهات والتأشيرات مقتصرة على مدير المكتب وموظفي التنسيق' };
  }

  const cleanNotes = (payload.notes || '').trim();
  if (!cleanNotes) {
    throw { status: 400, message: 'نص التوجيه الإداري مطلوب' };
  }

  const newDirective: Directive = {
    id: crypto.randomUUID(),
    authorUid: caller.uid,
    authorName: caller.displayName,
    targetDepartment: payload.targetDepartment || 'القسم المختص',
    directiveType: payload.directiveType || 'implement',
    notes: cleanNotes,
    createdAt: new Date().toISOString(),
  };

  const previousUpdatedAt = letter.updatedAt;
  if (!letter.directives) {
    letter.directives = [];
  }
  letter.directives.push(newDirective);
  letter.updatedAt = newDirective.createdAt;

  if (letter.caseStep) return saveCaseLetter(letter, caller, 'directive_added', 'إضافة توجيه إلى المراسلة');

  return persistLetter(letter, caller, 'directive_added', `إضافة تأشيرة إدارية (${newDirective.directiveType}) موجهة إلى: ${newDirective.targetDepartment}`, previousUpdatedAt);
}

/**
 * إحالة المراسلة الواردة إلى مكتب إضافي (Inter-Office Forwarding)
 */
export async function forwardLetter(
  letterId: string,
  caller: AppUser,
  targetOfficeId: OfficeId
): Promise<Letter> {
  const letter = await getLetterById(letterId, caller);
  if (!letter) {
    throw { status: 404, message: 'المراسلة غير موجودة' };
  }

  if (letter.caseStep || isCaseRequest(letter) || targetOfficeId === INTERNAL_FINANCE) {
    throw { status: 403, message: 'استخدم إجراءات المعاملة للتواصل مع مالية مكتب المحافظ' };
  }

  if (letter.status !== 'sent') {
    throw { status: 400, message: 'لا يمكن إحالة مراسلة لم يتم إرسالها بعد' };
  }

  // التحقق من أن المنفذ مدير مكتب استلم المراسلة
  if (caller.role !== 'manager' || !letter.receivedOffices.includes(caller.officeId)) {
    throw { status: 403, message: 'الإحالة مقتصرة حصراً على مدير مكتب استلم المراسلة' };
  }

  // التحقق من أن الوجهة مكتب جديد مختلف عن المصدر
  if (targetOfficeId === letter.sourceOfficeId) {
    throw { status: 400, message: 'لا يمكن إحالة المراسلة إلى مكتب المصدر الذي أصدرها' };
  }

  if (targetOfficeId === caller.officeId) {
    throw { status: 400, message: 'لا يمكن إحالة المراسلة إلى نفس مكتبك' };
  }

  if (letter.receivedOffices.includes(targetOfficeId)) {
    throw { status: 400, message: 'المراسلة محالة ومستلمة مسبقاً لدى هذا المكتب' };
  }

  const previousUpdatedAt = letter.updatedAt;
  letter.receivedOffices.push(targetOfficeId);
  letter.updatedAt = new Date().toISOString();

  const forwarded = await persistLetter(letter, caller, 'letter_forwarded', `إحالة المراسلة ${letter.referenceNumber} إلى مكتب ${targetOfficeId}`, previousUpdatedAt, [targetOfficeId]);

  // إشعار المعاينة المحلية للمكتب المحال إليه
  if (!postgres) localNotifications.unshift({
    id: crypto.randomUUID(),
    officeId: targetOfficeId,
    title: 'مراسلة محالة جديدة',
    message: `أحال مدير ${caller.officeId} المراسلة: ${letter.title}`,
    letterId: letter.id,
    letterReference: letter.referenceNumber,
    type: 'incoming',
    isRead: false,
    createdAt: new Date().toISOString(),
  });

  return forwarded;
}

/**
 * أرشفة المراسلة لمكتب المستخدم فقط
 */
export async function archiveLetter(letterId: string, caller: AppUser): Promise<Letter> {
  const letter = await getLetterById(letterId, caller);
  if (!letter) {
    throw { status: 404, message: 'المراسلة غير موجودة' };
  }

  if (caller.role !== 'manager' && caller.role !== 'clerk') {
    throw { status: 403, message: 'الأرشفة مقتصرة على مدير المكتب أو موظف المراسلات' };
  }

  const previousUpdatedAt = letter.updatedAt;
  if (!letter.archivedOffices.includes(caller.officeId)) {
    letter.archivedOffices.push(caller.officeId);
  }

  if (letter.caseStep) return saveCaseLetter(letter, caller, 'letter_archived', 'أرشفة المراسلة');

  return persistLetter(letter, caller, 'letter_archived', `أرشفة المراسلة ${letter.referenceNumber} في أرشيف مكتب ${caller.officeId}`, previousUpdatedAt);
}

/**
 * استعادة المراسلة من أرشيف مكتب المستخدم
 */
export async function unarchiveLetter(letterId: string, caller: AppUser): Promise<Letter> {
  const letter = await getLetterById(letterId, caller);
  if (!letter) {
    throw { status: 404, message: 'المراسلة غير موجودة' };
  }

  if (caller.role !== 'manager' && caller.role !== 'clerk') {
    throw { status: 403, message: 'الاستعادة من الأرشيف مقتصرة على مدير المكتب وموظف المراسلات' };
  }

  const previousUpdatedAt = letter.updatedAt;
  letter.archivedOffices = letter.archivedOffices.filter(o => o !== caller.officeId);

  if (letter.caseStep) return saveCaseLetter(letter, caller, 'letter_unarchived', 'استعادة المراسلة من الأرشيف');

  return persistLetter(letter, caller, 'letter_unarchived', `استعادة المراسلة ${letter.referenceNumber} من أرشيف مكتب ${caller.officeId} إلى الصندوق النشط`, previousUpdatedAt);
}

/**
 * استعلام المراسلات بحسب الصندوق (الوارد، الصادر، الأرشيف) مع البحث النصي
 */
export async function listLetters(
  caller: AppUser,
  params: {
    box: 'inbox' | 'outbox' | 'archive';
    search?: string;
    priority?: string;
    limit?: number;
    recipient?: string;
    status?: string;
  }
): Promise<Letter[]> {
  const limitCount = params.limit || 100;
  // Match Arabic-Indic, Eastern Arabic-Indic and Latin digits in either
  // direction without rewriting the archived document or its reference.
  const searchText = (value: string) => {
    const lower = value.toLowerCase();
    return params.box === 'archive'
      ? lower.replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) % 16))
      : lower;
  };
  const search = searchText((params.search || '').trim());
  let results: Letter[] = [];

  if (isCloudFirestoreAvailable()) {
    try {
      const db = getAdminFirestore();
      let query: FirebaseFirestore.Query = db.collection('letters');

      if (canAdministerPlatform(caller)) {
        // The administrator reads all offices; box filtering is applied below.
      } else if (params.box === 'inbox') {
        query = query
          .where('status', '==', 'sent')
          .where('receivedOffices', 'array-contains', caller.officeId);
      } else if (params.box === 'outbox') {
        query = query.where('sourceOfficeId', '==', caller.officeId);
      } else {
        query = query.where('archivedOffices', 'array-contains', caller.officeId);
      }

      const snap = await query.get();
      if (!snap.empty) {
        results = snap.docs.map(d => d.data() as Letter);
      }
    } catch {
      if (postgres) throw { status: 503, message: 'خدمة المراسلات غير متاحة مؤقتًا' };
    }
  }

  if (!postgres && results.length === 0) {
    results = Array.from(localLettersMap.values());
  }

  // تطبيق قيود الأمان والصناديق والأرشفة الصارمة
  results = results.filter((letter) => {
    // التحقق من صلاحية وصول المكتب
    if (!canUserAccessLetter(letter, caller)) {
      return false;
    }

    if (canAdministerPlatform(caller)) {
      if (params.box === 'archive') return letter.archivedOffices.length > 0;
      return params.box === 'outbox' || letter.status === 'sent';
    }
    const isArchivedByOffice = letter.archivedOffices.includes(caller.officeId);

    if (params.box === 'archive') {
      return isArchivedByOffice;
    }

    // إذا لم يكن الصندوق هو الأرشيف، نستبعد المراسلات المؤرشفة لهذا المكتب
    if (isArchivedByOffice) {
      return false;
    }

    if (params.box === 'inbox') {
      return letter.status === 'sent' && letter.receivedOffices.includes(caller.officeId);
    }

    if (params.box === 'outbox') {
      return letter.sourceOfficeId === caller.officeId;
    }

    return false;
  });

  // تصفية الأولوية إن وُجدت
  if (params.priority && params.priority !== 'all') {
    results = results.filter(l => (l.priority || 'normal') === params.priority);
  }

  if (params.status && params.status !== 'all') results = results.filter(l => l.status === params.status);
  if (params.recipient && params.recipient !== 'all') {
    results = results.filter(l => l.originalDestinationOfficeId === params.recipient ||
      (l.isCircular && l.receivedOffices.includes(params.recipient!)));
  }

  // تصفية البحث النصي داخل النطاق المصرح
  if (search) {
    results = results.filter(
      (letter) =>
        searchText(letter.referenceNumber).includes(search) ||
        searchText(letter.title).includes(search) ||
        searchText(letter.body).includes(search) ||
        (letter.paperIntake && (searchText(letter.paperIntake.reference).includes(search) || searchText(letter.paperIntake.sender).includes(search))) ||
        (letter.directives && letter.directives.some(d => searchText(d.notes).includes(search)))
    );
  }

  // ترتيب زمني تنازلي
  results.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime() || a.id.localeCompare(b.id));

  return results.slice(0, limitCount);
}

/**
 * جلب الإشعارات اللحظية لمكتب المستخدم
 */
export function getNotificationsForOffice(officeId: OfficeId): AppNotification[] {
  return localNotifications
    .filter(n => n.officeId === officeId)
    .slice(0, 20);
}

/**
 * تحديث حالة الإشعار إلى مقروء
 */
export function markNotificationRead(id: string, officeId: OfficeId): boolean {
  const notif = localNotifications.find(n => n.id === id && n.officeId === officeId);
  if (!notif) return false;
  notif.isRead = true;
  return true;
}

/**
 * استخراج مؤشرات الأداء والتقارير الإحصائية (Analytics Dashboard)
 */
export async function getAnalyticsSummary(caller: AppUser): Promise<AnalyticsSummary> {
  if (isCloudFirestoreAvailable()) {
    const snapshot = await getAdminFirestore().collection('letters').get();
    localLettersMap.clear();
    snapshot.docs.forEach((doc: FirebaseFirestore.QueryDocumentSnapshot) => localLettersMap.set(doc.id, doc.data() as Letter));
  }
  const letters = Array.from(localLettersMap.values()).filter(l => canUserAccessLetter(l, caller));

  const inboxCount = letters.filter(
    l => l.status === 'sent' && (canAdministerPlatform(caller) || l.receivedOffices.includes(caller.officeId)) && !l.archivedOffices.includes(caller.officeId)
  ).length;

  const outboxCount = letters.filter(
    l => (canAdministerPlatform(caller) || l.sourceOfficeId === caller.officeId) && !l.archivedOffices.includes(caller.officeId)
  ).length;

  const archivedCount = letters.filter(l => canAdministerPlatform(caller) ? l.archivedOffices.length > 0 : l.archivedOffices.includes(caller.officeId)).length;

  const urgentCount = letters.filter(
    l => (l.priority === 'urgent' || l.priority === 'top_urgent') && !l.archivedOffices.includes(caller.officeId)
  ).length;

  const sentTotal = letters.filter(l => l.status === 'sent').length;
  const completedRate = letters.length > 0 ? Math.round((sentTotal / letters.length) * 100) : 100;

  // Breakdown by status
  const statuses: LetterStatus[] = ['draft', 'pending', 'approved', 'sent'];
  const statusBreakdown = statuses.map(s => ({
    status: s,
    count: letters.filter(l => l.status === s).length,
  }));

  // Breakdown by office
  const officeMap = new Map<OfficeId, number>();
  for (const l of letters) {
    officeMap.set(l.sourceOfficeId, (officeMap.get(l.sourceOfficeId) || 0) + 1);
  }

  const officeBreakdown = Array.from(officeMap.entries()).map(([offId, count]) => ({
    officeId: offId,
    name: offId,
    count,
  }));

  return {
    totalLetters: letters.length,
    inboxCount,
    outboxCount,
    archivedCount,
    urgentCount,
    completedRate,
    officeBreakdown,
    statusBreakdown,
  };
}
