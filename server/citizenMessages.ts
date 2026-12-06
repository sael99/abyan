import {createCipheriv,createDecipheriv,createHash,randomBytes} from 'node:crypto';
import type {Firestore,Transaction} from 'firebase-admin/firestore';
import {getAdminFirestore,isCloudFirestoreAvailable} from './firebaseAdmin.js';
export const citizenSimulationEnabled = () => Boolean(process.env.FIRESTORE_EMULATOR_HOST || process.env.ABYAN_CITIZEN_MESSAGE_SIMULATION === 'true');
import type {CitizenRequest} from '../shared/citizen.js';

function key(){const secret=process.env.ABYAN_CITIZEN_CONTACT_KEY||(process.env.FIRESTORE_EMULATOR_HOST?'local-citizen-contact-only':'');if(!secret)throw Error('Contact encryption is not configured');return createHash('sha256').update(secret).digest();}
export function encryptContact(phone:string){const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key(),iv);const data=Buffer.concat([cipher.update(phone,'utf8'),cipher.final()]);return {iv:iv.toString('base64'),data:data.toString('base64'),tag:cipher.getAuthTag().toString('base64')};}
export function decryptContact(c:{iv:string;data:string;tag:string}){const cipher=createDecipheriv('aes-256-gcm',key(),Buffer.from(c.iv,'base64'));cipher.setAuthTag(Buffer.from(c.tag,'base64'));return Buffer.concat([cipher.update(Buffer.from(c.data,'base64')),cipher.final()]).toString('utf8');}
export function queueCitizenMessage(tx:Transaction,db:Firestore,r:CitizenRequest,event:string,revision:number){
 if(!r.smsConsent)return;
 const id=r.reference+'-'+revision+'-'+event;
 tx.set(db.collection('citizenMessageQueue').doc(id),{id,reference:r.reference,event,status:'pending',attempts:0,nextAt:new Date().toISOString(),createdAt:new Date().toISOString(),message:'يوجد تحديث على طلبك في بوابة أبين. افتح صفحة المتابعة للاطلاع عليه.'});
}
let running=false;
/** Local simulation only. No external provider or outbound messaging is enabled. */
export async function dispatchCitizenMessages(options:{now?:number;simulateFailure?:boolean}={}){
 if(running||!isCloudFirestoreAvailable()||!citizenSimulationEnabled())return;running=true;
 const now=options.now??Date.now();
 try{const db:Firestore=getAdminFirestore(),docs=await db.collection('citizenMessageQueue').get();
 for(const candidate of docs.docs){
  const job=await db.runTransaction(async tx=>{const r=(await tx.get(candidate.ref)).data();if(!r||!['pending','retry','processing'].includes(r.status)||Date.parse(r.nextAt)>now)return null;if(r.status==='processing'&&Date.parse(r.leaseUntil??'')>now)return null;const attempts=r.attempts+1;tx.update(candidate.ref,{status:'processing',attempts,leaseUntil:new Date(now+60000).toISOString()});return {reference:String(r.reference),message:String(r.message),attempts};});
  if(!job)continue;
  try{const contact=(await db.doc('citizenContacts/'+job.reference).get()).data();if(!contact)throw Error('missing contact');const phone=decryptContact(contact as any);if(options.simulateFailure)throw Error('simulated transient failure');
   await db.runTransaction(async tx=>{const delivery=db.doc('citizenMessageDeliveries/'+candidate.id),existing=await tx.get(delivery);if(!existing.exists)tx.create(delivery,{id:candidate.id,mode:'simulation',maskedRecipient:'***'+phone.slice(-3),message:job.message,at:new Date(now).toISOString()});tx.update(candidate.ref,{status:'simulated',completedAt:new Date(now).toISOString(),leaseUntil:'',lastError:''});});
  }catch{await candidate.ref.update({status:job.attempts>=3?'failed':'retry',nextAt:new Date(now+job.attempts*60000).toISOString(),lastError:'تعذر التسليم في المحاكاة؛ لا توجد رسالة خارجية مرسلة.',leaseUntil:''});}
 }
 }finally{running=false;}
}
export function startCitizenMessages(){if(process.env.FIRESTORE_EMULATOR_HOST&&process.env.ABYAN_CITIZEN_MESSAGE_MANUAL==='true')return;const timer=setInterval(()=>void dispatchCitizenMessages().catch(()=>{}),15000);timer.unref();void dispatchCitizenMessages().catch(()=>{});}
