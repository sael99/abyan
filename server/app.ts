import { canAdministerPlatform, isGovernor, isPlatformAdmin } from './platformAccess.js';
import { isAccountOperator, listManagedAccounts, manageAccount } from './accountAdmin.js';
import { enqueueOcr, startArchiveOcr } from './archiveOcr.js';
import { searchArchive } from './archiveSearch.js';
import { getRetentionPolicy, saveRetentionPolicy } from './retentionService.js';
import { canApprove, getDelegationSettings, setDelegation } from './delegationService.js';
import express, { Request, Response } from 'express';
import multer from 'multer';
import { getAuditEventsForOffice, logAuditEvent } from './audit.js';
import { changeCaseAttachment, createCaseDraft, getCaseView, getClarificationAttachment, INTERNAL_FINANCE, isCaseRequest, listWorkItems, recordArchiveAccess, updateArchiveGovernance, updateCaseFollowup, updateCaseSelection } from './caseService.js';
import { getAdminFirestore, getFirebaseStatus, isCloudFirestoreAvailable } from './firebaseAdmin.js';
import {
  addDirectiveToLetter,
  approveLetter,
  archiveLetter,
  createDraftLetter,
  forwardLetter,
  getAnalyticsSummary,
  getAttachmentsForLetter,
  getLetterById,
  getNotificationsForOffice,
  listLetters,
  localAttachmentsMap,
  markNotificationRead,
  returnLetterToDraft,
  sendLetter,
  submitLetterForApproval,
  unarchiveLetter,
  updateDraftLetter,
  verifyLetterByReference,
} from './lettersService.js';
import { AuthenticatedRequest, authenticateToken, requireRole } from './middleware.js';
import {
  deletePrivateAttachment,
  getPrivateAttachmentStream,
  MAX_ATTACHMENTS,
  MAX_FILE_SIZE,
  uploadPrivateAttachment,
  validateMagicBytes,
} from './storage.js';
import { AppUser, Attachment, Office, OfficeId } from './types.js';
import { localUsersMap } from './userService.js';
import { citizenRouter } from './citizen.js';
import { bulletins } from './bulletins.js';
import { portalContentRouter } from './portalContent.js';
import { citizenReviewersRouter } from './citizenGovernance.js';
import { correspondenceTools } from './correspondenceTools.js';
import { postgres } from './postgresServices.js';
import { postgresLogin } from './postgresLogin.js';
import { passwordRoutes } from './passwordRoutes.js';

export const app = express();
if (process.env.ABYAN_TRUST_LOOPBACK_PROXY === 'true') app.set('trust proxy', 'loopback');
startArchiveOcr();

function queueArchiveOcr(attachment: Attachment) {
  void enqueueOcr([attachment]).catch(() => console.warn('Could not queue archive OCR', attachment.id));
}

// Set standard security headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  next();
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE,
  },
});

const singleAttachment = upload.single('file');
const receiveAttachment: express.RequestHandler = (req, res, next) => {
  singleAttachment(req, res, (error: unknown) => {
    if (!(error instanceof multer.MulterError)) return next(error);
    if (error.code === 'LIMIT_FILE_SIZE') {
      res.status(413).json({ error: 'حجم الملف يتجاوز الحد المسموح به (5 ميغابايت)' });
      return;
    }
    res.status(400).json({ error: 'أرسل مرفقًا واحدًا في حقل الملف' });
  });
};

import { OFFICES, saveOffice, getTechnicalSettings, saveTechnicalSettings } from './officeRegistry.js';
export { OFFICES };

// Health and Readiness Check
app.use('/api/citizen', citizenRouter(OFFICES));
app.use('/api/auth', postgresLogin);
app.use(express.json({ limit: '5mb' }));
app.use('/api', passwordRoutes);
app.use('/api', bulletins);
app.use('/api/admin/citizen-reviewers', citizenReviewersRouter());
app.use('/api', portalContentRouter());
if (postgres) app.use('/api', correspondenceTools);

app.get('/api/healthz', (_req: Request, res: Response) => {
  const status = getFirebaseStatus();
  res.json({
    status: 'healthy',
    demoMode: !postgres && process.env.ABYAN_DEMO_MODE === 'true' && process.env.NODE_ENV !== 'production',
    timestamp: new Date().toISOString(),
    firebase: status,
    authentication: postgres ? 'postgres' : 'firebase',
  });
});

