import express from 'express';
import { request } from 'node:http';
import { mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const dist = join(root, '.android-demo', 'dist');
const data = join(root, '.android-demo', 'data');
const seed = process.argv.includes('--seed');
const host = process.argv[2] || '';
if (!/^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(host) ||
    host.split('.').length !== 4 ||
    host.split('.').some(part => !/^\d{1,3}$/.test(part) || Number(part) > 255)) {
  throw new Error('Pass the computer’s private IPv4 Wi-Fi address.');
}
if (!existsSync(join(dist, 'index.html'))) throw new Error('Build the Android demo web bundle first.');

mkdirSync(data, { recursive: true });
process.chdir(data);
Object.assign(process.env, {
  FIREBASE_PROJECT_ID: 'demo-abyan-android',
  FIREBASE_STORAGE_BUCKET: 'demo-abyan-android.appspot.com',
  FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:19399',
  FIRESTORE_EMULATOR_HOST: '127.0.0.1:18380',
  FIREBASE_STORAGE_EMULATOR_HOST: '127.0.0.1:19398',
  STORAGE_EMULATOR_HOST: 'http://127.0.0.1:19398',
  ABYAN_EMULATOR_ACCOUNT_LIST: 'false',
  ABYAN_DEMO_MODE: 'false',
});

const { probeCloudServices } = await import('../server/firebaseAdmin.js');
const services = await probeCloudServices();
if (!services.auth || !services.firestore || !services.storage) {
  throw new Error('Start all three Android demo emulators before starting this server.');
}
if (seed) {
  const { runDemoSeed } = await import('../server/seed.js');
  await runDemoSeed();
  console.log('Demo credentials:', join(data, '.demo-credentials.json'));
}
const { initializeRegistry } = await import('../server/officeRegistry.js');
await initializeRegistry();
const { app } = await import('../server/app.js');
const gateway = express();

// Forward only the Firebase Auth operations used by the demo browser client.
const authPaths = new Set([
  '/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword',
  '/identitytoolkit.googleapis.com/v1/accounts:lookup',
  '/securetoken.googleapis.com/v1/token',
]);
// The Firebase SDK normalizes its emulator URL to the origin and drops any path.
gateway.use((req, res, next) => {
  if (!/^\/(?:identitytoolkit\.googleapis\.com|securetoken\.googleapis\.com|emulator)(?:\/|$)/.test(req.path)) {
    next();
    return;
  }
  if (req.method !== 'POST' || !authPaths.has(req.path)) {
    res.sendStatus(404);
    return;
  }
  const upstream = request({
    hostname: '127.0.0.1', port: 19399, method: 'POST', path: req.url,
    headers: { 'content-type': req.headers['content-type'] || 'application/json' },
    timeout: 10000,
  }, response => {
    res.status(response.statusCode || 502);
    res.set('Content-Type', response.headers['content-type'] || 'application/json');
    res.set('Cache-Control', 'no-store');
    response.pipe(res);
  });
  upstream.on('timeout', () => upstream.destroy());
  upstream.on('error', () => {
    if (!res.headersSent) res.sendStatus(502);
    else res.destroy();
  });
  res.on('close', () => upstream.destroy());
  req.pipe(upstream);
});
gateway.use(app);
gateway.use(express.static(dist));
gateway.get('*', (req, res) => {
  if (req.path === '/api' || req.path.startsWith('/api/')) res.sendStatus(404);
  else res.sendFile(join(dist, 'index.html'));
});
gateway.listen(3007, host, () => console.log(`Android demo: http://${host}:3007`));
