export type BulletinKind = 'news' | 'announcement';

export const MAX_BULLETIN_IMAGES = 4;
export const MAX_BULLETIN_IMAGE_BYTES = 768 * 1024;

export interface BulletinImage { id: string; alt: string }

export interface BulletinText {
  kind: BulletinKind;
  title: string;
  summary: string;
  body: string[];
  images?: BulletinImage[];
  issuer?: string;
  deadline?: string;
}

export interface PublishedBulletin extends BulletinText {
  id: string;
  status: 'published';
  revision: number;
  updatedAt: string;
  publishedAt: string;
  category: string;
}

export interface Bulletin {
  createdByUid?: string;
  id: string;
  revision: number;
  updatedAt: string;
  draft: BulletinText;
  published?: PublishedBulletin;
}
