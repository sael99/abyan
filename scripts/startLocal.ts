/** Local launcher: reuses existing emulators and never seeds or clears data. */
import express from 'express';
import { resolve } from 'node:path';
const { probeCloudServices } = await import('../server/firebaseAdmin.js');
const services = await probeCloudServices();
if (!services.firestore || !services.storage || !services.auth) throw new Error('Firebase emulators are not ready');
const { initializeRegistry } = await import('../server/officeRegistry.js');
await initializeRegistry();
const { app } = await import('../server/app.js');
app.use(express.static(resolve('dist')));
app.get('*', (req, res, next) => req.path.startsWith('/api/') ? next() : res.sendFile(resolve('dist/index.html')));
const port = Number(process.env.PORT ?? 3006);
app.listen(port, '127.0.0.1', () => console.log('Local platform: http://127.0.0.1:' + port));
