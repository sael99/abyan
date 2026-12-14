import { randomUUID } from 'node:crypto';
import { buffer } from 'node:stream/consumers';
import type { Readable } from 'node:stream';
import { getAdminFirestore, isCloudFirestoreAvailable, isCloudStorageAvailable } from './firebaseAdmin.js';
import { getPrivateAttachmentStream, MAX_FILE_SIZE } from './storage.js';
import type { Attachment } from './types.js';

export interface OcrRecord {
  id: string;
  storagePath: string;
  fileType: string;
  state: 'queued' | 'running' | 'ready' | 'failed';
  attempts: number;
  text?: string;
  leaseUntil?: string;
  workerId?: string;
}

const collection = 'archiveOcr';
const supportedTypes = new Set(['application/pdf', 'image/png', 'image/jpeg']);
const workerId = randomUUID();
const leaseDuration = 60_000;
let running = false;

export const ocrEnabled = process.env.ABYAN_OCR_ENABLED === 'true';

export async function getOcrRecords(files: Attachment[]): Promise<Map<string, OcrRecord>> {
  const result = new Map<string, OcrRecord>();
  if (!isCloudFirestoreAvailable()) return result;
  const db: FirebaseFirestore.Firestore = getAdminFirestore();
  const ids = [...new Set(files.filter(file => supportedTypes.has(file.fileType)).map(file => file.id))];
  for (let index = 0; index < ids.length; index += 100) {
    const refs = ids.slice(index, index + 100).map(id => db.collection(collection).doc(id));
    for (const doc of await db.getAll(...refs)) {
      if (doc.exists) result.set(doc.id, doc.data() as OcrRecord);
    }
  }
  return result;
}

export async function enqueueOcr(files: Attachment[], known?: Map<string, OcrRecord>): Promise<void> {
  if (!ocrEnabled || !isCloudFirestoreAvailable()) return;
  const db: FirebaseFirestore.Firestore = getAdminFirestore();
  const existing = known ?? await getOcrRecords(files);
  const unique = new Map(files.map(file => [file.id, file]));
  for (const file of unique.values()) {
    if (!supportedTypes.has(file.fileType) || existing.has(file.id)) continue;
    const job: OcrRecord = { id: file.id, fileType: file.fileType, storagePath: file.storagePath, state: 'queued', attempts: 0 };
    try {
      await db.collection(collection).doc(job.id).create(job);
    } catch (error) {
      if ((error as { code?: number }).code !== 6) throw error;
    }
  }
}

async function claimJob(db: FirebaseFirestore.Firestore): Promise<OcrRecord | undefined> {
  const records = db.collection(collection);
  const now = new Date().toISOString();
  const [queued, expired] = await Promise.all([
    records.where('state', '==', 'queued').limit(4).get(),
    records.where('leaseUntil', '<=', now).limit(4).get(),
  ]);
  for (const doc of [...queued.docs, ...expired.docs]) {
    const job = await db.runTransaction(async transaction => {
      const current = (await transaction.get(doc.ref)).data() as OcrRecord | undefined;
      if (!current || (current.state !== 'queued' && !(current.state === 'running' && current.leaseUntil! <= now))) return;
      if (current.attempts >= 3) {
        transaction.set(doc.ref, { id: current.id, storagePath: current.storagePath, fileType: current.fileType, state: 'failed', attempts: current.attempts });
        return;
      }
      const claimed: OcrRecord = {
        ...current, state: 'running', workerId, attempts: current.attempts + 1,
        leaseUntil: new Date(Date.now() + leaseDuration).toISOString(),
      };
      transaction.set(doc.ref, claimed);
      return claimed;
    });
    if (job) return job;
  }
}

async function processNextJob(): Promise<void> {
  if (running || !isCloudFirestoreAvailable() || !isCloudStorageAvailable()) return;
  running = true;
  try {
    const db: FirebaseFirestore.Firestore = getAdminFirestore();
    const job = await claimJob(db);
    if (!job) return;
    const result: OcrRecord = {
      id: job.id, storagePath: job.storagePath, fileType: job.fileType, attempts: job.attempts, state: 'failed',
    };
    const ref = db.collection(collection).doc(job.id);
    const renew = setInterval(() => {
      void db.runTransaction(async transaction => {
        const current = (await transaction.get(ref)).data() as OcrRecord | undefined;
        if (current?.workerId === workerId && current.attempts === job.attempts) {
          transaction.update(ref, { leaseUntil: new Date(Date.now() + leaseDuration).toISOString() });
        }
      }).catch(() => console.warn('Could not renew archive OCR lease', job.id));
    }, 20_000);
    renew.unref();
    try {
      const file = await getPrivateAttachmentStream(job.storagePath, job.id);
      if (!file || file.size > MAX_FILE_SIZE) throw new Error('Source file unavailable');
      const { readArabicDocument } = await import('./ocrEngine.js');
      result.text = await readArabicDocument(await buffer(file.stream as Readable), job.fileType, { indexDigits: true });
      result.state = 'ready';
    } catch {
      result.state = job.attempts >= 3 ? 'failed' : 'queued';
      console.warn('Archive OCR attempt failed', job.id, job.attempts);
    } finally {
      clearInterval(renew);
    }
    await db.runTransaction(async transaction => {
      const current = (await transaction.get(ref)).data() as OcrRecord | undefined;
      if (current?.workerId === workerId && current.attempts === job.attempts) transaction.set(ref, result);
    });
  } finally {
    running = false;
  }
}

export function startArchiveOcr(): void {
  if (!ocrEnabled) return;
  const tick = () => void processNextJob().catch(() => console.warn('Archive OCR queue unavailable'));
  setInterval(tick, 3000).unref();
}

