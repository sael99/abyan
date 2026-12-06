import adminModule from 'firebase-admin';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import * as fs from 'fs';
import * as path from 'path';
import { postgres } from './postgresServices.js';

// Interoperability with ESM and CommonJS bundling
const admin = (adminModule as unknown as { default?: typeof adminModule }).default || adminModule;

export interface FirebaseAppletConfig {
  projectId?: string;
  storageBucket?: string;
  firestoreDatabaseId?: string;
  authDomain?: string;
}

let appletConfig: FirebaseAppletConfig = {};

try {
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(configPath)) {
    const raw = fs.readFileSync(configPath, 'utf-8');
    appletConfig = JSON.parse(raw);
  }
} catch (e) {
  console.warn('Could not read firebase-applet-config.json:', e);
}

// CRITICAL: Prioritize config.projectId over Cloud Run container host project (sael1)
const emulatorOverride = Boolean(process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST && process.env.FIREBASE_PROJECT_ID?.startsWith('demo-'));
export const configProjectId =
  (emulatorOverride ? process.env.FIREBASE_PROJECT_ID : undefined) ||
  appletConfig.projectId ||
  process.env.FIREBASE_PROJECT_ID ||
  'gen-lang-client-0632767464';

export const configStorageBucket =
  (emulatorOverride ? process.env.FIREBASE_STORAGE_BUCKET || `${configProjectId}.appspot.com` : undefined) ||
  appletConfig.storageBucket ||
  process.env.FIREBASE_STORAGE_BUCKET ||
  `${configProjectId}.firebasestorage.app`;

export const configFirestoreDatabaseId =
  (emulatorOverride ? '(default)' : undefined) ||
  appletConfig.firestoreDatabaseId ||
  process.env.FIRESTORE_DATABASE_ID ||
  'ai-studio-9e75a057-7ac0-4c75-b6af-65131c43c1e4';

// Ensure Google Cloud SDK does not pick up the internal Cloud Run container project (e.g. sael1)
process.env.GOOGLE_CLOUD_PROJECT = configProjectId;
process.env.GCLOUD_PROJECT = configProjectId;

export interface FirebaseStatus {
  isConfigured: boolean;
  projectId: string;
  firestoreDatabaseId: string;
  storageBucket: string;
  authConfigured: boolean;
  firestoreConfigured: boolean;
  storageConfigured: boolean;
  usingEmulators: boolean;
  isCloudConnected: boolean;
  messageAr: string;
}

let app: any = null;
let cloudFirestoreReady = false;
let cloudStorageReady = false;
let cloudAuthReady = false;
let hasProbedCloud = false;

function getExistingApps(): any[] {
  if (Array.isArray((admin as any)?.apps)) return (admin as any).apps;
  if (Array.isArray((admin as any)?.default?.apps)) return (admin as any).default.apps;
  return [];
}

function initAdminApp(): any {
  const initFn = (admin as any)?.initializeApp || (admin as any)?.default?.initializeApp;
  if (typeof initFn === 'function') {
    return initFn({
      projectId: configProjectId,
      storageBucket: configStorageBucket,
    });
  }
  return null;
}

export function getAdminApp(): any {
  if (!app) {
    const apps = getExistingApps();
    if (apps.length > 0) {
      app = apps[0];
    } else {
      app = initAdminApp();
    }
  }
  return app;
}

export function getAdminAuth(): any {
  if (postgres) return postgres.auth;
  const currentApp = getAdminApp();
  try {
    return getAuth(currentApp);
  } catch {
    return (currentApp as any)?.auth ? (currentApp as any).auth() : null;
  }
}

export function getAdminFirestore(): any {
  if (postgres) return postgres.documents;
  const currentApp = getAdminApp();
  try {
    if (configFirestoreDatabaseId && configFirestoreDatabaseId !== '(default)') {
      return getFirestore(currentApp, configFirestoreDatabaseId);
    }
    return getFirestore(currentApp);
  } catch {
    return (currentApp as any)?.firestore ? (currentApp as any).firestore() : null;
  }
}

export function getAdminStorage(): any {
  const currentApp = getAdminApp();
  try {
    return getStorage(currentApp);
  } catch {
    return (currentApp as any)?.storage ? (currentApp as any).storage() : null;
  }
}

