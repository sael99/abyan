/**
 * نقطة انطلاق خادم Express لمنصة أبين للمراسلات الحكومية
 * يدعم وضع التطوير مع Vite Middlewares ووضع الإنتاج السحابي لـ Cloud Run
 */

import { spawn } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

// إذا تم التشغيل عبر node server.ts مباشرة بدون tsx، نقوم بتفويض التحميل لـ tsx
const isTsxLoaded =
  process.env.__TSX_ACTIVE__ === 'true' ||
  process.execArgv.some((arg) => arg.includes('tsx')) ||
  (process as any)[Symbol.for('tsx.version')] !== undefined;

if (!isTsxLoaded) {
  process.env.__TSX_ACTIVE__ = 'true';
  const child = spawn(process.execPath, ['--import', 'tsx', ...process.argv.slice(1)], {
    stdio: 'inherit',
    env: process.env,
  });

  child.on('exit', (code, signal) => {
    if (signal) {
      process.kill(process.pid, signal);
    } else {
      process.exit(code ?? 0);
    }
  });
} else {
  // كود الخادم الفعلي عند تشغيله تحت بيئة tsx
  startApp();
}

async function startApp() {
  const express = (await import('express')).default;
  const { app } = await import('./server/app.js');
  const { probeCloudServices } = await import('./server/firebaseAdmin.js');
  const { postgres } = await import('./server/postgresServices.js');
  const { runDemoSeed } = await import('./server/seed.js');

  const PORT = parseInt(process.env.PORT || '3000', 10);
  const isProduction = process.env.NODE_ENV === 'production';
  const demoMode = !postgres && !isProduction && process.env.ABYAN_DEMO_MODE === 'true';
  const HOST = process.env.HOST || (demoMode ? '127.0.0.1' : '0.0.0.0');

  if (demoMode) {
    const useEmulators = Boolean(process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST && process.env.STORAGE_EMULATOR_HOST);
    await runDemoSeed({ localOnly: !useEmulators });
  } else {
    await probeCloudServices();
  }

  const { initializeRegistry } = await import('./server/officeRegistry.js');
  await initializeRegistry();
  if (postgres) {
    const { initializePortalContent } = await import('./server/portalContent.js');
    await initializePortalContent();
    const { startCitizenDeadlines } = await import('./server/citizenLifecycle.js');
    const { startCitizenMessages } = await import('./server/citizenMessages.js');
    startCitizenDeadlines();
    startCitizenMessages();
  }

  if (isProduction) {
    // تقديم ملفات الواجهة المبنية في وضع الإنتاج
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (req, res, next) => {
        if (req.url.startsWith('/api')) {
          return next();
        }
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  } else {
    // وضع التطوير: تركيب Vite Middlewares داخل Express
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, HOST, () => {
    console.log(`منصة أبين للمراسلات الحكومية تعمل الآن على http://${HOST}:${PORT}`);
  });
}
