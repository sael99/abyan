import { postgres } from './postgresServices.js';
import { buffer } from 'node:stream/consumers';
import {readHomepage,publicHomepage,saveHomepage} from './homepage.js';
import {homeImageIds} from '../shared/homepage.js';
import {defaultAppearance} from '../shared/portalContent.js';
import multer from 'multer';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { configStorageBucket, getAdminStorage } from './firebaseAdmin.js';
import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { getAdminFirestore, isCloudFirestoreAvailable } from './firebaseAdmin.js';
import { authenticateToken, type AuthenticatedRequest } from './middleware.js';
import { canAdministerPlatform } from './platformAccess.js';
import { makeAuditEvent } from './audit.js';
import { serviceCatalog, updates } from './portalDefaults.js';
import type { PortalArticle, PortalService, OfficeProfile, PortalContent, PublicationStatus } from '../shared/portalContent.js';

const collections = { articles: 'portalArticles', services: 'portalServices', offices: 'portalOfficeProfiles' } as const;
type Section = keyof typeof collections;
function fail(status: number, message: string): never { throw { status, message }; }
function database(): FirebaseFirestore.Firestore { if (!isCloudFirestoreAvailable()) fail(503, 'قاعدة المحتوى غير متاحة'); return getAdminFirestore(); }
const keys = (input: object, allowed: string[]) => { if (Object.keys(input).some(key => !allowed.includes(key))) fail(400, 'يتضمن الطلب حقولاً غير مسموح بها'); };
function text(input: Record<string, unknown>, key: string, max: number, required = true) {
  const value = input[key];
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) fail(400, 'تحقق من الحقل: ' + key);
  return value.trim();
}
function lines(input: Record<string, unknown>, key: string, max: number, required = false) {
  const value = input[key];
  if (!Array.isArray(value) || value.length > 40 || value.some(line => typeof line !== 'string' || line.length > max)) fail(400, 'تحقق من القائمة: ' + key);
  const result = value.map(line => line.trim()).filter(Boolean);
  if (required && !result.length) fail(400, 'أدخل نص المحتوى');
  return result;
}

export async function initializePortalContent() {
  const db = database();
  await db.runTransaction(async tx => {
    const marker = db.doc('platform/contentMigration');
    if ((await tx.get(marker)).exists) return;
    const now = new Date().toISOString();
    const refs = [...updates.map(item => db.collection(collections.articles).doc(item.id)), ...serviceCatalog.map(item => db.collection(collections.services).doc(item.id))];
    const existing = await tx.getAll(...refs);
    updates.forEach((item, i) => { if (!existing[i].exists) tx.create(refs[i], { ...item, kind: 'guide', status: 'published', revision: 1, updatedAt: now, publishedAt: now, position: i }); });
    serviceCatalog.forEach((item, i) => { if (!existing[updates.length + i].exists) tx.create(refs[updates.length + i], {
      ...item, status: 'published', revision: 1, updatedAt: now, position: i,
      fees: item.active ? 'لا يتطلب النموذج سداد رسوم' : 'تُعلن عند اعتماد الخدمة',
      duration: 'تحددها الجهة المختصة؛ لم تعتمد مدة منشورة بعد.', coverage: item.active ? 'محافظة أبين' : 'يحدد عند تفعيل الخدمة',
      steps: item.active ? ['أدخل الموضوع والتفاصيل ورقم جوالك.', 'أرسل الطلب واحتفظ بالرقم الصادر.', 'تابع الرد واستكمل البيانات عند طلبها.'] : [],
    }); });
    tx.create(marker, { version: 1, initializedAt: now });
  });
}