function activeOffices() {
  return OFFICES.filter(o => o.isActive !== false).sort((a,b) => a.nameAr.localeCompare(b.nameAr, 'ar') || a.id.localeCompare(b.id));
}
function requireActiveOffice(id: unknown) {
  if (id === 'sensitive_complaints') throw {status:403, message:'تُحال الشكاوى الحساسة عبر مسار المراجعة المقيدة'};
  if (!OFFICES.some(o => o.id === id && o.isActive !== false)) throw {status:400, message:'اختر جهة نشطة من الدليل'};
}
app.get('/api/admin/office-directory', authenticateToken, (req: AuthenticatedRequest,res) => {
  if (!canAdministerPlatform(req.user!)) { res.sendStatus(403); return; }
  res.json({offices:[...OFFICES].sort((a,b)=>a.nameAr.localeCompare(b.nameAr,'ar'))});
});
// System Status and Offices
app.get('/api/status', (_req: Request, res: Response) => {
  const status = getFirebaseStatus();
  res.json({
    status,
    offices: OFFICES,
    timeZone: 'Asia/Aden',
  });
});

app.get('/api/public-settings', async (_req: Request, res: Response) => {
  try { const settings = isCloudFirestoreAvailable() ? (await getAdminFirestore().doc('platform/technical').get()).data() : undefined;
    res.json({ supportContact: settings?.supportContact ?? '', loginNotice: settings?.loginNotice ?? '' });
  } catch { res.status(503).json({ error: 'تعذر تحميل إعدادات البوابة' }); }
});
app.get('/api/admin/settings', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  try { res.json(await getTechnicalSettings(req.user!)); } catch (err: any) { res.status(err.status ?? 503).json({ error: err.message }); }
});
app.put('/api/admin/settings', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  try { await saveTechnicalSettings(req.user!, req.body ?? {}); res.sendStatus(204); } catch (err: any) { res.status(err.status ?? 503).json({ error: err.message }); }
});
app.put('/api/admin/offices', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  try { res.json({ office: await saveOffice(req.user!, req.body ?? {}) }); } catch (err: any) { res.status(err.status ?? 503).json({ error: err.message }); }
});

app.get('/api/offices', (_req: Request, res: Response) => {
  res.set('Cache-Control','no-store').json({ offices: activeOffices() });
});

// Authenticated current user profile
app.get('/api/auth/me', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  res.json({ user: { ...req.user, canDelegatePublishing: !req.mustChangePassword && isPlatformAdmin(req.user!), isGovernor: isGovernor(req.user!), mustChangePassword: req.mustChangePassword === true, canApprove: !req.mustChangePassword && await canApprove(req.user!), canManageAccounts: !req.mustChangePassword && isAccountOperator(req.user!) } });
});

// List letters in a box
app.get('/api/letters', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const box = (req.query.box as 'inbox' | 'outbox' | 'archive') || 'inbox';
    const { search, status, recipient, priority } = req.query;
    const page = Number(req.query.page ?? 1);
    const paged = req.query.page !== undefined || req.query.size !== undefined;
    const size = Number(req.query.size ?? 25);
    const limit = Number(req.query.limit ?? 50);
    if (!['inbox','outbox','archive'].includes(box) || !Number.isSafeInteger(page) || page < 1 || page > 1000000 ||
        ![10,25,50].includes(size) || !Number.isSafeInteger(limit) || limit < 1 ||
        [search,status,recipient,priority].some(v => v !== undefined && typeof v !== 'string')) {
      res.status(400).json({error: 'بيانات التصفية أو الصفحة غير صحيحة'}); return;
    }
    const rows = await listLetters(req.user!, { box, search: search as string, status: status as string,
      priority: priority as string, recipient: recipient as string, limit: paged ? Number.MAX_SAFE_INTEGER : limit });
    if (!paged) { res.json({ letters: rows }); return; }
    res.json({ letters: rows.slice((page-1)*size,page*size), total: rows.length, page, size });
  } catch (err: unknown) {
    const error = err as { status?: number; message?: string };
    res.status(error.status || 500).json({ error: error.message || 'فشل في استعلام المراسلات' });
  }
});