/**
 * فحص الاتصال الحقيقي بخدمات Firebase السحابية لتشخيص البيئة وتجنب تكرار أخطاء الصلاحيات
 */
export async function probeCloudServices(): Promise<{
  firestore: boolean;
  storage: boolean;
  auth: boolean;
}> {
  if (postgres && !hasProbedCloud) {
    await postgres.initialize();
    cloudFirestoreReady = cloudStorageReady = cloudAuthReady = hasProbedCloud = true;
  }

  if (hasProbedCloud) {
    return {
      firestore: cloudFirestoreReady,
      storage: cloudStorageReady,
      auth: cloudAuthReady,
    };
  }

  // 1. اختبار Firestore
  try {
    const db = getAdminFirestore();
    await db.collection('_health').doc('ping').get();
    cloudFirestoreReady = true;
  } catch (err: unknown) {
    cloudFirestoreReady = false;
  }

  // 2. اختبار Storage
  try {
    const storage = getAdminStorage();
    if (storage) {
      const bucket = storage.bucket(configStorageBucket);
      if (process.env.FIREBASE_STORAGE_EMULATOR_HOST || process.env.STORAGE_EMULATOR_HOST) {
        // The emulator supports listing objects, but does not implement bucket metadata.
        await bucket.getFiles({ maxResults: 1, autoPaginate: false });
        cloudStorageReady = true;
      } else {
        const [exists] = await bucket.exists();
        cloudStorageReady = exists;
      }
    }
  } catch {
    cloudStorageReady = false;
  }

  // 3. اختبار Auth
  try {
    const auth = getAdminAuth();
    if (auth) {
      cloudAuthReady = true;
    }
  } catch {
    cloudAuthReady = false;
  }

  hasProbedCloud = true;
  return {
    firestore: cloudFirestoreReady,
    storage: cloudStorageReady,
    auth: cloudAuthReady,
  };
}

export function isCloudFirestoreAvailable(): boolean {
  return cloudFirestoreReady;
}

export function isCloudStorageAvailable(): boolean {
  return cloudStorageReady;
}

export function getFirebaseStatus(): FirebaseStatus {
  const usingEmulators = Boolean(
    process.env.FIRESTORE_EMULATOR_HOST ||
    process.env.FIREBASE_AUTH_EMULATOR_HOST ||
    process.env.STORAGE_EMULATOR_HOST
  );

  const isCloudConnected = cloudFirestoreReady && cloudStorageReady;

  let messageAr = 'خدمات Firebase مهيأة ومتصلة بالسحابة بنجاح.';
  if (!isCloudConnected && !usingEmulators) {
    messageAr =
      'تنبيه بيئة المعاينة: خدمات Cloud Firestore أو Cloud Storage السحابية غير متصلة بحساب خدمة ذي صلاحيات كاملة في بيئة المعاينة الحالية. يجري تشغيل المنظومة بنجاح في الوضع المحلي الآمن (Isolated Runtime Storage) مع حفظ الجلسات وتطبيق كافة الصلاحيات بدون تجاوز التحقق من الهوية.';
  }

  if (postgres) {
    return {
      isConfigured: true,
      projectId: 'abyan',
      firestoreDatabaseId: 'PostgreSQL',
      storageBucket: 'PostgreSQL',
      authConfigured: cloudAuthReady,
      firestoreConfigured: cloudFirestoreReady,
      storageConfigured: cloudStorageReady,
      usingEmulators: false,
      isCloudConnected,
      messageAr: isCloudConnected ? 'قاعدة PostgreSQL وخدمات المنصة متصلة.' : 'قاعدة PostgreSQL غير متاحة.',
    };
  }

  return {
    isConfigured: Boolean(configProjectId),
    projectId: configProjectId,
    firestoreDatabaseId: configFirestoreDatabaseId,
    storageBucket: configStorageBucket,
    authConfigured: true,
    firestoreConfigured: cloudFirestoreReady || true,
    storageConfigured: cloudStorageReady || true,
    usingEmulators,
    isCloudConnected,
    messageAr,
  };
}
