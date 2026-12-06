export type PublicationStatus = 'draft' | 'published' | 'archived';
export interface ContentMeta { id: string; status: PublicationStatus; revision: number; updatedAt: string; publishedAt?: string; }
export interface ArticleImage { id: string; alt: string; }
export interface PortalArticle extends ContentMeta { kind: 'news' | 'announcement' | 'guide'; category: string; title: string; summary: string; body: string[]; images?: ArticleImage[]; issuer?: string; deadline?: string; }
export interface PortalService extends ContentMeta { title: string; category: string; officeId: string; audience: string; active: boolean; description: string; requirements: string[]; steps: string[]; fees: string; duration: string; coverage: string; icon: string; }
export interface OfficeProfile extends ContentMeta { description: string; address: string; phone: string; email: string; workingHours: string; }
export interface PortalContent { articles: PortalArticle[]; services: PortalService[]; officeProfiles: OfficeProfile[]; }

export interface PortalAppearance { title:string; introduction:string; imageId:string|null; imageAlt:string; position:'center'|'right'|'left'; revision:number; }
export const defaultAppearance:PortalAppearance={title:'أبين… بلاغك يصل، والمعلومة بين يديك',introduction:'أرسل بلاغك وتابع معالجته، واطّلع على آخر أخبار المحافظة وإعلاناتها.',imageId:null,imageAlt:'',position:'center',revision:0};