// Create draft letter
app.post(
  '/api/letters',
  authenticateToken,
  requireRole(['clerk', 'manager']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      requireActiveOffice(req.body.destinationOfficeId);
      const letter = await createDraftLetter(req.user!, req.body);
      res.status(201).json({ letter });
    } catch (err: unknown) {
      const error = err as { status?: number; message?: string };
      res.status(error.status || 500).json({ error: error.message || 'فشل في إنشاء مسودة المراسلة' });
    }
  }
);

// Get letter details
app.get('/api/letters/:id', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const letter = await getLetterById(req.params.id, req.user!);
    if (!letter) {
      res.status(404).json({ error: 'المراسلة غير موجودة أو ليس لمكتبك صلاحية الاطلاع عليها' });
      return;
    }

    const attachments = await getAttachmentsForLetter(letter.id, Boolean(letter.caseStep || letter.paperIntake));
    const caseView = letter.caseStep || (letter.status === 'sent' && isCaseRequest(letter))
      ? await getCaseView(letter.id, req.user!) : undefined;
    res.json({ letter, attachments, caseView });
  } catch (err: unknown) {
    const error = err as { status?: number; message?: string };
    res.status(error.status || 500).json({ error: error.message || 'فشل في جلب بيانات المراسلة' });
  }
});

app.get('/api/admin/accounts', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  try { res.json({ accounts: await listManagedAccounts(req.user!) }); }
  catch (err) { const error = err as { status?: number; message?: string }; res.status(error.status ?? 503).json({ error: error.status ? error.message : 'تعذّر تحميل الحسابات' }); }
});
app.put('/api/admin/accounts', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  try { await manageAccount(req.user!, activeOffices(), req.body ?? {}); res.sendStatus(204); }
  catch (err) { const error = err as { status?: number; message?: string }; res.status(error.status ?? 503).json({ error: error.status ? error.message : 'تعذّر حفظ الحساب' }); }
});

app.get('/api/approval-delegation', authenticateToken, requireRole(['manager']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    res.json(await getDelegationSettings(req.user!));
  } catch {
    res.status(503).json({ error: 'تعذّر تحميل إعدادات التفويض' });
  }
});

app.put('/api/approval-delegation', authenticateToken, requireRole(['manager']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    await setDelegation(req.user!, req.body?.delegateUid, req.body?.expiresAt);
    res.sendStatus(204);
  } catch (err: unknown) {
    const error = err as { status?: number; message?: string };
    res.status(error.status || 503).json({ error: error.message || 'تعذّر حفظ التفويض' });
  }
});

app.get('/api/work-items', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  try {
    res.json({ items: await listWorkItems(req.user!) });
  } catch (err: unknown) {
    const error = err as { status?: number };
    res.status(error.status || 500).json({ error: 'تعذّر تحميل الأعمال المطلوبة' });
  }
});

app.get('/api/archive-retention', authenticateToken, requireRole(['manager']), async (req: AuthenticatedRequest, res: Response) => {
  if (req.user!.officeId !== 'governor_office') {
    res.sendStatus(403);
    return;
  }
  try {
    res.json({ policy: await getRetentionPolicy() });
  } catch {
    res.status(503).json({ error: 'تعذّر تحميل سياسة الاحتفاظ' });
  }
});

app.put('/api/archive-retention', authenticateToken, requireRole(['manager']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    await saveRetentionPolicy(req.user!, req.body?.policy);
    res.sendStatus(204);
  } catch (err: unknown) {
    const error = err as { status?: number; message?: string };
    res.status(error.status || 503).json({ error: error.message || 'تعذّر حفظ سياسة الاحتفاظ' });
  }
});

app.get('/api/case-archive', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  try {
    res.json(await searchArchive(req.user!, req.query.search));
  } catch (err: unknown) {
    const error = err as { status?: number; message?: string };
    res.status(error.status || 500).json({ error: error.status === 400 ? error.message : 'تعذّر تحميل الأرشيف الإلكتروني' });
  }
});

