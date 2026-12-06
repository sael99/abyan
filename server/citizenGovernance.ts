import type {Firestore} from 'firebase-admin/firestore';
import { Router, json } from 'express';
import { randomUUID } from 'node:crypto';
import { authenticateToken, type AuthenticatedRequest } from './middleware.js';
import { getAdminFirestore } from './firebaseAdmin.js';
import { canAdministerPlatform, isPlatformAdmin } from './platformAccess.js';
import { OFFICES } from './officeRegistry.js';
import type { CitizenRequest } from '../shared/citizen.js';
import type { AppUser } from './types.js';

export async function reviewerIds():Promise<string[]> {
  return (await getAdminFirestore().doc('platform/citizenReviewers').get()).data()?.uids ?? [];
}
function affiliation(officeId: string): string {
  const visited = new Set<string>();
  while (!visited.has(officeId)) {
    visited.add(officeId);
    const parent = OFFICES.find(office => office.id === officeId)?.parentOfficeId;
    if (!parent) return officeId;
    officeId = parent;
  }
  return [...visited].sort()[0];
}
export function canReadCitizen(r:CitizenRequest|undefined,user:AppUser,reviewers:string[]) {
  if (!r) return false;
  if (r.sensitive) return reviewers.includes(user.uid) && user.role==='manager'
    && Boolean(r.complainedOfficeId) && affiliation(user.officeId)!==affiliation(r.complainedOfficeId!) && !isPlatformAdmin(user);
  return isPlatformAdmin(user)||user.officeId==='governor_office'||user.officeId===r.assignedOfficeId||user.officeId===r.proposalTask?.officeId;
}
export async function auditSensitive(r:CitizenRequest,user:AppUser,action:string,reason='') {
  if(!r.sensitive)return;
  await getAdminFirestore().collection('citizenAccessAudit').doc(randomUUID()).create({reference:r.reference,actorUid:user.uid,officeId:user.officeId,action,reason,at:new Date().toISOString()});
}
export function citizenReviewersRouter(){
 const router=Router();router.use(authenticateToken,json({limit:'16kb'}));
 router.use((req:AuthenticatedRequest,res,next)=>{if(!canAdministerPlatform(req.user!)){res.status(403).json({error:'تعيين مراجعي الشكاوى الحساسة من اختصاص مسؤول البوابة فقط.'});return;}res.set('Cache-Control','no-store');next();});
 router.get('/messages',async(_req,res)=>{try{const db:Firestore=getAdminFirestore(),jobs=await db.collection('citizenMessageQueue').get(),deliveries=await db.collection('citizenMessageDeliveries').orderBy('at','desc').limit(30).get();const counts:Record<string,number>={};for(const doc of jobs.docs){const status=doc.data().status;counts[status]=(counts[status]??0)+1;}res.json({mode:'simulation',counts,deliveries:deliveries.docs.map(d=>({mode:d.data().mode,maskedRecipient:d.data().maskedRecipient,message:d.data().message,at:d.data().at}))});}catch{res.status(503).json({error:'تعذر تحميل سجل المحاكاة.'});}});
 router.get('/',async(_req,res)=>{try{const db:Firestore=getAdminFirestore(),users=await db.collection('users').get();res.json({uids:await reviewerIds(),users:users.docs.map(d=>({uid:d.id,...d.data()})).filter((u:any)=>u.isActive&&u.role==='manager').map((u:any)=>({uid:u.uid,displayName:u.displayName,officeId:u.officeId}))});}catch{res.status(503).json({error:'تعذر تحميل المراجعين.'});}});
 router.put('/',async(req:AuthenticatedRequest,res)=>{try{
  const {uids,reason}=req.body??{};if(!Array.isArray(uids)||uids.length>30||uids.some(u=>typeof u!=='string'||!u||u.includes('/'))||new Set(uids).size!==uids.length||typeof reason!=='string'||!reason.trim()||reason.length>1000){res.status(400).json({error:'اختر المراجعين وأدخل سبب التعديل.'});return;}
  const db:Firestore=getAdminFirestore();await db.runTransaction(async tx=>{const config=db.doc('platform/citizenReviewers'),before=(await tx.get(config)).data()??{uids:[]};
   for(const uid of uids){const u=(await tx.get(db.collection('users').doc(uid))).data();if(!u?.isActive||u.role!=='manager'||uid===req.user!.uid)throw Error('invalid reviewer');}
   tx.set(config,{uids,updatedAt:new Date().toISOString()});tx.create(db.collection('citizenGovernanceAudit').doc(randomUUID()),{action:'reviewers_changed',actorUid:req.user!.uid,at:new Date().toISOString(),reason:reason.trim(),before,after:{uids}});
  });res.json({uids});
 }catch{res.status(400).json({error:'تعذر الحفظ؛ يجب أن يكون المراجع مديراً فعالاً.'});}});return router;
}

export function citizenMetrics(rows:CitizenRequest[],now=Date.now()){
 const elapsed=(a?:string,b?:string)=>a&&b?Math.max(0,Date.parse(b)-Date.parse(a))/3600000:null;
 const mean=(v:(number|null)[])=>{const n=v.filter((x):x is number=>x!==null&&Number.isFinite(x));return {hours:n.length?n.reduce((a,b)=>a+b,0)/n.length:null,samples:n.length};};
 const complaints=rows.filter(r=>r.kind!=='suggestion'),answered=complaints.filter(r=>r.answeredAt),closed=complaints.filter(r=>r.status==='closed');
 const overdue=(r:CitizenRequest)=>!['answered','closed','awaiting_citizen'].includes(r.status)&&!!r.deadline&&Date.parse(r.deadline)<now;
 const groupBy=(list:CitizenRequest[],key:(r:CitizenRequest)=>string)=>list.reduce<Record<string,CitizenRequest[]>>((groups,r)=>{(groups[key(r)]??=[]).push(r);return groups;},{});
 const group=(key:(r:CitizenRequest)=>string)=>Object.entries(groupBy(rows,key)).map(([id,list])=>({id,total:list!.length,overdue:list!.filter(overdue).length,reopened:list!.filter(r=>r.reopenCount).length})).sort((a,b)=>b.overdue-a.overdue||b.total-a.total);
 return {total:rows.length,overdue:rows.filter(overdue).length,firstResponse:mean(rows.map(r=>elapsed(r.createdAt,r.firstPublicResponseAt))),resolution:mean(answered.map(r=>elapsed(r.createdAt,r.answeredAt))),
 confirmed:{count:closed.filter(r=>r.closureReason==='confirmed').length,total:closed.length},reopened:{count:complaints.filter(r=>(r.reopenCount??0)>0).length,total:complaints.length},
 onTime:{count:answered.filter(r=>r.deadline&&r.answeredAt!<=r.deadline).length,total:answered.filter(r=>r.deadline).length},
 ratings:{count:complaints.filter(r=>r.citizenRating).length,average:complaints.some(r=>r.citizenRating)?complaints.reduce((n,r)=>n+(r.citizenRating??0),0)/complaints.filter(r=>r.citizenRating).length:null},
 offices:group(r=>r.proposalTask?.officeId??r.assignedOfficeId??'governor_office'),districts:group(r=>r.districtId||'unknown'),categories:group(r=>r.category||'general'),
 proposals:Object.entries(groupBy(rows.filter(r=>r.kind==='suggestion'),r=>r.proposalState??'evaluation')).map(([state,list])=>({state,count:list!.length}))};
}
