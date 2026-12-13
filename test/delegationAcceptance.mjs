import {readFileSync} from "node:fs"
import {stripTypeScriptTypes} from "node:module"
import assert from "node:assert/strict"
import test from "node:test"
process.env.ABYAN_DEMO_MODE="true"
process.env.NODE_ENV="test"
const asModule = code => "data:text/javascript;base64,"+Buffer.from(code).toString("base64")
const source = path=>stripTypeScriptTypes(readFileSync(path,"utf8").replace(/^import .*$/gm,""))
const roles=asModule(source("server/platformAccess.ts"))
const fixtures=asModule(`
export const localUsersMap=new Map(), getUserProfile=async id=>localUsersMap.get(id)
export const isCloudFirestoreAvailable=()=>false, getAdminFirestore=()=>({collection:name=>({doc:id=>({name,id})})})
export const getAdminAuth=()=>({verifyIdToken:async id=>({uid:id,mustChangePassword:id==="new"})}), postgres=true
export const makeAuditEvent=(...args)=>args, rememberAuditEvent=e=>audit.push(e), audit=[]
`)
const load = name => import(asModule(`import {isPlatformAdmin} from "${roles}"
import {localUsersMap,getUserProfile,isCloudFirestoreAvailable,getAdminFirestore,getAdminAuth,postgres,makeAuditEvent,rememberAuditEvent} from "${fixtures}"
`+source("server/"+name+".ts")))
const {localUsersMap:users,audit}=await import(fixtures)
const {setPlatformAdminUid,setGovernorUid,canAdministerPlatform}=await import(roles)
const {canApprove,setDelegation,getDelegationSettings}=await load("delegationService")
const {authenticateToken,requireRole}=await load("middleware")
const {redactCitizenText,privacyTerms}=await import(asModule(source("shared/citizenPrivacy.ts")))
function user(uid,role="clerk",officeId="alpha",isActive=true){
 const u={uid,role,officeId,isActive,displayName:uid,email:uid+"@example.invalid"}
 users.set(uid,u); return u
}
const manager=user("manager","manager"), clerk=user("clerk"), outside=user("outside","clerk","beta"), disabled=user("disabled","clerk","alpha",false), admin=user("admin","manager"), governor=user("governor","manager","governor_office"), first=user("new","manager")
setPlatformAdminUid(admin.uid); setGovernorUid(governor.uid)
const future=new Date(Date.now()+3600000).toISOString()
async function status(id,method="GET",originalUrl="/api/letters"){
 const req={headers:{authorization:id?"Bearer "+id:""},method,originalUrl,path:originalUrl.slice(4)}
 let status
 const res={status(n){status=n;return this},json(){}}
 await authenticateToken(req,res,()=>requireRole(["manager"])(req,res,()=>{status=200}))
 return status
}
for(const [id,method,url,expected] of [
 ["","GET",undefined,401],["unknown","GET",undefined,403],["disabled","GET",undefined,403],["manager","GET",undefined,200],["clerk","GET",undefined,403],["new","GET",undefined,403],["new","PUT","/api/auth/password",200],["admin","POST",undefined,403],["admin","GET",undefined,200]
])test("account "+id+" "+method+" "+expected,async()=>assert.equal(await status(id,method,url),expected))
test("governance",()=>{assert(canAdministerPlatform(governor));assert(!canAdministerPlatform(manager));assert(!canAdministerPlatform({...governor,officeId:"beta"}))})
test("redaction",()=>{const result=redactCitizenText("الاسم: تجريبي، abc@example.invalid ٧٧٧٧٧٧٧٧٧ واسم سري",privacyTerms("واسم سري"));assert.doesNotMatch(result,/تجريبي|abc|٧|سري/)})
test("term limits",()=>assert.throws(()=>privacyTerms("x".repeat(101))))
test("candidate minimization",async()=>assert.deepEqual((await getDelegationSettings(manager)).candidates,[{uid:"clerk",displayName:"clerk"}]))
test("manager",async()=>assert(await canApprove(manager)))
test("admin",async()=>assert(!await canApprove(admin)))
for(const [title,who,what,when,code] of [["different office",manager,outside,future,400],["disabled",manager,disabled,future,400],["expired",manager,clerk,"2000-01-01",400],["clerk",clerk,clerk,future,403],["inactive manager",{...manager,isActive:false},clerk,future,403],["admin",admin,clerk,future,403]]){
 test("delegate "+title,()=>assert.rejects(setDelegation(who,what.uid,when),{status:code}))
}
test("inactive manager approval",async()=>assert(!await canApprove({...manager,isActive:false})))
test("delegation lifecycle",async()=>{audit.length=0;await setDelegation(manager,clerk.uid,future);assert(await canApprove(clerk)); manager.isActive=false;assert(!await canApprove(clerk));manager.isActive=true;await setDelegation(manager,null);assert(!await canApprove(clerk));assert.equal(audit.length,2)})
for(const [title,override,actor] of [["invalid date",{expiresAt:"bad"},clerk],["wrong office",{officeId:"beta"},clerk],["inactive clerk",{},disabled],["admin grant",{managerUid:"admin"},clerk],["expired",{expiresAt:"2000-01-01"},clerk],["valid",{},clerk]]){
 const transaction={get:async({name,id})=>({data:()=>name==="users"?users.get(id):{managerUid:"manager",delegateUid:actor.uid,expiresAt:future,officeId:"alpha",...override}})}
 test("transaction "+title,async()=>assert.equal(await canApprove(actor,transaction),title==="valid"))
}
