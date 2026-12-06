import * as crypto from 'crypto';
import { getAdminFirestore, isCloudFirestoreAvailable } from './firebaseAdmin.js';
import { AuditAction, AuditEvent, OfficeId, UserRole } from './types.js';

// In-memory / local audit cache to ensure durability and instant queries during local tests or preview
const localAuditEvents: AuditEvent[] = [];

export function makeAuditEvent(
  officeId: OfficeId,
  performedBy: { uid: string; displayName: string; role: UserRole },
  action: AuditAction,
  letterId: string,
  letterReference?: string,
  details?: string
): AuditEvent {
  return {
    id: crypto.randomUUID(), officeId, performedByUid: performedBy.uid,
    performedByName: performedBy.displayName, performedByRole: performedBy.role,
    action, letterId, ...(letterReference ? { letterReference } : {}),
    timestamp: new Date().toISOString(), details: details || '',
  };
}

export function rememberAuditEvent(event: AuditEvent): void {
  localAuditEvents.unshift(event);
}

export async function logAuditEvent(
  officeId: OfficeId,
  performedBy: { uid: string; displayName: string; role: UserRole },
  action: AuditAction,
  letterId: string,
  letterReference?: string,
  details?: string,
  transaction?: any
): Promise<AuditEvent> {
  const event = makeAuditEvent(officeId, performedBy, action, letterId, letterReference, details);

  if (isCloudFirestoreAvailable()) {
    try {
      const db = getAdminFirestore();
      const docRef = db.collection('auditEvents').doc(event.id);
      if (transaction) {
        transaction.set(docRef, event);
      } else {
        await docRef.set(event);
      }
    } catch {
      // Quiet fallback
    }
  }

  rememberAuditEvent(event);
  return event;
}

export async function getAuditEventsForOffice(
  officeId: OfficeId,
  limitCount = 100,
  allOffices = false
): Promise<AuditEvent[]> {
  if (isCloudFirestoreAvailable()) {
    try {
      const db = getAdminFirestore();
      const collection = db.collection('auditEvents');
      const snapshot = await (allOffices ? collection : collection.where('officeId', '==', officeId))
        .orderBy('timestamp', 'desc')
        .limit(limitCount)
        .get();

      if (!snapshot.empty) {
        return snapshot.docs.map((doc: any) => doc.data() as AuditEvent);
      }
    } catch {
      // Quiet fallback
    }
  }

  // Fallback to local store filtered strictly by officeId
  return localAuditEvents
    .filter(ev => allOffices || ev.officeId === officeId)
    .slice(0, limitCount);
}
