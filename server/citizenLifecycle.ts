import {queueCitizenMessage} from './citizenMessages.js';
import type { Firestore, Transaction } from 'firebase-admin/firestore';
import type { CitizenRequest, CitizenPolicy, CitizenTracking } from '../shared/citizen.js';
import { getAdminFirestore, isCloudFirestoreAvailable } from './firebaseAdmin.js';
export const defaultCitizenPolicy:CitizenPolicy={basis:'trial',processingDays:3,confirmationDays:7,warningHours:24};
export const processingDaysFor=(policy:CitizenPolicy,kind:CitizenRequest['kind'],category?:CitizenRequest['category'])=>policy.processingByCategory?.[category??'general']??policy.processingByKind?.[kind]??policy.processingDays;
export const deadline=(days:number,now=Date.now())=>new Date(now+days*86400000).toISOString();
export async function citizenPolicy(db:Firestore=getAdminFirestore()):Promise<CitizenPolicy>{return {...defaultCitizenPolicy,...(await db.doc('platform/citizenPolicy').get()).data()};}
export function citizenNotification(tx:Transaction,db:Firestore,r:CitizenRequest,key:string,officeId:string,title:string){
 if(r.sensitive)return; // Sensitive notices stay in the restricted request history, never the office-wide feed.
 const id='citizen-'+r.reference+'-'+key;tx.set(db.collection('notifications').doc(id),{id,officeId,title,message:'يوجد تحديث على طلب مواطن رقم '+r.reference,letterId:'',citizenReference:r.reference,letterReference:r.reference,type:'status',isRead:false,createdAt:new Date().toISOString()});
}
export function publicCitizenTracking(r:CitizenRequest,officeName:string):CitizenTracking{
 const nextStep=r.status==='answered'?'راجع الرد وأكد الحل أو اذكر سبب استمرار المشكلة.':r.status==='awaiting_citizen'?'أكمل البيانات المطلوبة أدناه.':r.status==='closed'?(r.closureReason==='no_response'?'أُغلق لعدم ورود تأكيد منك؛ يمكنك إعادة فتحه مع السبب.':'يمكنك إعادة فتح الطلب إذا استمرت المشكلة.'):'تتولى الجهة المختصة معالجة الطلب. تابع هذه الصفحة للاطلاع على التحديثات.';
 return {policyBasis:r.policyBasis??'trial',smsConsent:!!r.smsConsent,...(r.kind==='suggestion'?{proposalState:r.proposalState??'evaluation',proposalUpdate:r.proposalUpdate??'',...(r.proposalTask?{taskSummary:{officeName:r.proposalTask.officeName,dueAt:r.proposalTask.dueAt,status:r.proposalTask.status}}:{}),nextStep:r.status==='closed'?'صدر قرار المقترح وأسبابه أدناه.':'يخضع المقترح للتقييم ثم التجربة والتنفيذ حسب القرار.'}:{}),reference:r.reference,status:r.status,createdAt:r.createdAt,reply:r.reply,updatedAt:r.updatedAt??r.createdAt,officeName,...(r.kind!=='suggestion'?{nextStep}:{}),timeline:r.timeline??[{at:r.createdAt,label:'تم استلام الطلب'}],...(r.deadline?{deadline:r.deadline}:{}),...(r.confirmationDeadline?{confirmationDeadline:r.confirmationDeadline}:{}),...(r.status==='closed'&&r.closureReason?{closureReason:r.closureReason}:{}),files:(r.files??[]).filter(f=>f.source==='citizen'||f.public),canConfirm:r.kind!=='suggestion'&&r.status==='answered',canReopen:r.kind!=='suggestion'&&(r.status==='answered'||r.status==='closed'),...(r.status==='awaiting_citizen'&&r.supplementRequest?{supplementRequest:r.supplementRequest}:{})};
}
let running=false;
export async function sweepCitizenDeadlines(now=Date.now()){
 if(running||!isCloudFirestoreAvailable())return;running=true;
 try{const db:Firestore=getAdminFirestore(),policy=await citizenPolicy(db);const docs=await db.collection('citizenRequests').where('workflowVersion','==',2).get();
 for(const doc of docs.docs)await db.runTransaction(async tx=>{
  const r=(await tx.get(doc.ref)).data() as CitizenRequest;if(!r||r.status==='closed')return;
  const at=new Date(now).toISOString(),revision=r.revision+1;
  if(r.status==='answered'&&r.confirmationDeadline&&Date.parse(r.confirmationDeadline)<=now){
   tx.update(doc.ref,{status:'closed',stage:'closed',closureReason:'no_response',closedAt:at,updatedAt:at,revision,timeline:[...(r.timeline??[]),{at,label:'أُغلق الطلب لعدم ورود تأكيد من المواطن خلال المهلة'}]});
   tx.set(doc.ref.collection('events').doc(String(revision)),{action:'auto_close',at,revision,actorId:'system',actorName:'النظام',officeId:'governor_office',text:'انتهت مهلة تأكيد الحل؛ الإغلاق لا يعني تأكيد المواطن للحل.'});
   queueCitizenMessage(tx,db,r,'closed',revision);
   citizenNotification(tx,db,r,'autoclose-'+revision,'governor_office','إغلاق طلب دون تأكيد المواطن');return;
  }
  if(r.status==='answered'||r.status==='awaiting_citizen'||!r.deadline)return;
  const due=Date.parse(r.deadline),escalate=due<=now&&!r.escalatedAt,warn=!escalate&&!r.warningAt&&due>now&&due-now<=policy.warningHours*3600000;if(!warn&&!escalate)return;
  const action=escalate?'escalate':'warning',office=r.proposalTask?.officeId??r.assignedOfficeId??'governor_office';
  tx.update(doc.ref,{[escalate?'escalatedAt':'warningAt']:at,revision,...(escalate?{escalationLevel:1}:{})});
  tx.set(doc.ref.collection('events').doc(String(revision)),{action,at,revision,actorId:'system',actorName:'النظام',officeId:office,text:escalate?'تأخر الطلب عن الموعد المحدد؛ أُبلغ مدير المكتب ومكتب المحافظ.':'اقترب الموعد المتوقع للرد.'});
  citizenNotification(tx,db,r,action+'-'+r.deadline,office,escalate?'طلب مواطن متأخر':'قرب انتهاء مهلة طلب مواطن');
  if(escalate&&office!=='governor_office')citizenNotification(tx,db,r,action+'-governor-'+r.deadline,'governor_office','تصعيد تأخر طلب مواطن');
 });}finally{running=false;}
}
export function startCitizenDeadlines(){const timer=setInterval(()=>void sweepCitizenDeadlines().catch(()=>console.warn('Citizen deadline sweep failed')),60000);timer.unref();void sweepCitizenDeadlines().catch(()=>{});}
