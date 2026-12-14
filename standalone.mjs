import {once} from 'node:events'
import {spawn} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {Client} from './node_modules/pg/esm/index.mjs'
import assert from 'node:assert/strict'
const env=process.env
assert.equal(env.QA_PG_PORT,'39416')
assert.equal(env.QA_PG_USER,'qa16')
assert.ok(env.QA_PG_PASSWORD)
const db='wf_'+randomUUID().replaceAll('-','')
import {writeFileSync} from 'node:fs'
writeFileSync('isolated.db',db)
const conn=new Client({host:'127.0.0.1',user:'qa16',password:env.QA_PG_PASSWORD,database:'postgres',port:39416})
await conn.connect()
await conn.query('CREATE DATABASE '+db)
await conn.end()
Object.assign(env,{QA_PG_DB:db,ABYAN_DATABASE_URL:'postgres://qa16:'+env.QA_PG_PASSWORD+'@127.0.0.1:39416/'+db,FIREBASE_PROJECT_ID:'demo-wf16',ABYAN_OCR_ENABLED:'false',NODE_ENV:'test',ABYAN_DEMO_MODE:'false',QA_PASSWORD:randomUUID(),QA_PORT:'39163'})
const {postgres}=await import('./server/postgresServices.ts')
assert.ok(postgres)
const {probeCloudServices}=await import('./server/firebaseAdmin.ts')
await probeCloudServices()
const {initializeRegistry}=await import('./server/officeRegistry.ts')
await initializeRegistry()
for(const officeId of ['health','finance','education','governor_office','governor_finance','planning']){
 for(const role of ['manager','clerk']){
  const email=officeId.replaceAll('_','-')+'.'+(role==='clerk'?'secretary':'manager')+'@abyan.example'
  const {uid}=await postgres.auth.createUser({email,password:env.QA_PASSWORD})
  await postgres.documents.collection('users').doc(uid).set({uid,email,displayName:officeId+' '+role,role,officeId,isActive:true})
 }
}
const {app}=await import('./server/app.ts')
const server=app.listen(39163,'127.0.0.1')
await once(server,'listening')
try{
 const child=spawn(process.execPath,['suite.cjs'],{stdio:'inherit',env})
 const [code]=await once(child,'exit')
 process.exitCode=code??1
}finally{
 server.close();await postgres.documents.pool.end();process.exit(process.exitCode??1)
}