app.post('/api/letters/:id/archive-governance', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  try { await updateArchiveGovernance(req.params.id, req.user!, req.body ?? {}); res.sendStatus(204); }
  catch (err) { const error = err as { status?: number; message?: string }; res.status(error.status ?? 503).json({ error: error.status ? error.message : 'تعذّر حفظ إجراء الأرشيف' }); }
});
app.post('/api/letters/:id/archive-view', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  try {
    await recordArchiveAccess(req.params.id, req.user!);
    res.sendStatus(204);
  } catch (err: unknown) {
    const error = err as { status?: number; message?: string };
    res.status(error.status || 500).json({ error: error.message || 'تعذّر فتح الملف الأرشيفي' });
  }
});

app.post('/api/letters/:id/case-followup', authenticateToken, requireRole(['clerk', 'manager']), receiveAttachment,
  async (req: AuthenticatedRequest, res: Response) => {
    const action = req.body?.action;
    if (action !== 'request' && action !== 'respond' && action !== 'acknowledge') {
      res.status(400).json({ error: 'إجراء المتابعة غير صالح' });
      return;
    }
    let attachment: Attachment | undefined;
    try {
      if (req.file) {
        if (action !== 'respond' || !(await getCaseView(req.params.id, req.user!))?.canRespondToClarification) {
          res.status(403).json({ error: 'رفع مرفق الاستكمال مقتصر على مكتب مقدم الطلب' });
          return;
        }
        const validation = validateMagicBytes(req.file.buffer, req.file.mimetype, req.file.originalname);
        if (!validation.valid || !validation.mimeType) {
          res.status(400).json({ error: validation.error || 'نوع المرفق غير مسموح' });
          return;
        }
        const saved = await uploadPrivateAttachment(req.params.id, req.file.buffer, req.file.originalname,
          validation.mimeType, isCloudFirestoreAvailable());
        attachment = {
          ...saved, fileName: req.file.originalname, fileType: validation.mimeType, fileSize: req.file.size,
          uploadedByUid: req.user!.uid, uploadedByName: req.user!.displayName, createdAt: new Date().toISOString(),
        };
      }
      await updateCaseFollowup(req.params.id, req.user!, action, req.body?.message, attachment);
      if (attachment) queueArchiveOcr(attachment);
      res.json({ success: true });
    } catch (err: unknown) {
      if (attachment) await deletePrivateAttachment(attachment.storagePath, attachment.id);
      const error = err as { status?: number; message?: string };
      res.status(error.status || 500).json({ error: error.message || 'تعذّر تحديث المتابعة' });
    }
  }
);

app.get('/api/letters/:id/case-followup/:attachmentId/download', authenticateToken,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const file = await getClarificationAttachment(req.params.id, req.params.attachmentId, req.user!);
      const stream = await getPrivateAttachmentStream(file.storagePath, file.id);
      if (!stream) { res.sendStatus(404); return; }
      res.setHeader('Content-Type', file.fileType);
      res.setHeader('Content-Disposition', "attachment; filename*=UTF-8''" + encodeURIComponent(file.fileName));
      res.setHeader('Cache-Control', 'no-store, private');
      stream.stream.on('error', error => res.destroy(error));
      stream.stream.pipe(res);
    } catch (err: unknown) {
      const error = err as { status?: number; message?: string };
      res.status(error.status || 500).json({ error: error.message || 'تعذّر تنزيل المرفق' });
    }
  }
);

app.post('/api/letters/:id/case-draft', authenticateToken, requireRole(['clerk', 'manager']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const letter = await createCaseDraft(req.params.id, req.user!, req.body ?? {});
      res.status(201).json({ letter });
    } catch (err: unknown) {
      const error = err as { status?: number; message?: string };
      res.status(error.status || 500).json({ error: error.message || 'تعذّر إنشاء مسودة المعاملة' });
    }
  }
);

app.put('/api/letters/:id/case-attachments', authenticateToken, requireRole(['clerk', 'manager']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      await updateCaseSelection(req.params.id, req.user!, req.body?.attachmentIds);
      res.json({ message: 'تم حفظ المرفقات المختارة' });
    } catch (err: unknown) {
      const error = err as { status?: number; message?: string };
      res.status(error.status || 500).json({ error: error.message || 'تعذّر حفظ المرفقات المختارة' });
    }
  }
);

