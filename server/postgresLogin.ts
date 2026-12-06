import { Router, json } from 'express';
import { postgres } from './postgresServices.js';

export const postgresLogin = Router();
const attempts = new Map<string, number>();
let reset = 0;
let active = 0;

postgresLogin.post('/login', json({ limit: '4kb' }), async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!postgres) { res.sendStatus(404); return; }
  const key = req.ip ?? 'unknown';
  if (Date.now() >= reset) {
    attempts.clear();
    reset = Date.now() + 60_000;
  }
  const count = attempts.get(key) ?? 0;
  if (active >= 12 || count >= 12 || (!attempts.has(key) && attempts.size >= 10000)) {
    res.status(429).json({ error: 'حاول تسجيل الدخول لاحقًا.' });
    return;
  }
  attempts.set(key, count + 1);
  const { email, officeId, role, password } = req.body ?? {};
  const identity = typeof email === 'string' && email.trim() && email.length <= 254
    ? email
    : typeof officeId === 'string' && /^[a-z0-9_-]{1,100}$/i.test(officeId) && (role === 'manager' || role === 'clerk')
      ? { officeId, role: role as 'manager' | 'clerk' }
      : undefined;
  if (!identity || typeof password !== 'string' ||
      password.length === 0 || password.length > 128) {
    res.status(400).json({ error: 'تحقق من بيانات الدخول.' });
    return;
  }
  active++;
  try {
    const result = await postgres.auth.login(identity, password);
    if (result.status === 'ok') res.json({ token: result.token });
    else res.status(401).json({ error: 'بيانات الدخول غير صحيحة.' });
  } catch {
    res.status(503).json({ error: 'خدمة الدخول غير متاحة مؤقتًا.' });
  } finally {
    active--;
  }
});

postgresLogin.post('/logout', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!postgres) { res.sendStatus(404); return; }
  try {
    await postgres.auth.logout(req.get('authorization')?.match(/^Bearer (\S+)$/)?.[1] ?? '');
    res.sendStatus(204);
  } catch {
    res.sendStatus(503);
  }
});
