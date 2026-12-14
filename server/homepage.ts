import { readFileSync } from 'node:fs';
import type {Homepage,HomeSection,HomeImage} from '../shared/homepage.js';
import {homeImageIds,upgradeHomepage} from '../shared/homepage.js';
import {getAdminFirestore} from './firebaseAdmin.js';
import {makeAuditEvent} from './audit.js';
import type {AuthenticatedRequest} from './middleware.js';
const fail=(status:number,message:string):never=>{throw{status,message};};
const defaults = JSON.parse(readFileSync(new URL('../shared/homepage.snapshot.json', import.meta.url), 'utf8')) as Homepage;
defaults.revision = 0;
for (const section of [defaults.header, ...defaults.sections, defaults.footer]) {
  for (const item of section.items) {
    if (item.href === '/staff') item.href = '/correspondence/';
  }
}
defaults.sections.find(section => section.id === 'quick')?.items.push(
  { id: 'correspondence', title: 'المراسلات الحكومية', description: 'دخول الموظفين', href: '/correspondence/', image: null },
);
// Previously saved layouts may still contain the retired staff shortcut.
function activeSection(section: HomeSection): HomeSection {
  return {...section, items: section.items.filter(item =>
    item.id !== 'operations' && !/^\/operations(?:[/?#]|$)/i.test(item.href)
  )};
}
export async function readHomepage(){
 const db:FirebaseFirestore.Firestore=getAdminFirestore(),saved=(await db.doc('platform/homepage').get()).data();
 if(saved){
  const home={revision:saved.revision,sections:saved.sections.map(activeSection),header:activeSection(saved.header),footer:activeSection(saved.footer)} as Homepage;
  if(home.sections.some(s=>s.id==='announcements'))return home;
  const ids=home.sections.find(s=>s.id==='news')?.sourceIds??[];
  const articles=ids.length?await db.getAll(...ids.map(id=>db.collection('portalArticles').doc(id))):[];
  return upgradeHomepage(home,Object.fromEntries(articles.map(doc=>[doc.id,doc.data()?.kind??''])));
 }
 return structuredClone(defaults);
}
export function publicHomepage(home:Homepage):Homepage{const redact=(s:HomeSection)=>s.visible?s:{...s,text:{},image:null,items:[],sourceIds:[]};return {...home,sections:home.sections.filter(s=>s.visible),header:redact(home.header),footer:redact(home.footer)};}
function keys(v:any,allowed:string[]){if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).some(k=>!allowed.includes(k)))fail(400,'حقول إعدادات الصفحة غير صالحة');}
function str(v:any,max:number,required=false){if(typeof v!=='string'||v.length>max||(required&&!v.trim()))fail(400,'تحقق من النصوص المطلوبة وأطوالها');return v.trim();}
function href(v:any){const s=str(v,300);if(/^\/operations(?:[/?#]|$)/i.test(s))fail(400,'هذا الرابط لم يعد متاحًا.');if(s&&(!s.startsWith('/')||s.startsWith('//')||/[\\\s<>]/.test(s)))fail(400,'استخدم رابطاً داخلياً يبدأ بشرطة مائلة واحدة /');return s;}
function image(v:any):HomeImage|null{if(v===null)return null;keys(v,['id','alt','position']);if(typeof v.id!=='string'||!/^[a-f0-9-]{36}$/.test(v.id)||!['center','left','right'].includes(v.position))fail(400,'الصورة أو موضعها غير صالح');return{id:v.id,alt:str(v.alt,300,true),position:v.position};}
function section(v:any,base:HomeSection):HomeSection{keys(v,['id','visible','text','image','items','sourceIds']);if(v.id!==base.id||typeof v.visible!=='boolean')fail(400,'معرف القسم أو حالة ظهوره غير صالح');keys(v.text,Object.keys(base.text));if(Object.keys(v.text).length!==Object.keys(base.text).length)fail(400,'بيانات نصوص القسم غير مكتملة');const text=Object.fromEntries(Object.keys(base.text).map(k=>[k,k==='linkHref'?href(v.text[k]):str(v.text[k],k==='description'?3000:600,['title','brand'].includes(k))]));
 if(!Array.isArray(v.items)||v.items.length>16||!Array.isArray(v.sourceIds)||v.sourceIds.length>12)fail(400,'عدد عناصر القسم أكبر من الحد المسموح');
 if(['services','news','announcements'].includes(v.id)&&v.items.length)fail(400,'تدار بطاقات الأخبار والإعلانات والخدمات من شاشة المحتوى');if(!['services','news','announcements'].includes(v.id)&&v.sourceIds.length)fail(400,'مصادر القسم غير صالحة');
 const items=v.items.map((i:any)=>{keys(i,['id','title','description','href','image']);if(typeof i.id!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(i.id))fail(400,'معرف العنصر غير صالح');return{id:i.id,title:str(i.title,300,true),description:str(i.description,2000),href:href(i.href),image:image(i.image)};});
 if(new Set(items.map((i:any)=>i.id)).size!==items.length||v.sourceIds.some((id:any)=>typeof id!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(id))||new Set(v.sourceIds).size!==v.sourceIds.length)fail(400,'معرفات العناصر مكررة أو غير صالحة');return{id:v.id,visible:v.visible,text,image:image(v.image),items,sourceIds:v.sourceIds};}
export async function saveHomepage(req:AuthenticatedRequest){const input=req.body;keys(input,['revision','sections','header','footer','reason']);if(JSON.stringify(input).length>180000)fail(400,'حجم الصفحة أكبر من الحد المسموح');const reason=str(input.reason,1000,true);if(!Number.isSafeInteger(input.revision)||input.revision<0||!Array.isArray(input.sections)||input.sections.length!==defaults.sections.length)fail(400,'الإصدار أو قائمة الأقسام غير صالح');if(new Set(input.sections.map((s:any)=>s?.id)).size!==defaults.sections.length)fail(400,'لا تكرر الأقسام أو تحذفها؛ استخدم خيار الإخفاء');const sections=input.sections.map((s:any)=>{const base=defaults.sections.find(b=>b.id===s?.id);if(!base)fail(400,'قسم غير معروف');return section(s,base!);});const after:Homepage={revision:input.revision+1,sections,header:section(input.header,defaults.header),footer:section(input.footer,defaults.footer)};
 const db:FirebaseFirestore.Firestore=getAdminFirestore();await db.runTransaction(async(tx:FirebaseFirestore.Transaction)=>{const ref=db.doc('platform/homepage'),snapshot=await tx.get(ref);const previous=snapshot.data();const before=previous??defaults;if(before.revision!==input.revision)fail(409,'عُدلت الصفحة في جلسة أخرى. أعد تحميل النسخة المحفوظة قبل النشر');for(const id of homeImageIds(after))if(!(await tx.get(db.collection('portalImages').doc(id))).exists)fail(400,'إحدى الصور غير موجودة؛ أعد رفعها');
 for(const s of sections.filter((s:HomeSection)=>s.sourceIds.length))for(const id of s.sourceIds){
  const source=await tx.get(db.collection(s.id==='services'?'portalServices':'portalArticles').doc(id));
  const bulletin=s.id==='services'?undefined:(await tx.get(db.collection('portalBulletins').doc(id))).data()?.published;
  if(!source.exists&&!bulletin)fail(400,'أحد عناصر المحتوى المختارة غير موجود');
  if(s.id==='announcements'&&(bulletin??source.data())?.kind!=='announcement')fail(400,'اختر إعلانات فقط لقسم الإعلانات');
  if(s.id==='news'&&(bulletin??source.data())?.kind==='announcement')fail(400,'أضف الإعلان إلى قسم الإعلانات المستقل');
 }
 tx.set(ref,{...after,updatedAt:new Date().toISOString(),updatedBy:req.user!.uid});const event=makeAuditEvent(req.user!.officeId,req.user!,'portal_content_changed','homepage',undefined,JSON.stringify({section:'homepage',reason,before,after}));tx.create(db.collection('auditEvents').doc(event.id),event);});return after;}