// Update draft letter
app.put(
  '/api/letters/:id',
  authenticateToken,
  requireRole(['clerk', 'manager']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      requireActiveOffice(req.body.destinationOfficeId);
      const letter = await updateDraftLetter(req.params.id, req.user!, req.body);
      res.json({ letter });
    } catch (err: unknown) {
      const error = err as { status?: number; message?: string };
      res.status(error.status || 500).json({ error: error.message || 'فشل في تحديث المسودة' });
    }
  }
);

// Submit letter for approval (draft -> pending)
app.post(
  '/api/letters/:id/submit',
  authenticateToken,
  requireRole(['clerk', 'manager']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const letter = await submitLetterForApproval(req.params.id, req.user!);
      res.json({ letter, message: 'تمت إحالة المراسلة للاعتماد بنجاح' });
    } catch (err: unknown) {
      const error = err as { status?: number; message?: string };
      res.status(error.status || 500).json({ error: error.message || 'فشل في إحالة المراسلة للاعتماد' });
    }
  }
);

// Return letter to draft with note (pending -> draft)
app.post(
  '/api/letters/:id/return',
  authenticateToken,
  requireRole(['manager', 'clerk']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { note } = req.body;
      const letter = await returnLetterToDraft(req.params.id, req.user!, note);
      res.json({ letter, message: 'تمت إعادة المراسلة لصاحب المسودة مع الملاحظة' });
    } catch (err: unknown) {
      const error = err as { status?: number; message?: string };
      res.status(error.status || 500).json({ error: error.message || 'فشل في إعادة المراسلة' });
    }
  }
);

// Approve letter (pending -> approved)
app.post(
  '/api/letters/:id/approve',
  authenticateToken,
  requireRole(['manager', 'clerk']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const letter = await approveLetter(req.params.id, req.user!);
      res.json({ letter, message: 'تم اعتماد المراسلة رسمياً' });
    } catch (err: unknown) {
      const error = err as { status?: number; message?: string };
      res.status(error.status || 500).json({ error: error.message || 'فشل في اعتماد المراسلة' });
    }
  }
);

// Send letter (approved -> sent)
app.post(
  '/api/letters/:id/send',
  authenticateToken,
  requireRole(['clerk', 'manager']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const letter = await sendLetter(req.params.id, req.user!, activeOffices().filter(o => o.id !== 'sensitive_complaints').map(o => o.id));
      res.json({ letter, message: letter.caseStep === 'final_reply'
        ? 'تم إرسال الرد النهائي وإغلاق المعاملة' : 'تم إرسال المراسلة بنجاح إلى المكتب المستلم' });
    } catch (err: unknown) {
      const error = err as { status?: number; message?: string };
      res.status(error.status || 500).json({ error: error.message || 'فشل في إرسال المراسلة' });
    }
  }
);

// Forward letter to another office
app.post(
  '/api/letters/:id/forward',
  authenticateToken,
  requireRole(['manager']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { targetOfficeId } = req.body;
      requireActiveOffice(targetOfficeId);
      const letter = await forwardLetter(req.params.id, req.user!, targetOfficeId as OfficeId);
      res.json({ letter, message: `تمت إحالة المراسلة بنجاح إلى مكتب ${targetOfficeId}` });
    } catch (err: unknown) {
      const error = err as { status?: number; message?: string };
      res.status(error.status || 500).json({ error: error.message || 'فشل في إحالة المراسلة' });
    }
  }
);

// Archive letter for user's office
app.post(
  '/api/letters/:id/archive',
  authenticateToken,
  requireRole(['manager', 'clerk']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const letter = await archiveLetter(req.params.id, req.user!);
      res.json({ letter, message: 'تمت أرشفة المراسلة في أرشيف مكتبك' });
    } catch (err: unknown) {
      const error = err as { status?: number; message?: string };
      res.status(error.status || 500).json({ error: error.message || 'فشل في أرشفة المراسلة' });
    }
  }
);

// Unarchive letter for user's office
app.post(
  '/api/letters/:id/unarchive',
  authenticateToken,
  requireRole(['manager', 'clerk']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const letter = await unarchiveLetter(req.params.id, req.user!);
      res.json({ letter, message: 'تمت استعادة المراسلة إلى الصندوق النشط' });
    } catch (err: unknown) {
      const error = err as { status?: number; message?: string };
      res.status(error.status || 500).json({ error: error.message || 'فشل في استعادة المراسلة من الأرشيف' });
    }
  }
);

