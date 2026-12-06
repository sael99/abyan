import { isPlatformAdmin } from './platformAccess.js';
import { NextFunction, Request, Response } from 'express';
import { getAdminAuth } from './firebaseAdmin.js';
import { postgres } from './postgresServices.js';
import { AppUser, UserRole } from './types.js';
import { getUserProfile, localUsersMap } from './userService.js';

export interface AuthenticatedRequest extends Request {
  user?: AppUser;
  mustChangePassword?: boolean;
}

/**
 * وسيط التحقق الأمني من الرمز المميز وملف المستخدم النشط
 */
export async function authenticateToken(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      error: 'مطلوب تسجيل الدخول وتقديم رمز التحقق (Bearer Token)',
      code: 'UNAUTHORIZED',
    });
    return;
  }

  const token = authHeader.split('Bearer ')[1].trim();
  if (!token) {
    res.status(401).json({
      error: 'رمز التحقق فارغ أو غير صالح',
      code: 'INVALID_TOKEN',
    });
    return;
  }

  let uid: string | null = null;

  // 1. Try Firebase Admin verifyIdToken
  try {
    const decodedToken = await getAdminAuth().verifyIdToken(token, true);
    uid = decodedToken.uid;
    req.mustChangePassword = Boolean(postgres && decodedToken.mustChangePassword);
  } catch (err: unknown) {
    // 2. If in dev/test/emulator, handle verified demo test tokens
    if (!postgres && process.env.ABYAN_DEMO_MODE === 'true' && process.env.NODE_ENV !== 'production' && token.startsWith('demo-token-')) {
      const email = token.replace('demo-token-', '');
      for (const u of localUsersMap.values()) {
        if (u.email === email || u.uid === email) {
          uid = u.uid;
          break;
        }
      }
    } else {
      const errMsg = err instanceof Error ? err.message : String(err);
      console.warn('verifyIdToken failed:', errMsg);
      res.status(401).json({
        error: 'انتهت صلاحية جلسة الدخول أو أن رمز التحقق غير صالح',
        code: 'TOKEN_VERIFICATION_FAILED',
      });
      return;
    }
  }

  if (!uid) {
    res.status(401).json({
      error: 'لم يتم التعرف على معرّف المستخدم من الرمز المقدم',
      code: 'USER_NOT_IDENTIFIED',
    });
    return;
  }

  // Look up active operator-provisioned user profile
  const user = await getUserProfile(uid);
  if (!user) {
    res.status(403).json({
      error: 'لا يوجد حساب مسجل للمستخدم داخل المنظومة الحكومية. يرجى التواصل مع مسؤول المنصة.',
      code: 'PROFILE_NOT_FOUND',
    });
    return;
  }

  if (!user.isActive) {
    res.status(403).json({
      error: 'هذا الحساب معطّل من قبل المشغّل ولا يملك صلاحية استخدام المنظومة.',
      code: 'ACCOUNT_DISABLED',
    });
    return;
  }

  if (req.mustChangePassword) {
    const endpoint = req.originalUrl.split('?')[0];
    const allowed = (req.method === 'GET' && endpoint === '/api/auth/me')
      || (req.method === 'PUT' && endpoint === '/api/auth/password');
    if (!allowed) {
      res.status(403).json({ error: 'غيّر كلمة المرور الأولية قبل استخدام المنصة.', code: 'PASSWORD_CHANGE_REQUIRED' });
      return;
    }
  }

  if (isPlatformAdmin(user) && !['GET', 'HEAD'].includes(req.method)
    && !req.originalUrl.startsWith('/api/admin/')
    && !(req.method === 'PUT' && req.path === '/auth/password')
    && !/^\/api\/letters\/[^/]+\/archive-view(?:\?|$)/.test(req.originalUrl)) {
    res.status(403).json({ error: 'صلاحية مسؤول البوابة للإدارة والاطلاع؛ الإجراء التنفيذي من اختصاص المكتب' });
    return;
  }
  req.user = user;
  next();
}

/**
 * وسيط التحقق من الدور الوظيفي
 */
export function requireRole(allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'المستخدم غير مسجل الدخول' });
      return;
    }

    if (!allowedRoles.includes(req.user.role) && !(isPlatformAdmin(req.user) && req.method === 'GET')) {
      res.status(403).json({
        error: `غير مصرح لك بتنفيذ هذا الإجراء. يتطلب دور: ${allowedRoles.join(' أو ')}. دورك الحالي: ${req.user.role}`,
        code: 'FORBIDDEN_ROLE',
      });
      return;
    }

    next();
  };
}
