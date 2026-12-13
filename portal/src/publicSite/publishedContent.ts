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

// Adapt the earlier published hero defaults while keeping editor-authored copy and link destinations.
export function citizenHomepage(home: Homepage): Homepage {
  return {...home, sections: home.sections.map(section => {
    if (section.id !== 'hero') return section;
    const text = {...section.text};
    if (text.description === 'هيبةٌ تُصان، وتنميةٌ تُبنى.') text.description = 'قدّم بلاغًا أو شكوى أو مقترحًا، وتابع ردّ الجهة من هنا.';
    return {...section, text, items: section.items.map(item => {
      if (item.href === '/services/complaints/apply?kind=report' && item.title === 'إرسال بلاغ')
        return {...item, href: '/services/complaints/apply', title: 'تقديم طلب'};
      if (item.href === '/services/track' && ['متابعة بلاغ','متابعة طلب'].includes(item.title)) return {...item, title: 'متابعة طلبي'};
      return item;
    })};
  })};
}
export const homepage = citizenHomepage(snapshot as unknown as Homepage);
for (const section of [homepage.header, ...homepage.sections, homepage.footer]) {
  for (const item of section.items) {
    if (item.href === '/staff') item.href = correspondenceLink;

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