// Upload attachment
app.post(
  '/api/letters/:id/attachments',
  authenticateToken,
  requireRole(['clerk', 'manager']),
  receiveAttachment,
  async (req: AuthenticatedRequest, res: Response) => {
    let uploadedStoragePath: string | null = null;
    let createdAttachmentId: string | null = null;

    try {
      const letter = await getLetterById(req.params.id, req.user!);
      if (!letter) {
        res.status(404).json({ error: 'المراسلة غير موجودة أو غير مصرح بالوصول إليها' });
        return;
      }

      if (letter.status !== 'draft') {
        res.status(400).json({ error: 'لا يمكن إضافة مرفقات إلا أثناء مرحلة المسودة (draft)' });
        return;
      }

      if (letter.authorUid !== req.user!.uid) {
        res.status(403).json({ error: 'إدارة مرفقات المسودة مقتصرة على كاتبها' });
        return;
      }

      if (!req.file) {
        res.status(400).json({ error: 'لم يتم إرسال أي ملف للرفع' });
        return;
      }

      if (letter.caseStep === 'final_reply') {
        res.status(409).json({ error: 'استخدم اختيار المرفقات من إفادة المالية' });
        return;
      }
      const existingAttachments = await getAttachmentsForLetter(letter.id, Boolean(letter.caseStep || letter.paperIntake));
      if (existingAttachments.length >= MAX_ATTACHMENTS) {
        res.status(400).json({
          error: `تم الوصول إلى الحد الأقصى للمرفقات (${MAX_ATTACHMENTS} مرفقات لكل مراسلة)`,
        });
        return;
      }

      // التحقق من التوقيع السحري ونوع وحجم الملف
      const validation = validateMagicBytes(req.file.buffer, req.file.mimetype, req.file.originalname);
      if (!validation.valid) {
        res.status(400).json({ error: validation.error });
        return;
      }

      const { storagePath, id: attachmentId } = await uploadPrivateAttachment(
        letter.id,
        req.file.buffer,
        req.file.originalname,
        validation.mimeType!,
        Boolean(letter.caseStep || letter.paperIntake) && isCloudFirestoreAvailable()
      );

      uploadedStoragePath = storagePath;
      createdAttachmentId = attachmentId;

      const attachment: Attachment = {
        id: attachmentId,
        fileName: req.file.originalname,
        fileType: validation.mimeType!,
        fileSize: req.file.size,
        storagePath,
        uploadedByUid: req.user!.uid,
        uploadedByName: req.user!.displayName,
        createdAt: new Date().toISOString(),
      };

      if (letter.caseStep || letter.paperIntake) {
        await changeCaseAttachment(letter.id, req.user!, { upload: attachment });
        queueArchiveOcr(attachment);
        res.status(201).json({ attachment, message: 'تم رفع المرفق بنجاح' });
        return;
      }

      // حفظ سجل المرفق
      try {
        const db = getAdminFirestore();
        await db
          .collection('letters')
          .doc(letter.id)
          .collection('attachments')
          .doc(attachmentId)
          .set(attachment);
      } catch (err) {
        if (postgres || isCloudFirestoreAvailable()) {
          throw { status: 503, message: 'تعذّر تسجيل المرفق. أعد المحاولة لاحقًا.' };
        }
        console.warn('Firestore attachment doc write fallback:', err);
      }

      const currentList = localAttachmentsMap.get(letter.id) || [];
      currentList.push(attachment);
      localAttachmentsMap.set(letter.id, currentList);

      await logAuditEvent(
        req.user!.officeId,
        req.user!,
        'attachment_uploaded',
        letter.id,
        letter.referenceNumber,
        `رفع مرفق رسمي باسم "${attachment.fileName}" بحجم ${(attachment.fileSize / 1024).toFixed(1)} ك.ب`
      );

      queueArchiveOcr(attachment);
      res.status(201).json({ attachment, message: 'تم رفع المرفق بنجاح' });
    } catch (err: unknown) {
      // تنظيف الملف غير المرتبط إذا فشلت العملية
      if (uploadedStoragePath && createdAttachmentId) {
        await deletePrivateAttachment(uploadedStoragePath, createdAttachmentId);
      }
      const error = err as { status?: number; message?: string };
      res.status(error.status || 500).json({ error: error.message || 'فشل في رفع المرفق' });
    }
  }
);

