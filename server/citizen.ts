import {redactCitizenText,privacyTerms} from '../shared/citizenPrivacy.js';
import {redactCitizenFile,validateMasks} from './citizenRedaction.js';
import {encryptContact,decryptContact,queueCitizenMessage,citizenSimulationEnabled} from './citizenMessages.js';
import {processingDaysFor} from './citizenLifecycle.js';
import {canReadCitizen, reviewerIds, auditSensitive, citizenMetrics} from './citizenGovernance.js';
import {citizenCategories, proposalStates, type ProposalState} from '../shared/citizen.js';
import multer from 'multer';
import { loadImage, createCanvas } from '@napi-rs/canvas';
import { randomUUID } from 'node:crypto';
import { uploadPrivateAttachment, getPrivateAttachmentStream, deletePrivateAttachment, validateMagicBytes } from './storage.js';
import { publicCitizenTracking, citizenPolicy, deadline, citizenNotification } from './citizenLifecycle.js';
import type { CitizenFile } from '../shared/citizen.js';
import { validateCitizenLocation } from '../shared/citizenLocation.js';
import { isPlatformAdmin } from './platformAccess.js';
import { createHash, createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { json, Router, type ErrorRequestHandler, type RequestHandler, type Response } from 'express';
import type { Firestore } from 'firebase-admin/firestore';
import {
  citizenActions, citizenKinds, citizenStatuses,
  type CitizenAction, type CitizenEvent, type CitizenKind, type CitizenRequest, type CitizenTracking,
} from '../shared/citizen.js';
import { getAdminFirestore } from './firebaseAdmin.js';
import { authenticateToken, requireRole, type AuthenticatedRequest } from './middleware.js';
import type { Office } from './types.js';

const GOVERNOR = 'governor_office';
const PAGE_SIZE = 25;
const referencePattern = /^(?:[0-9]{6}|[0-9]{8}|CIT-[A-F0-9]{24})$/;
const codePattern = /^[A-Za-z0-9_-]{32}$/;
const hash = (code: string) => createHash('sha256').update(code).digest();

function normalizePhone(value: unknown): string {
  if (typeof value !== 'string' || value.length > 32) return '';
  const phone = value.trim().replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) & 15))
    .replace(/[\s()-]/g, '').replace(/^00/, '+');
  if (/^(?:\+967|0)?7[0-9]{8}$/.test(phone)) return '+967' + phone.slice(-9);
  return /^\+[1-9][0-9]{7,14}$/.test(phone) ? phone : '';
}

function phoneHash(reference: string, phone: string): Buffer {
  const secret = process.env.ABYAN_CITIZEN_PHONE_SECRET
    || (process.env.FIRESTORE_EMULATOR_HOST ? 'abyan-citizen-emulator-only' : '');
  if (!secret) throw new RequestError(503, 'خدمة متابعة الطلبات غير متاحة مؤقتًا.');
  return createHmac('sha256', secret).update(reference + ':' + phone).digest();
}
type StoredRequest = CitizenRequest & { trackingHash: string };

class RequestError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

function citizenDatabase(): Firestore {
  if (process.env.NODE_ENV !== 'production' && process.env.ABYAN_DEMO_MODE === 'true'
    && !process.env.FIRESTORE_EMULATOR_HOST) {
    throw new RequestError(503, 'بوابة المواطنين تحتاج إلى محاكي Firestore في المعاينة المحلية.');
  }
  return getAdminFirestore();
}

const requests = (db = citizenDatabase()) => db.collection('citizenRequests');

function endpoint(handler: (req: AuthenticatedRequest, res: Response) => Promise<void>): RequestHandler {
  return (req, res) => {
    void handler(req, res).catch((error: unknown) => {
      if (error instanceof RequestError) {
        res.status(error.status).json({ error: error.message });
        return;
      }
      console.error('Citizen request operation failed', error instanceof Error ? error.name : 'Unknown error');
      res.status(503).json({ error: 'تعذر إتمام العملية الآن. حاول مرة أخرى لاحقًا.' });
    });
  };
}

function rateLimit(limit: number): RequestHandler {
  const windowMs = 15 * 60_000;
  const counts = new Map<string, number>();
  let resetAt = 0;
  return (req, res, next) => {
    const now = Date.now();
    if (now >= resetAt) {
      counts.clear();
      resetAt = now + windowMs;
    }
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const count = counts.get(key) ?? 0;
    if (count >= limit || (!counts.has(key) && counts.size >= 10_000)) {
      res.set('Retry-After', String(Math.ceil((resetAt - now) / 1000)));
      res.status(429).json({ error: 'تجاوزت الحد المسموح. حاول مرة أخرى لاحقًا.' });
      return;
    }
    counts.set(key, count + 1);
    next();
  };
}

function parseCitizenLocation(value: unknown) {
  if (value === undefined || value === null) return undefined;
  const location = validateCitizenLocation(value);
  if (!location) throw new RequestError(400, 'إحداثيات الموقع أو دقته غير صالحة. أعد تحديد الموقع أو أزله.');
  return location;
}

function requiredText(value: unknown, max: number, label: string): string {
  const result = typeof value === 'string' ? value.trim() : '';
  if (!result || result.length > max) throw new RequestError(400, `أدخل ${label} في حدود ${max} حرفًا.`);
  return result;
}

function tracking(request:CitizenRequest):CitizenTracking { return publicCitizenTracking(request, request.sensitive?'مسار المراجعة المقيدة':request.officeName ?? 'مكتب المحافظ'); }

function staffView({trackingHash,...request}:StoredRequest):CitizenRequest {
 if(!request.sensitive)return request;const terms=request.redactionTerms??[];const redact=(v:string)=>redactCitizenText(v,terms);
 const {redactionTerms,location,...safe}=request;
 return {...safe,subject:redact(safe.subject),details:redact(safe.details),supplementResponse:redact(safe.supplementResponse??''),supplementRequest:redact(safe.supplementRequest??''),reply:safe.reply?redact(safe.reply):null,files:safe.files?.map(f=>({...f,name:redact(f.name)}))};
}