function articleView(data: Record<string, any>, id: string): PortalArticle {
  return { id, kind: data.kind, category: data.category, title: data.title, summary: data.summary, body: id === 'using-the-portal' && Array.isArray(data.body)
      ? data.body.map((paragraph: string) => paragraph.replace(' هذا المحتوى دليل للنسخة التجريبية وليس إعلاناً حكومياً منشوراً.', ''))
      : data.body, images: data.images ?? [],
    ...(data.kind === 'announcement' ? { issuer: data.issuer ?? '', deadline: data.deadline ?? '' } : {}),
    status: data.status, revision: data.revision, updatedAt: data.updatedAt, ...(data.publishedAt ? { publishedAt: data.publishedAt } : {}) };
}
function serviceView(data: Record<string, any>, id: string): PortalService {
  return { id, title: data.title, category: data.category, officeId: data.officeId, audience: data.audience,
    active: id === 'complaints', description: data.description, requirements: data.requirements, steps: data.steps,
    fees: data.fees === 'لا توجد خطوة سداد في النموذج التجريبي' ? 'لا يتطلب النموذج سداد رسوم' : data.fees, duration: data.duration, coverage: data.coverage, icon: data.icon,
    status: data.status, revision: data.revision, updatedAt: data.updatedAt };
}
function officeView(data: Record<string, any>, id: string): OfficeProfile {
  return { id, description: data.description, address: data.address, phone: data.phone, email: data.email, workingHours: data.workingHours,
    status: data.status, revision: data.revision, updatedAt: data.updatedAt };
}
export async function readPortalContent(publicOnly: boolean): Promise<PortalContent> {
  const db = database();
  const read = async (name: string) => (await (publicOnly ? db.collection(name).where('status', '==', 'published') : db.collection(name)).get()).docs;
  const [articles, services, offices] = await Promise.all(Object.values(collections).map(read));
  return {
    articles: [...articles.map(doc => articleView(doc.data(), doc.id)), ...(postgres ? (await postgres.documents.collection('portalBulletins').get()).docs.flatMap(doc => { const published = doc.data()?.published as PortalArticle | undefined; return published ? [published] : []; }) : [])].sort((a,b) => (b.publishedAt ?? b.updatedAt).localeCompare(a.publishedAt ?? a.updatedAt) || a.id.localeCompare(b.id)),
    services: services.sort((a,b) => (a.data().position ?? 100) - (b.data().position ?? 100)).map(doc => serviceView(doc.data(), doc.id)),
    officeProfiles: offices.map(doc => officeView(doc.data(), doc.id)),
  };
}
async function saveContent(req: AuthenticatedRequest) {
  const section = req.params.section as Section;
  if (!Object.hasOwn(collections, section)) fail(404, 'نوع المحتوى غير موجود');
  const input = req.body;
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail(400, 'بيانات المحتوى غير صالحة');
  const { id, revision, status } = input;
  if (id !== undefined && (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(id))) fail(400, 'معرّف المحتوى غير صالح');
  if (!Number.isSafeInteger(revision) || revision < 0 || !['draft', 'published', 'archived'].includes(status)) fail(400, 'الإصدار أو حالة النشر غير صالحة');
  const reason = text(input, 'reason', 1000);
  const common = ['id','revision','status','reason'];
  let value: Record<string, unknown>;
  if (section === 'articles') {
    keys(input, [...common, 'kind','category','title','summary','body','images','issuer','deadline']);
    if (!['news','announcement','guide'].includes(input.kind)) fail(400, 'حدد خبرًا أو إعلانًا أو دليلاً');
    value = { kind: input.kind, category: text(input,'category',80), title: text(input,'title',180), summary: text(input,'summary',500), body: lines(input,'body',3000,true) };
    if (input.kind === 'announcement') {
      if (input.issuer !== undefined) value.issuer = text(input, 'issuer', 180, false);
      if (input.deadline !== undefined) {
        const deadline = text(input, 'deadline', 10, false);
        if (deadline && (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(deadline) || Number.isNaN(Date.parse(deadline)) || new Date(deadline).toISOString().slice(0,10) !== deadline)) fail(400, 'أدخل موعداً نهائياً صحيحاً بصيغة سنة-شهر-يوم');
        value.deadline = deadline;
      }
    } else {
      if (input.issuer || input.deadline) fail(400, 'الجهة المعلنة والموعد النهائي خاصان بالإعلانات');
      value.issuer = ''; value.deadline = '';
    }
    if (input.images !== undefined) {
      if (!Array.isArray(input.images) || input.images.length > 6 || input.images.some((image:any) => !image || Object.keys(image).some(k=>!['id','alt'].includes(k)) || !/^[a-f0-9-]{36}$/.test(image.id) || typeof image.alt !== 'string' || !image.alt.trim() || image.alt.length > 300) || new Set(input.images.map((i:any)=>i.id)).size !== input.images.length) fail(400,'أضف حتى 6 صور مع وصف لكل صورة');
      value.images=input.images.map((i:any)=>({id:i.id,alt:i.alt.trim()}));
    }
  } else if (section === 'services') {
    keys(input, [...common, 'title','category','officeId','audience','description','requirements','steps','fees','duration','coverage']);
    if (!id) fail(400, 'اختر خدمة قائمة');
    value = { title: text(input,'title',180), category: text(input,'category',80), officeId: text(input,'officeId',100,false), audience: text(input,'audience',200),
      description: text(input,'description',3000), requirements: lines(input,'requirements',500), steps: lines(input,'steps',500),
      fees: text(input,'fees',1000), duration: text(input,'duration',1000), coverage: text(input,'coverage',1000) };
  } else {
    keys(input, [...common, 'description','address','phone','email','workingHours']);
    if (!id) fail(400, 'اختر مكتباً قائماً');
    value = { description: text(input,'description',5000), address: text(input,'address',500,false), phone: text(input,'phone',80,false), email: text(input,'email',254,false), workingHours: text(input,'workingHours',500,false) };
    if (value.email && !/^\S+@\S+\.\S+$/.test(String(value.email))) fail(400, 'البريد الإلكتروني غير صالح');
  }
  const db = database(), contentId = id ?? randomUUID(), ref = db.collection(collections[section]).doc(contentId);
  await db.runTransaction(async tx => {
    const snapshot = await tx.get(ref), before = snapshot.data();
    if (section === 'services' && !snapshot.exists) fail(404, 'الخدمة غير موجودة');
    if (section === 'articles' && id && !snapshot.exists) fail(404, 'المحتوى غير موجود');
    if (section === 'offices' && !(await tx.get(db.collection('offices').doc(contentId))).exists) fail(404, 'المكتب غير موجود');
    if (section === 'services' && value.officeId && !(await tx.get(db.collection('offices').doc(String(value.officeId)))).exists) fail(400, 'الجهة المختارة غير موجودة');
    if (section === 'articles' && Array.isArray(value.images)) {
      for (const image of value.images) if (!(await tx.get(db.collection('portalImages').doc(image.id))).exists) fail(400,'الصورة غير موجودة؛ أعد رفعها');
    }
    if ((before?.revision ?? 0) !== revision) fail(409, 'عُدّل المحتوى في جلسة أخرى. أعد تحميله قبل الحفظ.');
    // Publishing service information must never change workflow ownership or enable a new workflow.
    if (section === 'services' && contentId === 'complaints' && value.officeId !== 'governor_office') fail(400, 'الجهة المالكة للشكاوى مرتبطة بمسارها التشغيلي ولا تُغيّر من لوحة المحتوى');
    const now = new Date().toISOString();
    const after = { ...before, ...value, id: contentId, status: status as PublicationStatus, revision: revision + 1,
      updatedAt: now, updatedBy: req.user!.uid, createdAt: before?.createdAt ?? now,
      ...(status === 'published' && before?.status !== 'published' ? { publishedAt: now } : {}) };
    tx.set(ref, after);
    const event = makeAuditEvent(req.user!.officeId, req.user!, 'portal_content_changed', contentId, undefined,
      JSON.stringify({ section, reason, before: before ?? null, after }));
    tx.create(db.collection('auditEvents').doc(event.id), event);
  });
  return { id: contentId, revision: revision + 1 };
}
export function portalContentRouter() {
  const router = Router();
  async function appearance(){const data=(await database().doc('platform/portalAppearance').get()).data();return data?{title:data.title,introduction:data.introduction,imageId:data.imageId,imageAlt:data.imageAlt,position:data.position,revision:data.revision}:defaultAppearance;}
  router.get('/public/appearance',async (_req,res)=>{res.set('Cache-Control','no-store');try{res.json(await appearance());}catch{res.status(503).json({error:'تعذر تحميل إعدادات الواجهة'});}});
  router.get('/public/portal-content', async (_req,res) => {
    res.set('Cache-Control','no-store');
    try { res.json(await readPortalContent(true)); } catch { res.status(503).json({error:'تعذر تحميل محتوى البوابة. حاول مجدداً.'}); }
  });
  router.use('/admin/content', authenticateToken, (req: AuthenticatedRequest,res,next) => {
    res.set('Cache-Control','no-store');
    if (!canAdministerPlatform(req.user!)) { res.status(403).json({error:'إدارة محتوى البوابة من صلاحية صائل منير وحده'}); return; }
    next();
  });
  const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:5*1024*1024,files:1,fields:0}}).single('image');
  router.post('/admin/content/images', (req,res)=>{
    upload(req,res,async error=>{
      if(error){res.status(400).json({error:'ارفع صورة واحدة بحد أقصى 5 ميغابايت'});return;}
      try {
        const file=req.file,b=file?.buffer;
        const valid=b && ((b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) || (b[0]===255&&b[1]===216&&b[2]===255) || (b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP'));
        if(!valid)fail(400,'الصيغ المدعومة: JPEG وPNG وWebP فقط');
        let decoded;try{decoded=await loadImage(b!);}catch{fail(400,'ملف الصورة تالف أو غير صالح');}
        if(!decoded.width||!decoded.height||decoded.width*decoded.height>20000000||decoded.width>10000||decoded.height>10000)fail(400,'أبعاد الصورة أكبر من الحد المسموح (20 مليون بكسل)');
        const scale=Math.min(1,2000/Math.max(decoded.width,decoded.height));const canvas=createCanvas(Math.max(1,Math.round(decoded.width*scale)),Math.max(1,Math.round(decoded.height*scale)));canvas.getContext('2d').drawImage(decoded,0,0,canvas.width,canvas.height);
        const bytes=await canvas.encode('webp',80),id=randomUUID(),path='portal-images/'+id+'.webp';
        const metadata={contentType:'image/webp',cacheControl:'private,no-store'};
        if (postgres) await postgres.files.save(path, bytes);
        else await getAdminStorage().bucket(configStorageBucket).file(path).save(bytes,{resumable:false,metadata});
        const variants:Record<string,{path:string;width:number;height:number;size:number}>={};
        for(const width of [480,960,1600]){
          if(canvas.width<=width){variants[width]={path,width:canvas.width,height:canvas.height,size:bytes.length};continue;}
          const resized=createCanvas(width,Math.max(1,Math.round(canvas.height*width/canvas.width)));resized.getContext('2d').drawImage(canvas,0,0,resized.width,resized.height);
          const variant=await resized.encode('webp',80),variantPath='portal-images/'+id+'-'+width+'.webp';
          if (postgres) await postgres.files.save(variantPath, variant);
          else await getAdminStorage().bucket(configStorageBucket).file(variantPath).save(variant,{resumable:false,metadata});
          variants[width]={path:variantPath,width:resized.width,height:resized.height,size:variant.length};
        }
        await database().collection('portalImages').doc(id).set({id,path,format:'webp',variants,createdAt:new Date().toISOString(),createdBy:(req as AuthenticatedRequest).user!.uid,width:canvas.width,height:canvas.height,size:bytes.length});
        res.status(201).json({id});
      }catch(err){const e=err as {status?:number;message?:string};res.status(e.status??503).json({error:e.status?e.message:'تعذر رفع الصورة، حاول مجدداً'});}
    });
  });
  async function sendImage(req:any,res:any,publicOnly:boolean){
    res.set('Cache-Control','private, no-store');res.set('X-Content-Type-Options','nosniff');
    try{const id=req.params.imageId;if(!/^[a-f0-9-]{36}$/.test(id)){res.sendStatus(404);return;}
      if(publicOnly){const article=(await database().collection('portalArticles').doc(req.params.articleId).get()).data();if(article?.status!=='published'||!article.images?.some((i:any)=>i.id===id)){res.sendStatus(404);return;}}
      const metadata=(await database().collection('portalImages').doc(id).get()).data();if(!metadata){res.sendStatus(404);return;}
      const width=typeof req.query.width==='string'&&['480','960','1600'].includes(req.query.width)?Number(req.query.width):0;
      const variant=width?metadata.variants?.[width]:undefined;
      const path = variant?.path ?? metadata.path ?? ('portal-images/'+id+'.png');
      const stored = postgres ? await postgres.files.get(path) : null;
      if (postgres && !stored) { res.sendStatus(404); return; }
      const bytes = stored ? await buffer(stored.stream) : (await getAdminStorage().bucket(configStorageBucket).file(path).download())[0];
      if(width&&!variant&&metadata.format!=='webp'){
        // Old uploads remain unchanged in Storage. Serve a bounded derivative only after authorization.
        const decoded=await loadImage(bytes),scale=Math.min(1,width/decoded.width);
        const canvas=createCanvas(Math.max(1,Math.round(decoded.width*scale)),Math.max(1,Math.round(decoded.height*scale)));canvas.getContext('2d').drawImage(decoded,0,0,canvas.width,canvas.height);
        res.type('webp').send(await canvas.encode('webp',80));return;
      }
      res.type(metadata.format==='webp'?'webp':'png').send(bytes);
    }catch{res.sendStatus(404);}
  }

  router.get('/admin/content/images/:imageId',(req,res)=>{void sendImage(req,res,false);});
  router.get('/public/homepage',async(_req,res)=>{res.set('Cache-Control','no-store');try{res.json(publicHomepage(await readHomepage()));}catch{res.status(503).json({error:'تعذر تحميل الصفحة الرئيسية'});}});
  router.get('/admin/content/homepage',async(_req,res)=>{try{res.json(await readHomepage());}catch{res.status(503).json({error:'تعذر تحميل إعدادات الصفحة'});}});
  router.put('/admin/content/homepage',async(req:AuthenticatedRequest,res)=>{try{res.json(await saveHomepage(req));}catch(err){const e=err as {status?:number;message?:string};res.status(e.status??503).json({error:e.status?e.message:'تعذر حفظ إعدادات الصفحة'});}});
  router.get('/public/homepage/images/:imageId',async(req,res)=>{res.set('Cache-Control','private, no-store');try{if(!homeImageIds(await readHomepage(),true).includes(req.params.imageId)){res.sendStatus(404);return;}await sendImage(req,res,false);}catch{res.sendStatus(404);}});
  router.get('/admin/content/appearance',async (_req,res)=>{try{res.json(await appearance());}catch{res.status(503).json({error:'تعذر تحميل الإعدادات'});}});
  router.put('/admin/content/appearance',async (req:AuthenticatedRequest,res)=>{try{
    if((await database().doc('platform/homepage').get()).exists)fail(409,'تدار الافتتاحية الآن من محرر الصفحة الرئيسية');
    const input=req.body;if(!input||typeof input!=='object'||Array.isArray(input))fail(400,'بيانات غير صالحة');
    keys(input,['title','introduction','imageId','imageAlt','position','revision','reason']);
    const title=text(input,'title',120),introduction=text(input,'introduction',500),imageAlt=text(input,'imageAlt',300,!!input.imageId),reason=text(input,'reason',1000);
    if(!['center','left','right'].includes(input.position)||!Number.isSafeInteger(input.revision)||input.revision<0||!(input.imageId===null||(typeof input.imageId==='string'&&/^[a-f0-9-]{36}$/.test(input.imageId))))fail(400,'تحقق من الصورة وموضعها والإصدار');
    const db=database();await db.runTransaction(async tx=>{const ref=db.doc('platform/portalAppearance'),before=(await tx.get(ref)).data()??defaultAppearance;
      if(before.revision!==input.revision)fail(409,'عُدّلت الإعدادات في جلسة أخرى؛ أعد تحميل النسخة المحفوظة');
      if(input.imageId&&!(await tx.get(db.collection('portalImages').doc(input.imageId))).exists)fail(400,'الصورة غير موجودة');
      const after={title,introduction,imageId:input.imageId,imageAlt,position:input.position,revision:input.revision+1,updatedAt:new Date().toISOString(),updatedBy:req.user!.uid};tx.set(ref,after);
      const event=makeAuditEvent(req.user!.officeId,req.user!,'portal_content_changed','portalAppearance',undefined,JSON.stringify({section:'appearance',reason,before,after}));tx.create(db.collection('auditEvents').doc(event.id),event);
    });res.json(await appearance());
  }catch(err){const e=err as {status?:number;message?:string};res.status(e.status??503).json({error:e.status?e.message:'تعذر حفظ إعدادات الواجهة'});}});
  router.get('/public/appearance/images/:imageId',async (req,res)=>{res.set('Cache-Control','private, no-store');try{if((await database().doc('platform/homepage').get()).exists || (await appearance()).imageId!==req.params.imageId){res.sendStatus(404);return;}await sendImage(req,res,false);}catch{res.sendStatus(404);}});
  router.get('/admin/content', async (_req,res) => {
    try { res.json(await readPortalContent(false)); } catch { res.status(503).json({error:'تعذر تحميل المحتوى'}); }
  });
  router.put('/admin/content/:section', async (req: AuthenticatedRequest,res) => {
    if (req.params.section === 'articles') { res.sendStatus(404); return; }
    try { res.json(await saveContent(req)); } catch (err) { const e = err as {status?:number;message?:string}; res.status(e.status??503).json({error:e.status?e.message:'تعذر حفظ المحتوى'}); }
  });
  return router;
}