// Delete attachment
app.delete(
  '/api/letters/:id/attachments/:attachmentId',
  authenticateToken,
  requireRole(['clerk', 'manager']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const letter = await getLetterById(req.params.id, req.user!);
      if (!letter) {
        res.status(404).json({ error: 'المراسلة غير موجودة' });
        return;
      }

      if (letter.status !== 'draft') {
        res.status(400).json({ error: 'لا يمكن حذف المرفقات إلا أثناء مرحلة المسودة (draft)' });
        return;
      }

      if (letter.authorUid !== req.user!.uid) {
        res.status(403).json({ error: 'إدارة مرفقات المسودة مقتصرة على كاتبها' });
        return;
      }

      if (letter.caseStep || letter.paperIntake) {
        const target = await changeCaseAttachment(letter.id, req.user!, { remove: req.params.attachmentId });
        await deletePrivateAttachment(target.storagePath, target.id);
        res.json({ message: 'تم حذف المرفق بنجاح' });
        return;
      }
      const attachments = await getAttachmentsForLetter(letter.id);
      const target = attachments.find(a => a.id === req.params.attachmentId);
      if (!target) {
        res.status(404).json({ error: 'المرفق غير موجود' });
        return;
      }

      // حذف السجل من قاعدة البيانات
      try {
        const db = getAdminFirestore();
        await db
          .collection('letters')
          .doc(letter.id)
          .collection('attachments')
          .doc(target.id)
          .delete();
      } catch (err) {
        if (postgres || isCloudFirestoreAvailable()) {
          throw { status: 503, message: 'تعذّر حذف سجل المرفق. أعد المحاولة لاحقًا.' };
        }
        console.warn('Firestore attachment doc delete fallback:', err);
      }

      await deletePrivateAttachment(target.storagePath, target.id);
      localAttachmentsMap.set(
        letter.id,
        attachments.filter(a => a.id !== target.id)
      );

      await logAuditEvent(
        req.user!.officeId,
        req.user!,
        'attachment_deleted',
        letter.id,
        letter.referenceNumber,
        `حذف المرفق "${target.fileName}" من مسودة المراسلة`
      );

      res.json({ message: 'تم حذف المرفق بنجاح' });
    } catch (err: unknown) {
      const error = err as { status?: number; message?: string };
      res.status(error.status || 500).json({ error: error.message || 'فشل في حذف المرفق' });
    }
  }
);

