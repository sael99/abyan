import { startAssignmentPush } from './assignment-push.ts';
import express from 'express';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { accountFile } from './account-file.ts';
import { createApp, hashPassword } from './app.ts';
import { memoryStore } from './store.ts';
import { recordsFile } from './records-file.ts';

const onlinePreview = process.env.NODE_ENV === 'production';
const adminPassword = process.env.OPERATIONS_ADMIN_PASSWORD;
if (onlinePreview && (process.env.OPERATIONS_VPS_PREVIEW !== 'true' || !adminPassword || adminPassword.length < 16)) {
  throw new Error('The VPS preview requires a dedicated administrator password of at least 16 characters.');
}

const port = Number(process.env.OPERATIONS_PORT ?? 3100);
const dataDir = process.env.OPERATIONS_DATA_DIR || join(import.meta.dirname, '.data');
const store = memoryStore(new Date(), accountFile(join(dataDir, 'accounts.json')), recordsFile(join(dataDir, 'records.json')));
if (onlinePreview) {
  store.updateAccounts(state => { state.passwords.set('admin', hashPassword(adminPassword!)); });
}
if (process.env.ABYAN_PUSH_ENABLED === '1' || (onlinePreview && process.env.ABYAN_PUSH_ENABLED !== '0')) startAssignmentPush(() => store.read(state => [...state.incidents.values()].map(({id, internalHistory}) => ({id, internalHistory}))));
const app = createApp(store, { demoLogin: !onlinePreview && process.env.OPERATIONS_DEMO_LOGIN !== '0', onlinePreview });
app.use('/.data', (_req, res) => { res.sendStatus(404); });
app.use('/offline-map', express.static(join(dataDir, 'offline-map'), { index: false, redirect: false, dotfiles: 'deny' }));
app.use('/offline-map', (_req, res) => { res.sendStatus(404); });
if (onlinePreview) {
  const dist = join(import.meta.dirname, 'dist');
  const index = join(dist, 'index.html');
  if (!existsSync(index)) throw new Error('Build the operations frontend before starting the VPS preview.');
  app.use(express.static(dist));
  app.get('*', (req, res) => {
    if (!req.accepts('html') || req.path.startsWith('/assets/')) { res.sendStatus(404); return; }
    res.sendFile(index);
  });
} else {
  const { createServer } = await import('vite');
  const vite = await createServer({
    root: import.meta.dirname,
    configFile: false,
    server: {
      middlewareMode: true,
      watch: { ignored: ['**/.data/**'] },
      fs: {
        strict: true, allow: [import.meta.dirname],
        deny: ['**/.data/**', '**/.env*', '**/.git/**', '**/*.{crt,pem}', '**/.npmrc'],
      },
    },
    appType: 'spa',
  });
  app.use(vite.middlewares);
}
app.listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}`));
