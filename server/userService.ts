import { getAdminFirestore, isCloudFirestoreAvailable } from './firebaseAdmin.js';
import { AppUser } from './types.js';

// Local user store ensuring instant fallback during testing or preview
export const localUsersMap = new Map<string, AppUser>();

export async function getUserProfile(uid: string): Promise<AppUser | null> {
  if (isCloudFirestoreAvailable()) {
    try {
      const db = getAdminFirestore();
      const docSnap = await db.collection('users').doc(uid).get();
      if (docSnap.exists) {
        const data = docSnap.data() as AppUser;
        localUsersMap.set(uid, data);
        return data;
      }
    } catch {
      return null;
    }
    return null;
  }

  if (process.env.NODE_ENV === 'production') return null;
  return localUsersMap.get(uid) || null;
}

export async function getUserByEmail(email: string): Promise<AppUser | null> {
  const normalizedEmail = email.toLowerCase().trim();
  if (isCloudFirestoreAvailable()) {
    try {
      const db = getAdminFirestore();
      const snap = await db
        .collection('users')
        .where('email', '==', normalizedEmail)
        .limit(1)
        .get();
      if (!snap.empty) {
        const data = snap.docs[0].data() as AppUser;
        localUsersMap.set(data.uid, data);
        return data;
      }
    } catch {
      // Fallback cleanly
    }
  }

  for (const user of localUsersMap.values()) {
    if (user.email.toLowerCase() === normalizedEmail) {
      return user;
    }
  }
  return null;
}

export async function saveUserProfile(user: AppUser): Promise<void> {
  localUsersMap.set(user.uid, user);
  if (isCloudFirestoreAvailable()) {
    try {
      const db = getAdminFirestore();
      await db.collection('users').doc(user.uid).set(user, { merge: true });
    } catch {
      // Quiet fallback
    }
  }
}