// Download attachment securely
app.get(
  '/api/letters/:id/attachments/:attachmentId/download',
  authenticateToken,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const letter = await getLetterById(req.params.id, req.user!);
      if (!letter) {
        // Return 404 for letters not accessible to the office
        res.status(404).json({ error: 'المراسلة أو المرفق غير متاح لمكتبك' });
        return;
      }

      const attachments = await getAttachmentsForLetter(letter.id, Boolean(letter.caseStep || letter.paperIntake));
      const target = attachments.find(a => a.id === req.params.attachmentId);
      if (!target) {
        res.status(404).json({ error: 'المرفق المطلوب غير موجود' });
        return;
      }

      const streamResult = await getPrivateAttachmentStream(target.storagePath, target.id);
      if (!streamResult) {
        res.status(404).json({ error: 'ملف المرفق غير متاح في التخزين الآمن' });
        return;
      }

      // رؤوس التنزيل الآمنة الإلزامية
      const encodedFilename = encodeURIComponent(target.fileName);
      res.setHeader('Content-Type', target.fileType || 'application/octet-stream');
      res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodedFilename}`);
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.setHeader('Pragma', 'no-cache');

      await logAuditEvent(
        req.user!.officeId,
        req.user!,
        'attachment_downloaded',
        letter.id,
        letter.referenceNumber,
        `تنزيل المرفق الرسمي "${target.fileName}"`
      );

      streamResult.stream.pipe(res);
    } catch (err: unknown) {
      const error = err as { status?: number; message?: string };
      res.status(error.status || 500).json({ error: error.message || 'فشل في تنزيل المرفق' });
    }
  }
);

// Audit events list - Restricted strictly to office managers
app.get(
  '/api/audit-events',
  authenticateToken,
  requireRole(['manager']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 100;
      const events = await getAuditEventsForOffice(req.user!.officeId, limit, canAdministerPlatform(req.user!));
      res.json({ events });
    } catch (err: unknown) {
      const error = err as { status?: number; message?: string };
      res.status(error.status || 500).json({ error: error.message || 'فشل في جلب سجل التدقيق' });
    }
  }
);

// Operator credentials list for verified demo access
app.get('/api/demo/users-list', async (req: Request, res: Response) => {
  const inMemoryDemo = process.env.ABYAN_DEMO_MODE === 'true' && process.env.NODE_ENV !== 'production';
  const emulatorDemo = process.env.ABYAN_EMULATOR_ACCOUNT_LIST === 'true'
    && /^127\.0\.0\.1:\d+$/.test(process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '')
    && /^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? '')
    && getFirebaseStatus().projectId.startsWith('demo-')
    && req.socket.localAddress === '127.0.0.1' && req.socket.remoteAddress === '127.0.0.1';
  if (!inMemoryDemo && !emulatorDemo) { res.sendStatus(404); return; }
  res.set('Cache-Control', 'no-store');
  try {
    const profiles: AppUser[] = emulatorDemo
      ? (await getAdminFirestore().collection('users').where('isActive', '==', true).get()).docs
        .map((doc: FirebaseFirestore.QueryDocumentSnapshot) => doc.data() as AppUser)
      : [...localUsersMap.values()];
    const users = profiles.filter(user => user.isActive).map(user => ({
      email: user.email, name: user.displayName, role: isPlatformAdmin(user) ? 'platform_admin' : user.role, office: OFFICES.find(office => office.id === user.officeId)?.nameAr ?? user.officeId,
    })).sort((a, b) => a.office.localeCompare(b.office, 'ar') || a.name.localeCompare(b.name, 'ar'));
    res.json({ users });
  } catch {
    res.status(503).json({ error: 'تعذّر تحميل الحسابات التجريبية' });
  }
});

// Add internal directive / annotation to letter
app.post(
  '/api/letters/:id/directives',
  authenticateToken,
  requireRole(['clerk', 'manager']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const letter = await addDirectiveToLetter(req.params.id, req.user!, req.body);
      res.json({ letter, message: 'تم حفظ التأشيرة والتوجيه الإداري بنجاح' });
    } catch (err: unknown) {
      const error = err as { status?: number; message?: string };
      res.status(error.status || 500).json({ error: error.message || 'فشل في حفظ التوجيه الإداري' });
    }
  }
);

// Get real-time notifications for user's office
app.get(
  '/api/notifications',
  authenticateToken,
  (req: AuthenticatedRequest, res: Response) => {
    const notifications = getNotificationsForOffice(req.user!.officeId);
    res.json({ notifications });
  }
);

// Mark notification as read
app.post(
  '/api/notifications/:id/read',
  authenticateToken,
  (req: AuthenticatedRequest, res: Response) => {
    if (!markNotificationRead(req.params.id, req.user!.officeId)) { res.sendStatus(404); return; }
    res.json({ success: true });
  }
);

// Get analytics and executive dashboard summary
app.get(
  '/api/analytics',
  authenticateToken,
  async (req: AuthenticatedRequest, res: Response) => {
    try { const analytics = await getAnalyticsSummary(req.user!); res.json({ analytics }); }
    catch { res.status(503).json({ error: 'تعذر تحميل الإحصاءات' }); }
  }
);

// Public verification of official correspondence authenticity (QR code scan / ref check)
app.get('/api/verify/:ref', async (req: Request, res: Response) => {
  try {
    const result = await verifyLetterByReference(req.params.ref);
    if (!result.isValid) {
      res.status(404).json({ error: 'لم يتم العثور على وثيقة رسمية معتمدة مطابقة لهذا المرجع في السجل الحكومي' });
      return;
    }
    res.json(result);
  } catch (err: unknown) {
    const error = err as { status?: number; message?: string };
    res.status(500).json({ error: error.message || 'فشل في التحقق من صحة الوثيقة' });
  }
});
