import snapshot from './homepage.json';
import { serviceCatalog, updates } from './portalDefaults';
import type { Homepage } from './homepage';
import type { PortalContent } from './portalContent';

declare global {
  interface Window {
    ABYAN_PORTAL?: { correspondenceUrl?: string; operationsUrl?: string };
  }
}

function platformLink(value: string | undefined, fallback: string) {
  if (!value) return fallback;
  try {
    const url = new URL(value, location.origin);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : fallback;
  } catch {
    return fallback;
  }
}

export const correspondenceLink = platformLink(window.ABYAN_PORTAL?.correspondenceUrl, '/correspondence/');
const operationsLink = platformLink(window.ABYAN_PORTAL?.operationsUrl, '/operations/');

export const homepage = snapshot as unknown as Homepage;
for (const section of [homepage.header, ...homepage.sections, homepage.footer]) {
  for (const item of section.items) {
    if (item.href === '/staff') item.href = correspondenceLink;
    if (item.href === '/services/complaints/apply?kind=report') {
      item.href = '/services/complaints/apply';
      item.title = 'تقديم شكوى أو مقترح';
    }
    if (item.href === '/services/track') item.title = 'متابعة طلب';
  }
}
homepage.sections.find(section => section.id === 'quick')?.items.push(
  { id: 'correspondence', title: 'المراسلات الحكومية', description: 'دخول الموظفين', href: correspondenceLink, image: null },
  { id: 'operations', title: 'غرف العمليات', description: 'البلاغات والتنسيق', href: operationsLink, image: null },
);

const publication = { status: 'published' as const, revision: 1, updatedAt: '' };
export const publicContent: PortalContent = {
  articles: updates.map(article => ({ ...article, ...publication, kind: 'guide' })),
  services: serviceCatalog.map(service => ({
    ...service, ...publication, steps: [], fees: 'قيد الاعتماد', duration: 'بحسب الطلب', coverage: 'محافظة أبين',
  })),
  officeProfiles: [],
};