type CitizenAuthRequest=AuthenticatedRequest & {citizenReviewers?:string[]};
function assertVisible(request:StoredRequest|undefined, req:CitizenAuthRequest):asserts request is StoredRequest {
 if(!canReadCitizen(request,req.user!,req.citizenReviewers??[]))throw new RequestError(404,'الطلب غير موجود.');
}

export function citizenRouter(registry: readonly Office[]): Router {
  const availableOffices = () => registry.filter(o => o.isActive !== false && o.id !== 'sensitive_complaints');
  const router = Router();
  const parseJson = json({ limit: '64kb' });
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.post('/submit', rateLimit(8), parseJson, endpoint(async (req, res) => {
    const { kind, subject, details, phone, districtId, suggestedOfficeId, category, complainedOfficeId } = req.body ?? {};
    if (typeof kind !== 'string' || !Object.hasOwn(citizenKinds, kind)) {
      throw new RequestError(400, 'اختر شكوى أو بلاغاً أو مقترحاً.');
    }
    if(districtId && !availableOffices().some(o=>o.id===districtId&&o.category==='directorate'))throw new RequestError(400,'اختر مديرية صحيحة.');
    if(suggestedOfficeId && !availableOffices().some(o=>o.id===suggestedOfficeId))throw new RequestError(400,'الجهة المقترحة غير صحيحة.');
    const sensitive=req.body.sensitive===true||req.body.sensitive==='true';
    if(sensitive&&(kind!=='complaint'||!availableOffices().some(o=>o.id===complainedOfficeId)))throw new RequestError(400,'حدد الجهة المشكو منها للشكوى الحساسة.');
    if(category&&!Object.hasOwn(citizenCategories,category))throw new RequestError(400,'الفئة غير صحيحة.');
    let terms:string[];try{terms=privacyTerms(req.body.redactionTerms);}catch(error){throw new RequestError(400,(error as Error).message);}
    const smsConsent=req.body.smsConsent===true||req.body.smsConsent==='true';if(smsConsent&&!citizenSimulationEnabled())throw new RequestError(409,'الإرسال الخارجي لم يُفعّل بعد.');
    const policy=await citizenPolicy();
    const location = parseCitizenLocation(req.body?.location);
    const normalizedPhone = normalizePhone(phone);
    if (!normalizedPhone) throw new RequestError(400, 'أدخل رقم جوال صالحًا.');
    const request: Omit<StoredRequest, 'reference' | 'trackingHash'> = {
      smsConsent,policyBasis:policy.basis??'trial',...(sensitive?{redactionTerms:terms}:{}),sensitive, category:category||'general', ...(sensitive?{complainedOfficeId}:{}), ...(kind==='suggestion'?{proposalState:'evaluation' as const}:{}),
      kind: kind as CitizenKind, subject: requiredText(subject, 150, 'الموضوع'),
      details: requiredText(details, 5000, 'التفاصيل'),
      createdAt: new Date().toISOString(), status: 'received', stage: 'received',
      assignedOfficeId: null, reply: null, revision: 0,
      workflowVersion:2, deadline:deadline(processingDaysFor(policy,kind as CitizenKind,category)), officeName:'مكتب المحافظ',
      timeline:[{at:new Date().toISOString(),label:'تم استلام الطلب لدى الاستقبال المركزي'}],
      ...(districtId?{districtId}:{}),...(suggestedOfficeId?{suggestedOfficeId}:{}),
      ...(location ? { location } : {}),
    };
    const db=citizenDatabase(),collection=requests(db),submissionKey=req.body.submissionKey??randomUUID();
    if(typeof submissionKey!=='string'||!/^[A-Za-z0-9_-]{20,100}$/.test(submissionKey))throw new RequestError(400,'معرف محاولة الإرسال غير صالح.');
    const keyRef=db.collection('citizenSubmissionKeys').doc(hash(submissionKey).toString('hex'));
    const digest=hash(JSON.stringify({kind,subject:request.subject,details:request.details,phone:normalizedPhone,districtId:districtId||'',suggestedOfficeId:suggestedOfficeId||'',category:category||'general',sensitive,complainedOfficeId:complainedOfficeId||'',terms,smsConsent,location:location??null})).toString('hex');
    for(let attempt=0;attempt<5;attempt++){
     const reference=String(randomInt(100000,1000000)),ref=collection.doc(reference);
     try{const result=await db.runTransaction(async tx=>{const previous=(await tx.get(keyRef)).data();if(previous){if(previous.digest!==digest)throw new RequestError(409,'تغير محتوى محاولة الإرسال. حدّث النموذج ثم حاول مجدداً.');return previous.reference as string;}
      if((await tx.get(ref)).exists)throw Object.assign(Error('collision'),{code:6});
      tx.create(ref,{...request,reference,trackingHash:phoneHash(reference,normalizedPhone).toString('hex')});tx.create(keyRef,{reference,digest,createdAt:request.createdAt});
      if(smsConsent||sensitive)tx.create(db.doc('citizenContacts/'+reference),encryptContact(normalizedPhone));return reference;
     });res.status(201).json({reference:result});return;}catch(error){if((error as {code?:number}).code!==6)throw error;}
    }
    throw new RequestError(503, 'تعذر إصدار رقم الطلب الآن. حاول مرة أخرى.');
  }));

  async function verifyTracking(req: AuthenticatedRequest, request?: StoredRequest) {
    const { reference, phone, code } = req.body ?? {};
    if (typeof reference !== 'string' || !referencePattern.test(reference)) {
      throw new RequestError(404, 'بيانات متابعة الطلب غير صحيحة.');
    }
    const legacy = reference.startsWith('CIT-');
    const mismatch = () => new RequestError(404, legacy
      ? 'رقم الطلب أو رمز المتابعة غير صحيح.' : 'رقم الطلب أو رقم الجوال غير صحيح.');
    const credential = legacy ? code ?? phone : normalizePhone(phone);
    if (typeof credential !== 'string' || !credential || (legacy && !codePattern.test(credential))) throw mismatch();
    request ??= (await requests().doc(reference).get()).data() as StoredRequest | undefined;
    const expected = request ? Buffer.from(request.trackingHash, 'hex') : Buffer.alloc(32);
    const supplied = legacy ? hash(credential) : phoneHash(reference, credential);
    if (!timingSafeEqual(expected, supplied) || !request) throw mismatch();
    return request;
  }

  router.post('/track', rateLimit(40), parseJson, endpoint(async (req, res) => {
    res.json(tracking(await verifyTracking(req)));
  }));

  router.post('/supplement', rateLimit(15), parseJson, endpoint(async (req, res) => {
    const verified = await verifyTracking(req);
    const text = requiredText(req.body?.text, 5000, 'بيانات الاستكمال');
    const db = citizenDatabase();
    const ref = requests(db).doc(verified.reference);
    const result = await db.runTransaction(async tx => {
      const current = (await tx.get(ref)).data() as StoredRequest | undefined;
      if (!current) throw new RequestError(404, 'الطلب غير موجود.');
      await verifyTracking(req, current);
      if (current.status !== 'awaiting_citizen') throw new RequestError(409, 'الطلب لا ينتظر استكمالًا.');
      const updatedAt = new Date().toISOString();
      const revision = current.revision + 1;
      const update = { status: 'processing' as const, updatedAt, revision, supplementResponse: text, timeline:[...(current.timeline??[]),{at:updatedAt,label:'وصل استكمال البيانات؛ استؤنفت المعالجة'}] };
      tx.update(ref, update);
      tx.create(ref.collection('events').doc(String(revision)), {
        action: 'citizen_supplement', at: updatedAt, actorId: 'citizen', actorName: 'مقدم الطلب', officeId: GOVERNOR, text, revision,
      });
      return tracking({ ...current, ...update });
    });
    res.json(result);
  }));


  router.get('/options', endpoint(async (_req,res)=>{res.json({smsMode:citizenSimulationEnabled()?'simulation':'disabled',offices:availableOffices().map(({id,nameAr,category})=>({id,nameAr,category}))});}));
  router.post('/feedback',rateLimit(20),parseJson,endpoint(async(req,res)=>{
    const verified=await verifyTracking(req),policy=await citizenPolicy(), db=citizenDatabase(),ref=requests(db).doc(verified.reference);
    const result=await db.runTransaction(async tx=>{
      const r=(await tx.get(ref)).data() as StoredRequest;await verifyTracking(req,r);
      if(r.kind==='suggestion')throw new RequestError(409,'تخضع المقترحات لدورة التقييم والتنفيذ.');
      if(req.body.rating!==undefined&&(!Number.isInteger(req.body.rating)||req.body.rating<1||req.body.rating>5))throw new RequestError(400,'التقييم من 1 إلى 5.');
      const action=req.body.action;if(!['confirm','reopen'].includes(action))throw new RequestError(400,'اختر نتيجة المعالجة.');
      if(action==='confirm'&&r.status!=='answered'||action==='reopen'&&!['answered','closed'].includes(r.status))throw new RequestError(409,'تغيرت حالة الطلب. حدّث المتابعة.');
      const at=new Date().toISOString(),revision=r.revision+1,text=action==='reopen'?requiredText(req.body.text,2000,'سبب استمرار المشكلة'):'أكد المواطن حل المشكلة';
      const update:Partial<CitizenRequest>={revision,updatedAt:at,workflowVersion:2,timeline:[...(r.timeline??[]),{at,label:action==='confirm'?'أكد المواطن حل المشكلة وأُغلق الطلب':'أُعيد فتح الطلب بناء على اعتراض المواطن'}]};
      if(action==='confirm')Object.assign(update,{status:'closed',stage:'closed',closureReason:'confirmed',closedAt:at,...(req.body.rating?{citizenRating:req.body.rating}:{})});
      else Object.assign(update,{status:'processing',stage:'direct',assignedOfficeId:null,officeName:'مكتب المحافظ',assigneeUid:'',backupUid:'',assigneeName:'',backupName:'',policyBasis:policy.basis??'trial',deadline:deadline(processingDaysFor(policy,r.kind,r.category)),confirmationDeadline:'',closedAt:'',closureReason:null,warningAt:'',escalatedAt:'',reopenCount:(r.reopenCount??0)+1});
      tx.update(ref,update);tx.create(ref.collection('events').doc(String(revision)),{action,at,revision,actorId:'citizen',actorName:'مقدم الطلب',officeId:GOVERNOR,text});citizenNotification(tx,db,r,action+'-'+revision,GOVERNOR,action==='reopen'?'إعادة فتح طلب مواطن':'تأكيد حل طلب مواطن');return tracking({...r,...update});
    });res.json(result);
  }));
  const multipart=multer({storage:multer.memoryStorage(),limits:{fileSize:5*1024*1024,files:1,fields:6,fieldSize:2000}}).single('file');
  async function attach(req:AuthenticatedRequest,res:Response,staff:boolean){
    const r=staff?(await requests().doc(req.params.reference).get()).data() as StoredRequest:await verifyTracking(req);
    if(staff){assertVisible(r,req);if(req.user!.role!=='manager'&&![r.assigneeUid,r.backupUid,r.proposalTask?.ownerUid].includes(req.user!.uid))throw new RequestError(403,'رفع الأدلة من اختصاص المدير أو المسؤول المعين.');}if(!r)throw new RequestError(404,'الطلب غير موجود.');
    if(!req.file)throw new RequestError(400,'اختر ملفاً.');
    let buffer=req.file.buffer,mime=req.file.mimetype,name=req.file.originalname.replace(/[\/\r\n]/g,'_').slice(0,160);
    const checked=validateMagicBytes(buffer,mime,name);if(!checked.valid)throw new RequestError(400,checked.error!);
    if(mime.startsWith('image/')){try{const image=await loadImage(buffer);if(image.width*image.height>20000000)throw Error();const scale=Math.min(1,1600/Math.max(image.width,image.height));const canvas=createCanvas(Math.round(image.width*scale),Math.round(image.height*scale));canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);buffer=canvas.toBuffer('image/jpeg');mime='image/jpeg';name=name.replace(/\.[^.]+$/,'')+'.jpg';}catch{throw new RequestError(400,'الصورة تالفة أو أبعادها كبيرة.');}}
    const stored=await uploadPrivateAttachment('citizen-'+r.reference,buffer,name,mime,true);
    let resultFile:CitizenFile;
    const file:CitizenFile={id:stored.id,name,mimeType:mime,size:buffer.length,source:staff?'staff':'citizen',public:!staff||((r.sensitive||req.user!.officeId===GOVERNOR)&&req.body.public==='true')};
    const uploadKey=hash(Buffer.concat([buffer,Buffer.from('|'+file.source+'|'+file.public)]) .toString('base64')).toString('hex');
    try{const db=citizenDatabase(),ref=requests(db).doc(r.reference);resultFile=await db.runTransaction(async tx=>{
      const current=(await tx.get(ref)).data() as StoredRequest;if(staff){assertVisible(current,req);if(req.user!.role!=='manager'&&![current.assigneeUid,current.backupUid,current.proposalTask?.ownerUid].includes(req.user!.uid))throw new RequestError(403,'تغير المسؤول المعين؛ حدّث الطلب.');}else await verifyTracking(req,current);
      const previous=(await tx.get(ref.collection('uploadKeys').doc(uploadKey))).data();if(previous)return previous.file as CitizenFile;
      if(['closed','answered'].includes(current.status))throw new RequestError(409,'تم الرد على الطلب؛ حدّث الصفحة.');
      if((current.files??[]).filter(f=>f.source===file.source).length>=3)throw new RequestError(400,'الحد الأقصى ثلاثة مرفقات لكل جهة.');
      const revision=current.revision+1,at=new Date().toISOString();tx.update(ref,{files:[...(current.files??[]),file],revision,updatedAt:at});tx.create(ref.collection('files').doc(file.id),{...file,storagePath:stored.storagePath});tx.create(ref.collection('events').doc(String(revision)),{action:'file_added',at,revision,actorId:staff?req.user!.uid:'citizen',actorName:staff?req.user!.displayName:'مقدم الطلب',officeId:staff?req.user!.officeId:GOVERNOR,text:name});tx.create(ref.collection('uploadKeys').doc(uploadKey),{file});return file;
    });if(resultFile.id!==file.id)await deletePrivateAttachment(stored.storagePath,stored.id).catch(()=>{});}catch(error){await deletePrivateAttachment(stored.storagePath,stored.id).catch(()=>{});throw error;}res.status(201).json({file:resultFile!});
  }
  async function download(req:AuthenticatedRequest,res:Response,staff:boolean){
    const r=staff?(await requests().doc(req.params.reference).get()).data() as StoredRequest:await verifyTracking(req);if(staff)assertVisible(r,req);
    if(staff&&r.sensitive){if(req.method!=='POST')throw new RequestError(403,'تنزيل الأصل يتطلب بيان سبب الاطلاع.');const reason=requiredText(req.body.reason,500,'سبب الاطلاع على الأصل');await auditSensitive(r,req.user!,'download',reason);}else if(staff)await auditSensitive(r,req.user!,'download');
    const file=(r.files??[]).find(f=>f.id===req.params.fileId&&(staff||f.public||f.source==='citizen'));if(!file)throw new RequestError(404,'المرفق غير متاح.');
    const saved=(await requests().doc(r.reference).collection('files').doc(file.id).get()).data();const source=saved&&await getPrivateAttachmentStream(saved.storagePath,file.id);if(!source)throw new RequestError(404,'المرفق غير متاح.');
    res.setHeader('Content-Type',file.mimeType);res.setHeader('Content-Disposition',"attachment; filename*=UTF-8''"+encodeURIComponent(file.name));source.stream.on('error',()=>res.destroy());source.stream.pipe(res);
  }
  router.post('/files',rateLimit(15),multipart,endpoint((req,res)=>attach(req,res,false)));
  router.post('/files/:fileId/download',rateLimit(30),parseJson,endpoint((req,res)=>download(req,res,false)));
  router.use('/requests', authenticateToken, requireRole(['manager', 'clerk']), (req:CitizenAuthRequest,res,next)=>{reviewerIds().then(ids=>{req.citizenReviewers=ids;next();}).catch(()=>res.status(503).json({error:'تعذر التحقق من صلاحيات المراجعة.'}));});
  router.get('/requests/task-owners',endpoint(async(req,res)=>{if(req.user!.officeId!==GOVERNOR||req.user!.role!=='manager')throw new RequestError(403,'غير مصرح');const officeId=req.query.officeId;if(typeof officeId!=='string'||!availableOffices().some(o=>o.id===officeId))throw new RequestError(400,'اختر مكتباً');const users=await citizenDatabase().collection('users').where('officeId','==',officeId).get();res.json({users:users.docs.map(d=>({uid:d.id,...d.data()})).filter((u:any)=>u.isActive&&['manager','clerk'].includes(u.role)).map((u:any)=>({uid:u.uid,displayName:u.displayName}))});}));
  router.get('/requests/oversight',endpoint(async(req:CitizenAuthRequest,res)=>{
   const {from,to,officeId,districtId}=req.query;
   if([from,to].some(v=>v!==undefined&&(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v)))))throw new RequestError(400,'تاريخ التصفية غير صالح.');
   if(from&&to&&from>to)throw new RequestError(400,'الفترة غير صحيحة.');
   const docs=await requests().get();const rows=docs.docs.map(d=>d.data() as StoredRequest).filter(r=>canReadCitizen(r,req.user!,req.citizenReviewers??[])&&(!from||r.createdAt>=from)&&(!to||r.createdAt<String(to)+'T23:59:59.999Z')&&(!officeId||(r.proposalTask?.officeId??r.assignedOfficeId??GOVERNOR)===officeId)&&(!districtId||r.districtId===districtId));
   res.json({...citizenMetrics(rows),scope:'الطلبات المصرح للحساب بالاطلاع عليها فقط',generatedAt:new Date().toISOString()});
  }));
  router.get('/requests/settings/policy',endpoint(async(_req,res)=>{res.json(await citizenPolicy());}));
  router.put('/requests/settings/policy',requireRole(['manager']),parseJson,endpoint(async(req,res)=>{
    if(req.user!.officeId!==GOVERNOR)throw new RequestError(403,'الإعداد من اختصاص مدير مكتب المحافظ.');
    const {processingDays,confirmationDays,warningHours,reason,processingByKind={},processingByCategory={},basis='trial',approvalReference=''}=req.body??{};
    if(!Number.isInteger(processingDays)||processingDays<1||processingDays>90||!Number.isInteger(confirmationDays)||confirmationDays<1||confirmationDays>30||!Number.isInteger(warningHours)||warningHours<1||warningHours>processingDays*24)throw new RequestError(400,'مدد السياسة غير صالحة.');
    if(!processingByKind||typeof processingByKind!=='object'||Array.isArray(processingByKind)||Object.entries(processingByKind).some(([key,value])=>!Object.hasOwn(citizenKinds,key)||!Number.isInteger(value)||Number(value)<1||Number(value)>90||Number(value)*24<warningHours))throw new RequestError(400,'مهل الأنواع غير صالحة أو أقل من فترة التنبيه.');
    if(!processingByCategory||typeof processingByCategory!=='object'||Array.isArray(processingByCategory)||Object.entries(processingByCategory).some(([key,value])=>!Object.hasOwn(citizenCategories,key)||!Number.isInteger(value)||Number(value)<1||Number(value)>90||Number(value)*24<warningHours))throw new RequestError(400,'مهل الفئات غير صالحة.');
    if(!['trial','approved'].includes(basis))throw new RequestError(400,'حالة الاعتماد غير صحيحة.');
    const approval=basis==='approved'?{basis,approvalReference:requiredText(approvalReference,200,'رقم أو مرجع قرار اعتماد المهل'),approvedBy:req.user!.uid,approvedAt:new Date().toISOString()}:{basis:'trial',approvalReference:'',approvedBy:'',approvedAt:''};
    const text=requiredText(reason,1000,'سبب التعديل'),db=citizenDatabase();await db.runTransaction(async tx=>{const ref=db.doc('platform/citizenPolicy'),before=(await tx.get(ref)).data()??null;tx.set(ref,{processingDays,confirmationDays,warningHours,processingByKind,processingByCategory,...approval});const id=randomUUID();tx.create(db.collection('auditEvents').doc(id),{id,action:'platform_settings_changed',officeId:GOVERNOR,userId:req.user!.uid,userName:req.user!.displayName,createdAt:new Date().toISOString(),details:text,before,after:{processingDays,confirmationDays,warningHours,processingByKind,processingByCategory,...approval}});});res.json({processingDays,confirmationDays,warningHours,processingByKind,processingByCategory,...approval});
  }));
  router.get('/requests/:reference/assignees',endpoint(async(req,res)=>{
    const r=(await requests().doc(req.params.reference).get()).data() as StoredRequest;assertVisible(r,req);
    const office=r.assignedOfficeId??GOVERNOR;
    const users=await citizenDatabase().collection('users').get();
    res.json({users:users.docs.map(d=>({uid:d.id,...d.data()})).filter((u:any)=>u.isActive===true&&['manager','clerk'].includes(u.role)&&(r.sensitive?canReadCitizen(r,u,(req as CitizenAuthRequest).citizenReviewers??[]):u.officeId===office)).map((u:any)=>({uid:u.uid,displayName:u.displayName}))});
  }));
  router.post('/requests/:reference/reveal',requireRole(['manager']),parseJson,endpoint(async(req,res)=>{
    const r=(await requests().doc(req.params.reference).get()).data() as StoredRequest;assertVisible(r,req);if(!r.sensitive)throw new RequestError(409,'ليس ملفاً حساساً.');const reason=requiredText(req.body.reason,500,'سبب الاطلاع');await auditSensitive(r,req.user!,'reveal',reason);const {trackingHash,...request}=r;const events=await requests().doc(r.reference).collection('events').orderBy('revision').get();const contact=(await citizenDatabase().doc('citizenContacts/'+r.reference).get()).data();
    const revealedPhone=contact?decryptContact(contact as {iv:string;data:string;tag:string}):undefined;
    res.json({request,events:events.docs.map(d=>d.data()),revealedPhone});
  }));
  router.post('/requests/:reference/files/:fileId/original',requireRole(['manager']),parseJson,endpoint((req,res)=>download(req,res,true)));
  // Only serve a verified derivative. Legacy records without provenance must be regenerated.
  const redactionLimit = 32 * 1024 * 1024;
  const digest = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
  const redactionKey = (reference: string, fileId: string) => 'citizen-redacted-' + reference + '-' + fileId;
  const redactionName = (mime: string) => mime === 'application/pdf' ? 'redacted.pdf' : 'redacted.jpg';
  function validCopy(record: FirebaseFirestore.DocumentData, reference: string, file: CitizenFile) {
    const mime = file.mimeType === 'application/pdf' ? 'application/pdf' : 'image/jpeg';
    return record.version === 2 && record.fileId === file.id && record.reference === reference &&
      record.mimeType === mime && typeof record.id === 'string' && /^[a-f0-9-]{36}$/.test(record.id) &&
      record.id !== file.id && Number.isSafeInteger(record.count) && record.count > 0 &&
      Number.isSafeInteger(record.size) && record.size > 0 && record.size <= redactionLimit &&
      /^[a-f0-9]{64}$/.test(record.sha256) && /^[a-f0-9]{64}$/.test(record.sourceSha256) &&
      record.sha256 !== record.sourceSha256 &&
      record.storagePath === 'letters/' + redactionKey(reference,file.id) + '/attachments/' + record.id +
        (mime === 'application/pdf' ? '.pdf' : '.jpg');
  }
  async function readPrivateBytes(storagePath: string, id: string, size: number) {
    if (!Number.isSafeInteger(size) || size <= 0 || size > redactionLimit) {
      throw new RequestError(422,'تعذّر التحقق من حجم المرفق.');
    }
    const source = await getPrivateAttachmentStream(storagePath,id);
    if (!source) throw new RequestError(404,'المرفق غير متاح.');
    const chunks: Buffer[] = [];
    let length = 0;
    for await (const chunk of source.stream) {
      const bytes = Buffer.from(chunk);
      length += bytes.length;
      if (length > size) throw new RequestError(422,'حجم المرفق غير مطابق للسجل.');
      chunks.push(bytes);
    }
    if (length !== size) throw new RequestError(422,'المرفق غير مكتمل.');
    return Buffer.concat(chunks,length);
  }
  router.post('/requests/:reference/files/:fileId/redacted',requireRole(['manager']),parseJson,endpoint(async(req,res)=>{
    const r=(await requests().doc(req.params.reference).get()).data() as StoredRequest;
    assertVisible(r,req);
    if(!r.sensitive)throw new RequestError(409,'الحجب للملفات الحساسة.');
    let masks;
    try{masks=validateMasks(req.body?.masks);}catch{throw new RequestError(400,'تحقق من عدد مناطق الحجب وإحداثياتها.');}
    const file=r.files?.find(f=>f.id===req.params.fileId);
    if(!file)throw new RequestError(404,'المرفق غير موجود.');
    const db=citizenDatabase(), ref=requests(db).doc(r.reference);
    const saved=(await ref.collection('files').doc(file.id).get()).data();
    if(!saved || saved.id !== file.id || saved.mimeType !== file.mimeType || saved.size !== file.size)
      throw new RequestError(404,'المرفق غير متاح.');
    const original=await readPrivateBytes(saved.storagePath,file.id,file.size);
    const redactError=()=>new RequestError(422,'تعذر تجهيز نسخة محجوبة آمنة. راجع المستند وحدد مناطق الحجب يدويًا ثم أعد المحاولة.');
    let result;
    try{result=await redactCitizenFile(original,file.mimeType,r.redactionTerms??[],masks);}
    catch{throw redactError();}
    if(!Number.isSafeInteger(result.count) || result.count < 1 || !Buffer.isBuffer(result.bytes) ||
       !result.bytes.length || result.bytes.length > redactionLimit || result.bytes.includes(original) ||
       result.mime !== (file.mimeType==='application/pdf'?'application/pdf':'image/jpeg')) throw redactError();
    const draft=db.doc('citizenRedactedFiles/'+r.reference+'-'+file.id);
    const stored=await uploadPrivateAttachment(redactionKey(r.reference,file.id),result.bytes,redactionName(result.mime),result.mime,true);
    const record={...stored,reference:r.reference,fileId:file.id,version:2,count:result.count,
      mimeType:result.mime,size:result.bytes.length,sha256:digest(result.bytes),sourceSha256:digest(original),
      createdAt:new Date().toISOString(),createdBy:req.user!.uid};
    if(!validCopy(record,r.reference,file) || stored.storagePath===saved.storagePath) throw redactError();
    let previous: FirebaseFirestore.DocumentData | undefined;
    try {
      previous=await db.runTransaction(async tx=>{
        const current=(await tx.get(ref)).data() as StoredRequest | undefined;
        const reviewers=(await tx.get(db.doc('platform/citizenReviewers'))).data()?.uids ?? [];
        if(!current?.sensitive || !canReadCitizen(current,req.user!,reviewers) ||
           !current.files?.some(f=>f.id===file.id) || current.revision!==r.revision)
          throw new RequestError(409,'تغيّر الطلب أو صلاحية المراجعة. أعد فتح الطلب.');
        const existing=(await tx.get(draft)).data();
        tx.set(draft,record);
        tx.create(db.collection('citizenAccessAudit').doc(randomUUID()),{reference:r.reference,actorUid:req.user!.uid,officeId:req.user!.officeId,action:'redacted_copy',reason:'نسخة محجوبة؛ مناطق الحجب: '+result.count,at:new Date().toISOString()});
        return existing;
      });
    } catch(error) { await deletePrivateAttachment(stored.storagePath,stored.id).catch(()=>{}); throw error; }
    if(previous && validCopy(previous,r.reference,file) && previous.storagePath!==stored.storagePath && previous.storagePath!==saved.storagePath)
      await deletePrivateAttachment(previous.storagePath,previous.id).catch(()=>{});
    res.type(result.mime).set('Content-Disposition','attachment; filename="'+redactionName(result.mime)+'"').send(result.bytes);
  }));
  router.get('/requests/:reference/files/:fileId/redacted', requireRole(['manager']), endpoint(async(req,res)=>{
    const r=(await requests().doc(req.params.reference).get()).data() as StoredRequest;
    assertVisible(r,req);
    const file=r.files?.find(f=>f.id===req.params.fileId);
    if(!r.sensitive || !file) throw new RequestError(404,'النسخة المنقحة غير موجودة.');
    const record=(await citizenDatabase().doc('citizenRedactedFiles/'+r.reference+'-'+file.id).get()).data();
    if(!record) throw new RequestError(404,'لم تُجهز نسخة منقحة لهذا المرفق.');
    const invalid=()=>new RequestError(409,'تعذّر التحقق من النسخة المحجوبة. أعد تجهيزها قبل التنزيل.');
    if(!validCopy(record,r.reference,file)) throw invalid();
    const bytes=await readPrivateBytes(record.storagePath,record.id,record.size);
    if(digest(bytes)!==record.sha256) throw invalid();
    await auditSensitive(r,req.user!,'redacted_download');
    res.type(record.mimeType).set('Content-Disposition','attachment; filename="'+redactionName(record.mimeType)+'"').send(bytes);
  }));
  router.post('/requests/:reference/files',requireRole(['manager','clerk']),multipart,endpoint((req,res)=>attach(req,res,true)));
  router.get('/requests/:reference/files/:fileId/download',endpoint((req,res)=>download(req,res,true)));

  router.get('/requests', endpoint(async (req, res) => {
    const { kind, status, after } = req.query;
    if ((kind !== undefined && (typeof kind !== 'string' || !Object.hasOwn(citizenKinds, kind)))
      || (status !== undefined && (typeof status !== 'string' || !Object.hasOwn(citizenStatuses, status)))
      || (after !== undefined && (typeof after !== 'string' || !referencePattern.test(after)))) {
      throw new RequestError(400, 'خيارات البحث غير صالحة.');
    }
    const collection=requests();let query=collection.orderBy('createdAt','desc').orderBy('__name__','desc');
    if(kind)query=query.where('kind','==',kind);if(status)query=query.where('status','==',status);
    if(typeof after==='string'){const cursor=await collection.doc(after).get();assertVisible(cursor.data() as StoredRequest|undefined,req);query=query.startAfter(cursor);}
    const docs=await query.get();const visible=docs.docs.map(d=>d.data() as StoredRequest).filter(r=>canReadCitizen(r,req.user!,(req as CitizenAuthRequest).citizenReviewers??[]));
    const items=visible.slice(0,PAGE_SIZE).map(staffView);await Promise.all(items.map(r=>auditSensitive(r,req.user!,'list')));
    res.json({items,next:visible.length>PAGE_SIZE?items.at(-1)?.reference:null});
  }));

  router.get('/requests/:reference', endpoint(async (req, res) => {
    if (!referencePattern.test(req.params.reference)) throw new RequestError(404, 'الطلب غير موجود.');
    const ref = requests().doc(req.params.reference);
    const request = (await ref.get()).data() as StoredRequest | undefined;
    assertVisible(request,req);
    await auditSensitive(request,req.user!,'open');
    const events = await ref.collection('events').where('revision', '<=', request.revision).orderBy('revision').get();
    const accessLog=request.sensitive?(await citizenDatabase().collection('citizenAccessAudit').where('reference','==',request.reference).get()).docs.map(d=>d.data()).sort((a,b)=>String(b.at).localeCompare(String(a.at))).slice(0,100):[];
    res.json({ request: staffView(request), events: events.docs.map(doc => {const event=doc.data();return request.sensitive?{...event,text:redactCitizenText(event.text??'',request.redactionTerms??[])}:event;}), accessLog });
  }));

  router.post('/requests/:reference/actions', requireRole(['manager','clerk']), parseJson, endpoint(async (req, res) => {
    if (!referencePattern.test(req.params.reference)) throw new RequestError(404, 'الطلب غير موجود.');
    const { action, officeId, text, revision } = req.body ?? {};
    if (typeof action !== 'string' || !Object.hasOwn(citizenActions, action) || !Number.isSafeInteger(revision)) {
      throw new RequestError(400, 'بيانات الإجراء غير صالحة.');
    }
    const user = req.user!;
    let governor = user.officeId === GOVERNOR;
    const db = citizenDatabase();
    const policy=await citizenPolicy(db);
    const ref = requests(db).doc(req.params.reference);
    await db.runTransaction(async tx => {
      const request = (await tx.get(ref)).data() as StoredRequest | undefined;
      assertVisible(request,req);
      if(request.sensitive){governor=true;if(['refer','advise','return'].includes(action))throw new RequestError(403,'الشكاوى الحساسة تبقى ضمن مسار المراجعين المعينين بالاسم.');}
      if(user.role!=='manager'&&!((action==='task_update'&&request.proposalTask?.ownerUid===user.uid)||(action==='note'&&[request.assigneeUid,request.backupUid].includes(user.uid))))throw new RequestError(403,'الإجراء من اختصاص المدير أو مسؤول مهمة التنفيذ.');
      const allowedOffice = request.sensitive ? true : action==='task_update' ? request.proposalTask?.officeId===user.officeId : ['assign','note'].includes(action) ? (request.assignedOfficeId??GOVERNOR)===user.officeId : action === 'advise' ? !governor : governor;
      if (!allowedOffice) throw new RequestError(403, 'لا تملك صلاحية تنفيذ هذا الإجراء.');
      if (request.revision !== revision) throw new RequestError(409, 'تغيّر الطلب. حدّث بياناته ثم حاول مرة أخرى.');
      if (['closed','answered'].includes(request.status)) throw new RequestError(409,'الطلب مغلق أو ينتظر تأكيد المواطن.');
      if (request.status === 'awaiting_citizen' && !['assign','note'].includes(action)) throw new RequestError(409, 'بانتظار استكمال المواطن.');
      const update: Partial<CitizenRequest> = { revision: revision + 1, status: 'processing', updatedAt: new Date().toISOString() };
      const event: CitizenEvent = {
        action: action as CitizenAction, at: new Date().toISOString(),
        actorId: user.uid, actorName: user.displayName, officeId: user.officeId, text: '',
      };
      if(request.kind==='suggestion'&&action==='close')throw new RequestError(409,'أصدر قرار المقترح من دورة التقييم والتنفيذ.');
      switch (action) {
        case 'proposal': {
          if(request.kind!=='suggestion')throw new RequestError(409,'هذا الإجراء للمقترحات فقط.');
          const state=req.body.proposalState as ProposalState,previous=request.proposalState??'evaluation';
          const allowed:Record<string,string[]>={evaluation:['study','pilot','rejected'],study:['pilot','rejected'],pilot:['implementing','rejected'],implementing:['implemented','rejected']};
          if(!Object.hasOwn(proposalStates,state)||!allowed[previous]?.includes(state))throw new RequestError(409,'انتقال غير صالح في دورة المقترح.');
          event.text=requiredText(text,5000,'القرار وأسبابه والنتيجة المعلنة للمواطن');
          Object.assign(update,{stage:request.stage,proposalState:state,proposalUpdate:event.text});
          if(state==='pilot'){
            const ownerUid=req.body.ownerUid,dueAt=req.body.dueAt,office=availableOffices().find(o=>o.id===officeId);
            if(!office||typeof ownerUid!=='string'||!ownerUid||ownerUid.includes('/')||typeof dueAt!=='string'||!Number.isFinite(Date.parse(dueAt))||Date.parse(dueAt)<=Date.now())throw new RequestError(400,'حدد جهة التنفيذ وحساب المسؤول وموعداً مستقبلياً للمهمة.');
            const owner=(await tx.get(db.collection('users').doc(ownerUid))).data();if(!owner?.isActive||owner.officeId!==officeId||!['manager','clerk'].includes(owner.role))throw new RequestError(400,'مسؤول المهمة غير فعال أو لا يتبع الجهة.');
            update.proposalTask={id:'TASK-'+request.reference,officeId,officeName:office.nameAr,ownerUid,ownerName:owner.displayName,dueAt:new Date(dueAt).toISOString(),status:'open',note:'',updatedAt:update.updatedAt!};
            update.deadline=update.proposalTask.dueAt;update.warningAt='';update.escalatedAt='';
          }
          if(state==='implemented'&&request.proposalTask?.status!=='done')throw new RequestError(409,'يجب أن توثق الجهة إنجاز مهمة التنفيذ أولاً.');
          if(['implemented','rejected'].includes(state))Object.assign(update,{status:'closed',stage:'closed',closedAt:update.updatedAt,closureReason:'decision',reply:event.text});
          if(state==='pilot')citizenNotification(tx,db,request,'proposal-'+update.revision,officeId,'مهمة تنفيذ مقترح');
          break;
        }
        case 'task_update': {
          if(request.kind!=='suggestion'||!request.proposalTask||!['pilot','implementing'].includes(request.proposalState??''))throw new RequestError(409,'لا توجد مهمة مفتوحة.');
          if(!['working','done'].includes(req.body.taskStatus))throw new RequestError(400,'اختر حالة المهمة.');
          event.text=requiredText(text,5000,'الإجراء المنفذ ودليل النتيجة');
          update.stage=request.stage;update.proposalTask={...request.proposalTask,status:req.body.taskStatus,note:event.text,updatedAt:update.updatedAt!};
          citizenNotification(tx,db,request,'task-'+update.revision,GOVERNOR,'تحديث مهمة مقترح');break;
        }
        case 'assign': {
          const {assigneeUid,backupUid}=req.body;
          if(typeof assigneeUid!=='string'||!assigneeUid||typeof backupUid!=='string'||assigneeUid===backupUid)throw new RequestError(400,'اختر مسؤولاً وبديلًا مختلفاً عند الحاجة.');
          const primary=await tx.get(db.collection('users').doc(assigneeUid)),backup=backupUid?await tx.get(db.collection('users').doc(backupUid)):undefined;
          for(const doc of [primary,...(backup?[backup]:[])]){const u=doc.data();if(!u||(request.sensitive?!canReadCitizen(request,{...u,uid:doc.id} as any,(req as CitizenAuthRequest).citizenReviewers??[]):u.officeId!==(request.assignedOfficeId??GOVERNOR))||u.isActive!==true||u.active===false||!['manager','clerk'].includes(u.role))throw new RequestError(400,'المسؤول أو البديل غير فعال أو لا يتبع المكتب المسؤول.');}
          Object.assign(update,{stage:request.stage,status:request.status,assigneeUid,assigneeName:primary.data()!.displayName,backupUid,backupName:backup?.data()?.displayName??''});event.text=requiredText(text,1000,'سبب التعيين');break;
        }
        case 'note':update.stage=request.stage;update.status=request.status;event.text=requiredText(text,2000,'الملاحظة أو سبب التأخير');break;
        case 'start':
          if (request.stage === 'received') update.stage = 'direct';
          break;
        case 'refer':
          if (request.stage !== 'received' && request.stage !== 'direct') break;
          if (officeId === GOVERNOR || !availableOffices().some(office => office.id === officeId)) {
            throw new RequestError(400, 'اختر مكتبًا مختصًا من القائمة.');
          }
          event.text=requiredText(text,1000,'سبب الإحالة');
          update.assignedOfficeId = officeId;
          update.officeName=availableOffices().find(o=>o.id===officeId)!.nameAr;
          Object.assign(update,{assigneeUid:'',backupUid:'',assigneeName:'',backupName:''});
          update.stage = 'referred';
          event.targetOfficeId = officeId;
          break;
        case 'advise':
          if (request.stage !== 'referred' && request.stage !== 'returned') break;
          event.text = requiredText(text, 5000, 'الإفادة');
          update.stage = 'advised';
          break;
        case 'return':
          if (request.stage !== 'advised') break;
          event.text = requiredText(text, 5000, 'ملاحظة الاستكمال');
          update.stage = 'returned';
          break;
        case 'request_citizen':
          if (!['received', 'direct', 'advised'].includes(request.stage)) break;
          event.text = requiredText(text, 5000, 'البيانات المطلوبة من المواطن');
          update.stage = request.stage;
          update.status = 'awaiting_citizen';
          update.supplementRequest = event.text;
          break;
        case 'close':
          if (!['received', 'direct', 'advised'].includes(request.stage)) break;
          update.reply = requiredText(text, 5000, 'الرد النهائي');
          update.stage = 'answered';update.status = 'answered';
          update.answeredAt=update.updatedAt;update.confirmationDeadline=deadline(policy.confirmationDays);update.workflowVersion=2;
          break;
      }
      if (!update.stage) throw new RequestError(409, 'الإجراء غير متاح في الحالة الحالية.');
      if(!['assign','note'].includes(action)){
        const label=action==='proposal'?'المقترح: '+proposalStates[update.proposalState!]:action==='task_update'?'ورد تحديث من جهة تنفيذ المقترح':action==='start'?'بدأت مراجعة الطلب':action==='refer'?'أُحيل الطلب إلى '+update.officeName:action==='request_citizen'?'مطلوب استكمال بيانات منك':action==='close'?'نُشر الرد؛ بانتظار تأكيد الحل':'تجري معالجة الطلب لدى الجهة المختصة';
        update.timeline=[...(request.timeline??[{at:request.createdAt,label:'تم استلام الطلب'}]),{at:update.updatedAt!,label}];
        if(!request.firstResponseAt)update.firstResponseAt=update.updatedAt;
        if(!request.firstPublicResponseAt&&['close','request_citizen','proposal'].includes(action))update.firstPublicResponseAt=update.updatedAt;
      }
      if(action==='refer')citizenNotification(tx,db,request,'refer-'+update.revision,officeId,'إحالة طلب مواطن');
      if(action==='advise')citizenNotification(tx,db,request,'advise-'+update.revision,GOVERNOR,'وصلت إفادة طلب مواطن');
      if(['close','request_citizen','proposal'].includes(action))queueCitizenMessage(tx,db,request,action,update.revision!);
      tx.update(ref, update);
      tx.create(ref.collection('events').doc(String(update.revision)), { ...event, revision: update.revision });
    });
    res.status(204).end();
  }));
  const handleInvalidBody: ErrorRequestHandler = (error, _req, res, next) => {
    if(error instanceof multer.MulterError){res.status(400).json({error:'اختر ملفاً واحداً بصيغة PDF أو JPEG أو PNG لا يتجاوز 5 ميغابايت.'});return;}
    if (error.status !== 400 && error.status !== 413 && error.status !== 415) return next(error);
    res.status(error.status).json({ error: 'بيانات الطلب غير صالحة أو تتجاوز الحجم المسموح.' });
  };
  router.use(handleInvalidBody);
  return router;
}
