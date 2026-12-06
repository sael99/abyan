import { Router, type RequestHandler } from 'express';
import { authenticateToken, type AuthenticatedRequest } from './middleware.js';
import { postgres } from './postgresServices.js';
import { canAdministerPlatform } from './platformAccess.js';
import { makeAuditEvent } from './audit.js';

export const passwordRoutes = Router();

const rotate = (reset: boolean): RequestHandler => async (req: AuthenticatedRequest, res) => {
  res.set('Cache-Control', 'no-store');
  if (!postgres) { res.sendStatus(503); return; }
  const user = req.user!;
  if (reset && !canAdministerPlatform(user)) { res.sendStatus(403); return; }
  const { password, currentPassword, reason } = req.body ?? {};
  const uid = reset ? req.params.uid : user.uid;
  if (typeof password !== 'string' || password.length < 12 || password.length > 128 || !password.trim()
      || (reset ? typeof reason !== 'string' || !reason.trim() || reason.length > 1000
        : typeof currentPassword !== 'string' || currentPassword.length < 1 || currentPassword.length > 128 || currentPassword === password)) {
    res.status(400).json({ error: 'أدخل كلمة مرور جديدة من 12 إلى 128 حرفًا، وأكمل الحقول المطلوبة.' });
    return;
  }
  try {
    const audit = makeAuditEvent(user.officeId, user, 'account_changed', uid, undefined,
      reset ? 'إعادة تعيين كلمة المرور · ' + reason.trim() : 'غيّر المستخدم كلمة مروره');
    const changed = await postgres.auth.changePassword(uid, password, reset ? undefined : currentPassword, audit);
    if (!changed) { res.status(reset ? 404 : 400).json({ error: reset ? 'الحساب غير موجود.' : 'كلمة المرور الحالية غير صحيحة.' }); return; }
    res.sendStatus(204);
  } catch {
    res.status(503).json({ error: 'تعذر تغيير كلمة المرور.' });
  }
};

passwordRoutes.put('/auth/password', authenticateToken, rotate(false));
passwordRoutes.put('/admin/accounts/:uid/password', authenticateToken, rotate(true));
