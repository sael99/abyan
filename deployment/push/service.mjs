import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {readFileSync, chmodSync, unlinkSync, existsSync} from 'node:fs';
import {join} from 'node:path';
const require=createRequire(process.env.ABYAN_PACKAGE);
const express=require('express'), {Pool}=require('pg');
const {initializeApp,cert}=require('firebase-admin/app'), {getMessaging}=require('firebase-admin/messaging');
const pool=new Pool({database:process.env.ABYAN_POSTGRES_DATABASE,host:process.env.ABYAN_POSTGRES_HOST});
const firebase=initializeApp({credential:cert(JSON.parse(readFileSync(join(process.env.CREDENTIALS_DIRECTORY,'firebase.json'),'utf8')))});
const messages=getMessaging(firebase);
const app=express();
app.use(express.json({limit:'5kb'}));
async function subscribe(req,res){
 const {channel,token,reference,phone,code}=req.body??{};
 if(!['staff','citizen','operations','public'].includes(channel)||typeof token!=='string'|| !/^[\w:.-]{60,2048}$/.test(token))return res.sendStatus(400);
 if(req.method==='DELETE'){
   await pool.query('DELETE FROM push_devices WHERE token=$1 AND channel=$2',[token,channel]);return res.sendStatus(204);
 }
 let subject='all';
 if(channel!=='public'){
   const citizen=channel==='citizen';
   const url=citizen?'http://127.0.0.1:3002/api/citizen/track':channel==='staff'?'http://127.0.0.1:3002/api/auth/me':'http://127.0.0.1:3100/api/session';
   const auth=await fetch(url,{method:citizen?'POST':'GET',headers:{authorization:req.get('Authorization')||'','Content-Type':'application/json'},body:citizen?JSON.stringify({reference,phone,code}):undefined,signal:AbortSignal.timeout(6000)});
   if(!auth.ok)return res.sendStatus(auth.status===429?429:403);
   const v=await auth.json();
   subject=citizen?v.reference:channel==='staff'?v.user?.uid:v.id;
   if(!subject || (channel==='staff'&&!v.user.isActive))return res.sendStatus(403);
 }
 const c=await pool.connect();try{
 await c.query('BEGIN');
 await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',[token]);
 if(channel==='staff'||channel==='operations')await c.query('DELETE FROM push_devices WHERE token=$1 AND channel=$2 AND subject<>$3',[token,channel,subject]);
 const inserted=await c.query('INSERT INTO push_devices(token,channel,subject) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[token,channel,subject]);
 if(inserted.rowCount)await c.query("INSERT INTO push_delivery(token,channel,subject,kind) VALUES($1,$2,$3,'test')",[token,channel,subject]);
 await c.query('COMMIT');
 }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
 res.sendStatus(204);
}
for(const method of ['post','delete'])app[method]('/api/push/subscription',(req,res)=>subscribe(req,res).catch(()=>res.sendStatus(503)));
app.post('/api/push/receipt',(req,res)=>{
 if(typeof req.body?.receipt!=='string'|| !/^[0-9a-f-]{36}$/.test(req.body.receipt))return res.sendStatus(400);
 pool.query('UPDATE push_receipts SET displayed=now() WHERE receipt=$1 AND displayed IS NULL',[req.body.receipt]).then(()=>res.sendStatus(204)).catch(()=>res.sendStatus(503));
});
app.listen(3194,'127.0.0.1');
const internal=express();internal.use(express.json());
internal.post('/assignment',async(req,res)=>{
 const {id,user,at,incidentId}=req.body;
 try{
 await pool.query(`WITH fresh AS (INSERT INTO push_operations_seen(id) VALUES($1) ON CONFLICT DO NOTHING RETURNING id)
 INSERT INTO push_delivery(token,channel,subject,kind,item_id) SELECT token,channel,subject,'operations',$4 FROM push_devices,fresh WHERE channel='operations' AND subject=$2 AND registered <= $3`,[id,user,at,incidentId ?? id.slice(0,id.lastIndexOf(':'))]);
 res.sendStatus(204);
 }catch{res.sendStatus(503)}
});
const sock='/run/abyan-push/operations.sock';
if(existsSync(sock))unlinkSync(sock);
internal.listen(sock,()=>chmodSync(sock,0o660));
const labels={test:'اكتمل اختبار إشعارات أبين على جهازك',letter:'لديك مراسلة جديدة أو إحالة',citizen:'يوجد تحديث على طلبك',news:'نُشر خبر جديد في بوابة أبين',announcement:'نُشر إعلان جديد في بوابة أبين',operations:'أُسند إليك بلاغ'};
async function deliver(){
 const {rows}=await pool.query('SELECT * FROM push_delivery WHERE due<=now() ORDER BY id LIMIT 40');
 for(const d of rows){
 try{
 const receipt=randomUUID();
 await pool.query('INSERT INTO push_receipts(receipt,channel,kind) VALUES($1,$2,$3)',[receipt,d.channel,d.kind]);
 await messages.send({token:d.token,data:{kind:d.kind,title:labels[d.kind],event:String(d.id),itemId:d.item_id || '',receipt},webpush:{headers:{TTL:'86400'}}});
 await pool.query('DELETE FROM push_delivery WHERE id=$1',[d.id]);
 }catch(e){
 if(['messaging/registration-token-not-registered','messaging/invalid-registration-token','messaging/invalid-argument'].includes(e.code))await pool.query('DELETE FROM push_devices WHERE token=$1',[d.token]);
 else {console.error('FCM delivery',d.id,e.code);await pool.query("UPDATE push_delivery SET attempts=attempts+1,due=now()+least(3600,power(2,least(attempts+1,12))) * interval '1 second' WHERE id=$1",[d.id]);}
 }
 }
}
async function loop(){try{await deliver()}catch{console.error('push queue unavailable')}finally{setTimeout(loop,4000)}}
loop();
