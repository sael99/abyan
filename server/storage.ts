import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { postgres } from './postgresServices.js';
import { configStorageBucket, getAdminStorage, isCloudStorageAvailable } from './firebaseAdmin.js';

export const MAX_ATTACHMENTS = 3;
export const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB

export const ALLOWED_MIME_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
];

export interface ValidationResult {
  valid: boolean;
  mimeType?: string;
  error?: string;
}

/**
 * فحص التوقيع السحري (Magic Bytes) للتأكد من المحتوى الفعلي للملف
 */
export function validateMagicBytes(buffer: Buffer, declaredType: string, filename: string): ValidationResult {
  if (buffer.length === 0) {
    return { valid: false, error: 'الملف المرفوع فارغ' };
  }

  if (buffer.length > MAX_FILE_SIZE) {
    return { valid: false, error: 'حجم الملف يتجاوز الحد الأقصى المسموح به (5 ميغابايت)' };
  }

  const ext = path.extname(filename).toLowerCase();

  // PDF: %PDF- (0x25 0x50 0x44 0x46)
  if (
    buffer.length >= 4 &&
    buffer[0] === 0x25 &&
    buffer[1] === 0x24 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46
  ) {
    if (ext === '.pdf' && (declaredType === 'application/pdf' || !declaredType)) {
      return { valid: true, mimeType: 'application/pdf' };
    }
  }

  // PNG: \x89PNG (0x89 0x50 0x4E 0x47)
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4E &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0D &&
    buffer[5] === 0x0A &&
    buffer[6] === 0x1A &&
    buffer[7] === 0x0A
  ) {
    if (ext === '.png' && (declaredType === 'image/png' || !declaredType)) {
      return { valid: true, mimeType: 'image/png' };
    }
  }

  // JPEG: 0xFF 0xD8 0xFF
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xFF &&
    buffer[1] === 0xD8 &&
    buffer[2] === 0xFF
  ) {
    if (['.jpg', '.jpeg'].includes(ext) && (['image/jpeg', 'image/jpg'].includes(declaredType) || !declaredType)) {
      return { valid: true, mimeType: 'image/jpeg' };
    }
  }

  // Flexible check for standard valid PDF documents starting with %PDF
  if (buffer.length >= 4 && buffer.toString('ascii', 0, 4) === '%PDF') {
    if (ext === '.pdf') {
      return { valid: true, mimeType: 'application/pdf' };
    }
  }

  return {
    valid: false,
    error: 'نوع الملف غير مسموح به أو لا يطابق توقيعه الرقمي. الأنواع المقبولة فقط: PDF و PNG و JPEG.',
  };
}

const LOCAL_STORAGE_DIR = path.resolve(process.cwd(), '.runtime_storage');
if (!postgres && !fs.existsSync(LOCAL_STORAGE_DIR)) {
  fs.mkdirSync(LOCAL_STORAGE_DIR, { recursive: true });
}

/**
 * حفظ المرفق في Cloud Storage مع دعم التخزين المحلي الآمن عند العمل بالمحاكيات أو المعاينة
 */
export async function uploadPrivateAttachment(
  letterId: string,
  buffer: Buffer,
  originalFilename: string,
  mimeType: string,
  requireCloud = false
): Promise<{ storagePath: string; id: string }> {
  const attachmentId = crypto.randomUUID();
  const safeExt = path.extname(originalFilename).toLowerCase();
  const remotePath = `letters/${letterId}/attachments/${attachmentId}${safeExt}`;

  if (postgres) {
    await postgres.files.save(remotePath, buffer);
    return { storagePath: remotePath, id: attachmentId };
  }

  if (requireCloud && !isCloudStorageAvailable()) {
    throw { status: 503, message: 'تخزين المرفقات غير متاح' };
  }
  if (isCloudStorageAvailable()) {
    try {
      const storage = getAdminStorage();
      if (storage) {
        const bucket = storage.bucket(configStorageBucket);
        const file = bucket.file(remotePath);
        await file.save(buffer, {
          contentType: mimeType,
          metadata: {
            letterId,
            attachmentId,
            originalFilename: encodeURIComponent(originalFilename),
          },
          resumable: false,
        });
        if (requireCloud) return { storagePath: remotePath, id: attachmentId };
      }
      if (requireCloud) throw new Error('Cloud Storage unavailable');
    } catch (error) {
      if (requireCloud) throw error;
    }
  }

  // Always write to local isolated runtime storage for instant reliable streaming
  const localFilePath = path.join(LOCAL_STORAGE_DIR, `${attachmentId}${safeExt}`);
  fs.writeFileSync(localFilePath, buffer);

  return {
    storagePath: remotePath,
    id: attachmentId,
  };
}

export async function isPrivateAttachmentAvailable(storagePath: string, attachmentId: string, requireCloud: boolean): Promise<boolean> {
  if (postgres) return postgres.files.exists(storagePath);
  if (requireCloud) {
    if (!isCloudStorageAvailable()) return false;
    const storage = getAdminStorage();
    if (!storage) return false;
    const [exists] = await storage.bucket(configStorageBucket).file(storagePath).exists();
    return exists;
  }
  return fs.existsSync(path.join(LOCAL_STORAGE_DIR, `${attachmentId}${path.extname(storagePath).toLowerCase()}`));
}

/**
 * قراءة المرفق المحمي من Cloud Storage أو التخزين الآمن
 */
export async function getPrivateAttachmentStream(
  storagePath: string,
  attachmentId: string
): Promise<{ stream: NodeJS.ReadableStream; size: number } | null> {
  if (postgres) return postgres.files.get(storagePath);

  // 1. Try Cloud Storage if available
  if (isCloudStorageAvailable()) {
    try {
      const storage = getAdminStorage();
      if (storage) {
        const bucket = storage.bucket(configStorageBucket);
        const file = bucket.file(storagePath);
        const [exists] = await file.exists();
        if (exists) {
          const [metadata] = await file.getMetadata();
          const size = Number(metadata.size) || 0;
          return {
            stream: file.createReadStream(),
            size,
          };
        }
      }
    } catch {
      // Fallback cleanly
    }
  }

  // 2. Try Local isolated runtime storage
  const safeExt = path.extname(storagePath).toLowerCase();
  const localFilePath = path.join(LOCAL_STORAGE_DIR, `${attachmentId}${safeExt}`);
  if (fs.existsSync(localFilePath)) {
    const stat = fs.statSync(localFilePath);
    return {
      stream: fs.createReadStream(localFilePath),
      size: stat.size,
    };
  }

  return null;
}

/**
 * حذف المرفق لتنظيف الملفات غير المرتبطة
 */
export async function deletePrivateAttachment(storagePath: string, attachmentId: string): Promise<void> {
  if (postgres) return postgres.files.delete(storagePath);
  if (isCloudStorageAvailable()) {
    try {
      const storage = getAdminStorage();
      if (storage) {
        const bucket = storage.bucket(configStorageBucket);
        const file = bucket.file(storagePath);
        await file.delete({ ignoreNotFound: true });
      }
    } catch {
      // Ignore
    }
  }

  const safeExt = path.extname(storagePath).toLowerCase();
  const localFilePath = path.join(LOCAL_STORAGE_DIR, `${attachmentId}${safeExt}`);
  if (fs.existsSync(localFilePath)) {
    try {
      fs.unlinkSync(localFilePath);
    } catch {
      // Ignore
    }
  }
}
