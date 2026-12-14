import {Pool} from 'pg'
import {registerHooks} from 'node:module'
import {transformSync} from 'esbuild'
import {existsSync, readFileSync, writeFileSync, appendFileSync} from 'node:fs'
import {createServer} from 'node:http'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import net from 'node:net'
const port=Number(process.argv[2])
assert([39160,39161,39162].includes(port))
const host='127.0.0.1',base='http://'+host+':'+port,database='qa16_'+port
const ci=process.env.CI==='true'
const cfg={host,port:ci?Number(process.env.QA_PORT||5432):39416,user:ci?'postgres':'qa16',password:ci?process.env.QA_PASSWORD:'PgTest16LocalOnly'}
for(const k of Object.keys(process.env))if(/^(ABYAN_|PG|GOOGLE_|FIREBASE_|CLOUD_|GCLOUD_|FIRESTORE_)/.test(k))delete process.env[k]
Object.assign(process.env,{NODE_ENV:'test',ABYAN_POSTGRES_DATABASE:database,ABYAN_POSTGRES_HOST:host,PGUSER:cfg.user,PGPORT:String(cfg.port),PGPASSWORD:cfg.password,ABYAN_OCR_ENABLED:'false',FIREBASE_PROJECT_ID:'demo-isolated-16'})
const connect=net.Socket.prototype.connect
net.Socket.prototype.connect=function(...args){
 const target=Array.isArray(args[0])?args[0][0]:args[0]
 if(typeof target==='object'&&target?.host!==host)throw Error('Blocked non-local network')
 if(typeof target!=='object'&&args[1]!==host)throw Error('Blocked non-local network')
 return connect.apply(this,args)
}
const admin=new Pool({...cfg,database:'postgres'})
const present=(await admin.query('SELECT 1 FROM pg_database WHERE datname=$1',[database])).rowCount>0
if(!present)await admin.query('CREATE DATABASE '+database)
await admin.end()
const p=new Pool({...cfg,database})
if(!present)await p.query('CREATE TABLE isolated_qa16_marker (id integer primary key); INSERT INTO isolated_qa16_marker VALUES (16)')
assert.equal((await p.query('SELECT id FROM isolated_qa16_marker')).rows[0].id,16)
await p.end()
registerHooks({
 resolve(specifier,ctx,next){if(specifier.startsWith('.')&&specifier.endsWith('.js')&&ctx.parentURL?.startsWith(new URL('./',import.meta.url).href)){const url=new URL(specifier.slice(0,-3)+'.ts',ctx.parentURL);if(existsSync(url))return {url:url.href,shortCircuit:true}}return next(specifier,ctx)},
 load(url,ctx,next){if(url.endsWith('.ts'))return {format:'module',shortCircuit:true,source:transformSync(readFileSync(fileURLToPath(url),'utf8'),{loader:'ts',format:'esm',target:'es2022'}).code};return next(url,ctx)}
})
const {postgres}=await import('./server/postgresServices.ts')
const {probeCloudServices}=await import('./server/firebaseAdmin.ts')
await probeCloudServices()
const db=postgres.documents,pool=db.pool
assert.equal((await pool.query('SELECT current_database() as name')).rows[0].name,database)
const {DEFAULT_OFFICES}=await import('./server/defaultOffices.ts')
const {initializeRegistry}=await import('./server/officeRegistry.ts')
const names={health:'01 الصحة',education:'02 التعليم',finance:'03 المالية',governor_office:'04 ديوان المحافظة',governor_finance:'05 مالية المحافظ',planning:'06 التخطيط'}
if(!(await db.doc('platform/technical').get()).exists){
 const users=[]
 for(const office of DEFAULT_OFFICES){
  const officeId=office.id
  await db.collection('offices').doc(officeId).set({...office,nameAr:names[officeId]||office.nameAr,isActive:!!names[officeId],kind:'office'})
  if(!names[officeId])continue
  for(const role of ['manager','clerk']){
   const email=officeId.replaceAll('_','-')+'.'+(role==='manager'?'manager':'secretary')+'@abyan.example'
   const {uid}=await postgres.auth.createUser({email,password:'Test1600qa'})
   const user={uid,officeId,role,email,displayName:(role==='manager'?'مدير ':'سكرتير ')+names[officeId],isActive:true,createdAt:new Date().toISOString()}
   users.push(user);await db.collection('users').doc(uid).set(user)
  }
 }
 await db.doc('platform/administration').set({governorUid:users.find(u=>u.officeId==='governor_office'&&u.role==='manager').uid})
 await db.doc('platform/technical').set({loginNotice:'Isolated QA 16',supportContact:''})
}
await initializeRegistry()
writeFileSync('users'+port+'.json',JSON.stringify((await db.collection('users').get()).docs.map(doc=>doc.data()),null,2))
const {app}=await import('./server/app.ts')
async function summary(){
 const letters=(await pool.query("SELECT id,body FROM abyan_documents WHERE collection='letters' ORDER BY id")).rows
 const files=(await pool.query("SELECT path,octet_length(contents) AS bytes,encode(sha256(contents),'hex') AS sha256 FROM abyan_attachments")).rows
 const metadata=(await pool.query("SELECT collection,id,body FROM abyan_documents WHERE collection LIKE 'letters/%/attachments'")).rows
 writeFileSync('summary'+port+'.json',JSON.stringify({database,letters,files,metadata},null,2))
}
await summary()
let pending=Promise.resolve()
const api=createServer((req,res)=>{
 const requestPath=req.url.split('?')[0]
 res.on('finish',()=>{
  appendFileSync('trace'+port+'.ndjson',JSON.stringify({time:new Date().toISOString(),method:req.method,url:requestPath,status:res.statusCode})+'\n')
  if(req.method!=='GET')pending=pending.then(summary).catch(console.error)
 })
 app(req,res)
})
api.listen(port,host,async()=>{
 const get=async path=>(await fetch(base+path)).json()
 assert.equal((await get('/api/public-settings')).loginNotice,'Isolated QA 16')
 console.log((await get('/api/offices')).offices.map(x=>x.id))
 const result=await fetch(base+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({officeId:'health',role:'clerk',password:'Test1600qa'})})
 assert.equal(result.status,200)
 const auth={Authorization:'Bearer '+(await result.json()).token}
 assert.equal((await (await fetch(base+'/api/auth/me',{headers:auth})).json()).user.officeId,'health')
 await fetch(base+'/api/auth/logout',{method:'POST',headers:auth})
 console.log('READY',base,database)
 if(process.argv.includes('--check')){api.close();await pending;await pool.end()}
})


