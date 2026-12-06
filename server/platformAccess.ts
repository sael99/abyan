import type { AppUser } from './types.js';

let administratorUid: string | undefined;
export function setPlatformAdminUid(uid?: string) { administratorUid = uid; }
export function platformAdminUid() { return administratorUid; }
export function isPlatformAdmin(user: AppUser): boolean {
  return Boolean(administratorUid && user.uid === administratorUid && user.isActive);
}

let governorUid: string | undefined;
export function setGovernorUid(uid?: string) { governorUid = uid; }
export function configuredGovernorUid() { return governorUid; }
export function isGovernor(user: AppUser) {
  return Boolean(governorUid && user.uid === governorUid && user.isActive
    && user.officeId === 'governor_office' && user.role === 'manager');
}
export function canAdministerPlatform(user: AppUser) {
  return isPlatformAdmin(user) || isGovernor(user);
}
