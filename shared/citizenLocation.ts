import type { CitizenLocation } from './citizen';
export function validateCitizenLocation(value: unknown): CitizenLocation | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const v=value as Record<string,unknown>;
  if(Object.keys(v).some(key=>!['latitude','longitude','accuracy'].includes(key))) return undefined;
  const {latitude,longitude,accuracy}=v;
  if(typeof latitude!=='number'||!Number.isFinite(latitude)||latitude < -90||latitude > 90
    ||typeof longitude!=='number'||!Number.isFinite(longitude)||longitude < -180||longitude > 180
    ||typeof accuracy!=='number'||!Number.isFinite(accuracy)||accuracy < 0) return undefined;
  return {latitude,longitude,accuracy};
}
