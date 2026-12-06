import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { access, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const args = process.argv.slice(2);
const emulator = args.includes('--emulator');
const production = args.includes('--production');
const watch = args.includes('--watch');
const project = process.env.ABYAN_BACKUP_PROJECT;
const services = ['auth', 'firestore', 'storage'];

function requireValue(value, message) {
  if (!value) throw new Error(message);
  return value;
}

async function jsonRequest(url, options = {}) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(options.method === 'POST' ? 20 * 60_000 : 5000) });
  if (!response.ok) throw new Error('Emulator Hub returned HTTP ' + response.status);
  return response.json();
}

async function getEmulatorHub() {
  const locator = JSON.parse(await readFile(join(tmpdir(), 'hub-' + project + '.json'), 'utf8'));
  const configured = process.env.ABYAN_BACKUP_HUB;
  const candidate = configured ?? locator.origins?.find(origin => /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(origin));
  if (!candidate || !/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(candidate)) {
    throw new Error('A loopback Firebase Emulator Hub is required');
  }
  const hub = await jsonRequest(candidate);
  if (hub.pid !== locator.pid || !hub.origins?.some(origin => origin.endsWith(':' + new URL(candidate).port))) {
    throw new Error('Emulator Hub does not match the selected project locator');
  }
  const running = await jsonRequest(candidate + '/emulators');
  if (!services.every(service => running[service])) throw new Error('Start the Auth, Firestore, and Storage emulators before backup');
  return candidate;
}

async function backupEmulator(name, startedAt) {
  if (!project.startsWith('demo-')) throw new Error('Emulator backup requires a demo project ID');
  const root = resolve(requireValue(process.env.ABYAN_BACKUP_DIR, 'Set ABYAN_BACKUP_DIR to a private local directory'));
  await mkdir(root, { recursive: true, mode: 0o700 });
  const pending = join(root, '.' + name + '.partial');
  const destination = join(root, name);
  // The emulator atomically renames its export into this path; it must not exist on Windows.
  const hub = await getEmulatorHub();
  await jsonRequest(hub + '/_admin/export', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: pending, targets: services, initiatedBy: 'abyan-backup' }),
  });
  const metadata = JSON.parse(await readFile(join(pending, 'firebase-export-metadata.json'), 'utf8'));
  if (!services.every(service => metadata[service])) throw new Error('Export is missing a Firebase service');
  await Promise.all([
    access(join(pending, 'firestore_export', 'firestore_export.overall_export_metadata')),
    access(join(pending, 'auth_export', 'accounts.json')),
    access(join(pending, 'storage_export', 'buckets.json')),
  ]);
  await writeFile(join(pending, 'abyan-backup.json'), JSON.stringify({ project, startedAt, completedAt: new Date().toISOString(), services }), { mode: 0o600 });
  await rename(pending, destination);
  return destination;
}

async function backupProduction(name, startedAt) {
  if (project.startsWith('demo-') || process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST
    || process.env.FIREBASE_STORAGE_EMULATOR_HOST || process.env.STORAGE_EMULATOR_HOST) {
    throw new Error('Production backup requires a production project with emulator variables unset');
  }
  const bucketPattern = /^[a-z0-9][a-z0-9._-]{1,220}[a-z0-9]$/;
  const source = process.env.ABYAN_BACKUP_SOURCE_BUCKET;
  const target = process.env.ABYAN_BACKUP_TARGET_BUCKET;
  if (!bucketPattern.test(source ?? '') || !bucketPattern.test(target ?? '') || source === target) {
    throw new Error('Configure distinct source and private backup bucket names');
  }
  const database = requireValue(process.env.ABYAN_BACKUP_DATABASE, 'Set ABYAN_BACKUP_DATABASE to the Firestore database ID');
  if (!/^(\(default\)|[a-z0-9-]+)$/.test(database)) throw new Error('Invalid Firestore database ID');
  const destination = 'gs://' + target + '/' + project + '/' + name;
  const temporary = await mkdtemp(join(tmpdir(), 'abyan-cloud-backup-'));
  const accounts = join(temporary, 'accounts.json');
  const manifest = join(temporary, 'abyan-backup.json');
  const gcloud = process.env.ABYAN_GCLOUD_BIN ?? 'gcloud';
  const firebase = process.env.ABYAN_FIREBASE_BIN ?? 'firebase';
  const run = async (command, params) => {
    try {
      await exec(command, params, { windowsHide: true, maxBuffer: 8 * 1024 * 1024 });
    } catch (error) {
      throw new Error(command + ' failed (' + (error.code ?? 'unknown') + ') while running ' + params.slice(0, 2).join(' '));
    }
  };
  try {
    await run(gcloud, ['firestore', 'export', destination + '/firestore', '--database=' + database, '--project=' + project, '--quiet']);
    await run(gcloud, ['storage', 'rsync', 'gs://' + source, destination + '/storage', '--recursive', '--checksums-only', '--project=' + project, '--quiet']);
    await run(firebase, ['auth:export', accounts, '--project', project, '--format=json', '--non-interactive']);
    await run(gcloud, ['storage', 'cp', accounts, destination + '/auth/accounts.json', '--project=' + project, '--quiet']);
    await writeFile(manifest, JSON.stringify({ project, database, source, startedAt, completedAt: new Date().toISOString(), services }), { mode: 0o600 });
    await run(gcloud, ['storage', 'cp', manifest, destination + '/abyan-backup.json', '--project=' + project, '--quiet']);
    return destination;
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

async function main() {
  if (emulator === production || args.some(arg => !['--emulator', '--production', '--watch'].includes(arg))) {
    throw new Error('Usage: node scripts/backup.mjs (--emulator | --production) [--watch]');
  }
  if (!/^[a-z][a-z0-9-]{4,62}$/.test(project ?? '')) throw new Error('Set ABYAN_BACKUP_PROJECT');
  const intervalMinutes = Number(process.env.ABYAN_BACKUP_INTERVAL_MINUTES ?? 1440);
  if (watch && (!Number.isSafeInteger(intervalMinutes) || intervalMinutes < 1 || intervalMinutes > 35000)) {
    throw new Error('ABYAN_BACKUP_INTERVAL_MINUTES must be a positive integer up to 35000');
  }
  do {
    const startedAt = new Date().toISOString();
    const name = startedAt.replace(/[:.]/g, '-') + '-' + randomUUID().slice(0, 8);
    try {
      const destination = await (emulator ? backupEmulator : backupProduction)(name, startedAt);
      console.log(JSON.stringify({ status: 'complete', destination, startedAt }));
    } catch (error) {
      console.error(JSON.stringify({ status: 'failed', project, startedAt, error: error.message }));
      if (!watch) { process.exitCode = 1; return; }
    }
    if (watch) await wait(intervalMinutes * 60_000);
  } while (watch);
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });

