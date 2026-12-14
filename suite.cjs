const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto')
const {createCanvas}=require('./node_modules/@napi-rs/canvas')
const base=process.env.QA_PORT==='39163'?'http://127.0.0.1:39163/api':'http://127.0.0.1:39161/api',suffix=crypto.randomUUID().slice(0,8),password=process.env.QA_PASSWORD
const report={run:suffix,started:new Date().toISOString(),base,actors:[],steps:[],extras:[],traffic:[],errors:[],evidence:{}}
const log=()=>fs.writeFileSync('report-'+suffix+'.json',JSON.stringify(report,null,2))
const step=(id,label,proof)=>{const entry={id,label,proof};(typeof id==='number'?report.steps:report.extras).push(entry);log();console.log(id,label)}
const C='health.clerk',M='health.manager',G='governor_office.clerk',GM='governor_office.manager',T='governor_finance.clerk',TM='governor_finance.manager',E='education.clerk',EM='education.manager',F='finance.manager'
const tokens=new Map(),filesById=new Map(),userIDs=new Map()
const canvas=createCanvas(90,60),ctx=canvas.getContext('2d')
function image(color,ext='png'){ctx.fillStyle=color;ctx.fillRect(0,0,90,60);return canvas.toBuffer('image/'+ext)}
const origin=image('navy'),publicFile=image('green','jpeg'),privateFile=image('red'),supplement=image('orange'),scan=image('gray')
const digest=b=>crypto.createHash('sha256').update(b).digest('hex')
async function api(actor,path,code=200,method='GET',body){
 const headers={}, multipart=body instanceof FormData
 if(tokens.has(actor))headers.authorization='Bearer '+tokens.get(actor)
 if(body&&!multipart)headers['content-type']='application/json'
 const res=await fetch(base+path,{method,headers,body:multipart?body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(20000)})
 const data=res.status===204?{}:res.headers.get('content-type')?.includes('application/json')?await res.json():Buffer.from(await res.arrayBuffer())
 report.traffic.push({actor,method,path,expected:code,actual:res.status})
 assert.equal(res.status,code,[actor,method,path,res.status,data?.error||''].join(' '))
 return data
}
async function login(actor){
 if(tokens.has(actor))return
 const [officeId,role]=actor.split('.')
 const {token}=await api(actor,'/auth/login',200,'POST',{officeId,role,password})
 assert.ok(token);tokens.set(actor,token)
 const {user}=await api(actor,'/auth/me');assert.equal(user.officeId,officeId);assert.equal(user.role,role)
 userIDs.set(actor,user.uid)
 report.actors.push(actor)
}
const route=l=>'/letters/'+l.id
const read=(a,l,code)=>api(a,route(l),code)
const post=(a,l,action,payload,code=200)=>api(a,route(l)+'/'+action,code,'POST',payload)
const create=async(a,data)=>(await api(a,'/letters',201,'POST',data)).letter
const linked=async(a,anchor,title,attachmentIds=[])=>(await post(a,anchor,'case-draft',{title,body:title,attachmentIds},201)).letter
function form(bytes,name){const data=new FormData();data.append('file',new Blob([bytes],{type:name.endsWith('jpg')?'image/jpeg':'image/png'}),name);return data}
async function upload(a,l,bytes,name){const {attachment}=await post(a,l,'attachments',form(bytes,name),201);assert.equal(attachment.fileSize,bytes.length);filesById.set(attachment.id,digest(bytes));return attachment}
const download=(a,l,file,code)=>api(a,route(l)+'/attachments/'+file.id+'/download',code)
async function release(a,m,l,submitted=false){
 if(!submitted)await post(a,l,'submit')
 const approved=(await post(m,l,'approve')).letter
 assert.equal(approved.status,'approved');assert.match(approved.digitalSignature.signatureHash,/^ABY-SIG-[A-F0-9]{64}$/)
 const sig=approved.digitalSignature, paper=approved.paperIntake
 assert.equal(sig.signedByUid,userIDs.get(m))
 const manifest=(await read(m,l)).attachments.sort((x,y)=>x.id<y.id?-1:1).map(file=>{
  assert.ok(filesById.has(file.id))
  return [file.id,file.fileName,file.fileType,filesById.get(file.id)]
 })
 const proof=[sig.algorithm,approved.id,approved.referenceNumber,approved.title,approved.body,approved.authorUid,approved.sourceOfficeId,approved.originalDestinationOfficeId,Boolean(approved.isCircular),approved.priority,approved.confidentiality,approved.dueDate,paper?[paper.sender,paper.reference,paper.receivedOn]:null,sig.signedByUid,sig.signedAt,manifest]
 assert.equal(sig.signatureHash,'ABY-SIG-'+digest(JSON.stringify(proof)).toUpperCase())
 report.evidence[approved.referenceNumber]={digestVerified:true,manifestFiles:manifest.length}
 const sent=(await post(m,l,'send')).letter;assert.equal(sent.status,'sent');return sent
}
async function run(){
 assert.ok(password)
 const health=await api('probe','/healthz')
 assert.equal(health.authentication,'postgres');assert.equal(health.demoMode,false)
 await login(C);step(1,'تسجيل دخول سكرتارية الصحة',C)
 const initialData={title:'طلب صحي '+suffix,body:'طلب إفادة تجريبي معزول',destinationOfficeId:'governor_office',caseTemplate:'financial_opinion'}
 const initial=await create(C,initialData);assert.equal(initial.caseStep,'request');step(2,'إنشاء الطلب',initial.referenceNumber)
 const source=await upload(C,initial,origin,'request.png');assert.deepEqual(await download(C,initial,source),origin);step(3,'رفع صورة الطلب ومطابقة البايتات',digest(origin))
 const edit={...initialData,body:'نص محفوظ '+suffix,priority:'urgent',confidentiality:'normal',dueDate:'2027-01-21'}
 await api(C,route(initial),200,'PUT',edit)
 const saved=await read(C,initial);assert.equal(saved.letter.body,edit.body);assert.equal(saved.letter.status,'draft');assert.equal(saved.attachments.length,1)
 step(4,'حفظ المسودة وإعادة فتحها',initial.id)
 await verifyDB(initial,source,edit)
 await post(C,initial,'submit');assert.equal((await read(C,initial)).letter.status,'pending');step(6,'إحالة الطلب للاعتماد')
 await login(M);step(7,'دخول مدير الصحة',M)
 await login(G);await read(G,initial,404)
 const sent=await release(C,M,initial,true);step(8,'اعتماد المدير وإرسال الطلب',sent.sentAt)
 await login(GM);const incoming=await read(G,initial)
 assert.equal(incoming.caseView.status,'awaiting_governor');assert.deepEqual(await download(G,initial,source),origin)
 assert.ok((await api(G,'/inbox?page=1&size=25')).letters.some(x=>x.id===initial.id))
 step(9,'استلام مكتب المحافظ للطلب ومرفقه')
 await login(T);await login(TM)
 const consult=await linked(G,initial,'طلب إفادة مالية '+suffix);await read(C,consult,404)
 await release(G,GM,consult);assert.equal((await read(T,consult)).caseView.status,'awaiting_finance')
 step(10,'طلب إفادة واعتمادها وتسليمها للمالية الداخلية',consult.referenceNumber)
 const opinion=await linked(T,consult,'إفادة المالية '+suffix)
 const pub=await upload(T,opinion,publicFile,'shared.jpg'),priv=await upload(T,opinion,privateFile,'private.png')
 await release(T,TM,opinion);await read(C,opinion,404)
 const options=(await read(G,opinion)).caseView.nextDraft.attachments
 assert.deepEqual(options.map(x=>x.id).sort(),[pub.id,priv.id].sort())
 step(11,'إفادة بمرفقين داخلي ومتاح ومراجعة الصلاحيات',opinion.referenceNumber)
 await post(G,initial,'case-followup',{action:'request',message:'أرسل الملخص'})
 assert.equal((await read(C,initial)).caseView.canRespondToClarification,true)
 assert.ok((await api(C,'/work-items')).items.some(x=>x.action==='clarification'&&x.letterId===initial.id))
 step(12,'طلب استكمال وظهور المهمة لدى الصحة')
 const supp=form(supplement,'supplement.png');supp.append('action','respond');supp.append('message','الملخص مرفق')
 await post(C,initial,'case-followup',supp)
 const details=(await read(G,initial)).caseView.clarification;assert.equal(details.response,'الملخص مرفق')
 const supplementUrl=route(initial)+'/case-followup/'+details.attachment.id+'/download'
 assert.deepEqual(await api(G,supplementUrl),supplement);await api(T,supplementUrl,404)
 step(13,'استكمال بصورة ومطابقة بايتاتها لدى المحافظ',digest(supplement))
 const final=await linked(G,opinion,'الرد النهائي '+suffix,[pub.id]);await read(C,final,404)
 await release(G,GM,final)
 const result=await read(C,final);assert.equal(result.caseView.status,'closed')
 assert.deepEqual(result.attachments.map(x=>x.id),[pub.id]);assert.deepEqual(await download(C,final,pub),publicFile)
 await download(C,final,priv,404);await download(C,opinion,pub,404)
 assert.equal(result.caseView.archiveVersions.length,2)
 step(14,'إرسال الرد النهائي وإغلاق المعاملة وحجب المرفق الداخلي',{reference:final.referenceNumber,shared:digest(publicFile),closed:result.caseView.closedAt})
 await post(C,final,'case-followup',{action:'acknowledge'})
 const receipt=(await read(G,final)).caseView.acknowledgedAt;assert.ok(receipt)
 step(15,'تأكيد استلام الرد',receipt)
 await post(C,final,'archive');assert.ok((await read(C,final)).letter.archivedOffices.includes('health'))
 assert.ok(!(await read(G,final)).letter.archivedOffices.includes('governor_office'));step(16,'أرشفة مستقلة لمكتب الصحة')
 const search=await api(C,'/letters?box=archive&search='+encodeURIComponent(final.referenceNumber))
 assert.ok(search.letters.some(x=>x.id===final.id))
 const archived=(await api(C,'/case-archive?search='+encodeURIComponent(initial.referenceNumber))).cases.find(x=>x.id===initial.id)
 assert.equal(archived.documents.length,2);assert.equal(archived.acknowledgedAt,receipt)
 await post(C,initial,'archive-view',undefined,204)
 await post(C,final,'unarchive');assert.ok(!(await read(C,final)).letter.archivedOffices.includes('health'))
 assert.deepEqual(await download(C,final,pub),publicFile);step(17,'البحث والاستعادة ومطابقة المرفق')
 await api(C,'/audit-events',403)
 const audit=(await api(M,'/audit-events?limit=200')).events;assert.ok(audit.every(x=>x.officeId==='health'))
 const actions=audit.filter(x=>[initial.id,final.id].includes(x.letterId)).map(x=>x.action)
 for(const action of ['letter_created','letter_submitted','letter_approved','letter_sent','letter_received','letter_archived','letter_unarchived'])assert.ok(actions.includes(action),action+' '+actions)
 step(18,'سجل التدقيق الخاص بالمكتب ومنع وصول السكرتير',actions)
 await extras()
}
async function extras(){
 await login(E);await login(EM);await login(F)
 const paperData={destinationOfficeId:'finance',title:'وارد ورقي '+suffix,body:'تجربة ورقية',paperIntake:{sender:'مرسل تجريبي',reference:'P-'+suffix,receivedOn:'2026-11-18'}}
 await api(E,'/letters',400,'POST',{...paperData,isCircular:true})
 const paper=await create(E,paperData)
 await api(E,route(paper),400,'PUT',{...paperData,isCircular:true})
 await post(E,paper,'submit',undefined,400)
 await post(E,paper,'attachments',form(Buffer.from('invalid'),'invalid.png'),400)
 const file=await upload(E,paper,scan,'paper.png')
 await post(E,paper,'submit')
 await post(EM,paper,'return',{note:'يرجى التعديل'})
 const revised=await api(E,route(paper),200,'PUT',{...paperData,title:'تعديل ورقي '+suffix,priority:'urgent',isCircular:false})
 assert.equal(revised.letter.paperIntake.reference,paperData.paperIntake.reference)
 await release(E,EM,paper);assert.deepEqual(await download(F,paper,file),scan)
 step('paper','قيد ورقي ومنع التعميم والإحالة بدون نسخة ورفض ملف زائف والإرجاع والتعديل',paper.referenceNumber)
 const assignment=await api(F,route(paper)+'/followup');assert.ok(assignment.people.length)
 const assigned=await api(F,route(paper)+'/assignment',200,'PUT',{uid:assignment.people[0].uid})
 assert.equal(assigned.assignment.uid,assignment.people[0].uid)
 const readTime=(await post(F,paper,'read')).read.firstReadAt;assert.ok(readTime)
 assert.equal((await post(F,paper,'read')).read.firstReadAt,readTime)
 await api(F,route(paper)+'/assignment',200,'PUT',{uid:''})
 assert.ok(!(await api(F,route(paper)+'/followup')).assignment)
 step('followup','تكليف المتابعة وإلغاؤه وثبات وقت أول اطلاع',readTime)
 await post(F,paper,'directives',{directiveType:'study',targetDepartment:'الإدارة',notes:'للدراسة فقط'})
 await post(F,paper,'forward',{targetOfficeId:'health'})
 await post(F,paper,'forward',{targetOfficeId:'health'},400)
 const forwarded=await read(C,paper);assert.equal(forwarded.letter.directives.at(-1).notes,'للدراسة فقط')
 assert.deepEqual(await download(C,paper,file),scan)
 step('forward','توجيه وإحالة إلى مكتب ثالث مع المرفق ومنع التكرار')
 const letter=await create(E,{destinationOfficeId:'health',title:'تعميم '+suffix,body:'تعميم داخلي تجريبي',isCircular:true})
 await post(E,letter,'send',undefined,400)
 const sent=await release(E,EM,letter)
 const targets=(await api(E,'/offices')).offices.map(x=>x.id).filter(x=>!['education','sensitive_complaints','governor_finance'].includes(x))
 assert.ok(targets.length>=3);assert.deepEqual(sent.receivedOffices.sort(),targets.sort())
 for(const actor of [C,F,G])assert.equal((await read(actor,letter)).letter.referenceNumber,letter.referenceNumber)
 await read(T,letter,404);await post(E,letter,'send',undefined,400)
 step('circular','تعميم على الجهات المؤهلة دون المصدر والجهات المقيدة',targets.length)
 const notice=async a=>(await api(a,'/notifications')).notifications.find(n=>n.letterId===letter.id)
 const n=await notice(C);assert.ok(n&&!n.isRead)
 const mark='/notifications/'+n.id+'/read';await api(E,mark,404,'POST');await api(C,mark,200,'POST')
 assert.equal((await notice(C)).isRead,true);assert.equal((await notice(M)).isRead,false)
 step('notifications','قراءة إشعار من حساب واحد وعزل حالة القراءة بين الحسابات والمكاتب')
 const personal=await create(E,{destinationOfficeId:'finance',title:'مرفقات اختبار '+suffix,body:'اختبار حدود المرفقات'})
 const data=[origin,privateFile,scan],attachments=[]
 for(const [i,bytes] of data.entries())attachments.push(await upload(E,personal,bytes,'file'+i+'.png'))
 await post(E,personal,'attachments',form(supplement,'fourth.png'),400)
 const remove=route(personal)+'/attachments/'+attachments[1].id
 await api(E,remove,200,'DELETE');await download(E,personal,attachments[1],404)
 assert.deepEqual((await read(E,personal)).attachments.map(x=>x.id).sort(),[attachments[0].id,attachments[2].id].sort())
 await post(E,personal,'attachments',form(Buffer.alloc(5242881),'oversized.png'),413)
 step('limits','قبول ثلاثة مرفقات ورفض الرابع وحذف ملف ورفض حجم يتجاوز 5 ميغابايت')
 if(process.env.QA_PLANNING==='yes')await planAcceptance()
}
async function planAcceptance(){
 const P='planning.clerk',PM='planning.manager'
 await login(P);await login(PM)
 for(const [template,reviewers] of [['plan_approval',[T,P]],['implementation_followup',[P]]]){
  const plan=await create(E,{destinationOfficeId:'governor_office',title:'طلب '+template+' '+suffix,body:'تجربة مسار',caseTemplate:template})
  await release(E,EM,plan)
  const options=(await read(G,plan)).caseView.draftOptions
  assert.deepEqual(options.map(x=>x.reviewerOffice).sort(),reviewers.map(x=>x.split('.')[0]).sort())
  const drafts=[]
  for(const clerk of reviewers){
   const reviewerOffice=clerk.split('.')[0]
   const {letter}=await post(G,plan,'case-draft',{title:'طلب مراجعة '+reviewerOffice,body:'يرجى الإفادة',reviewerOffice},201)
   await release(G,GM,letter)
   const opinion=await linked(clerk,letter,'إفادة '+reviewerOffice)
   await read(E,opinion,404)
   drafts.push([clerk,clerk===P?PM:TM,opinion])
  }
  for(const [index,args] of drafts.entries()){
   await release(...args)
   const view=(await read(G,plan)).caseView
   assert.equal(view.status,index===drafts.length-1?'awaiting_final_reply':'awaiting_finance')
   assert.equal(!!view.draftOptions?.some(x=>x.step==='final_reply'),index===drafts.length-1)
  }
  const final=await linked(G,plan,'رد نهائي '+template);await release(G,GM,final)
  const view=(await read(E,final)).caseView;assert.equal(view.status,'closed')
  assert.deepEqual(view.letters.map(x=>x.step),['request','final_reply'])
  await post(E,plan,'case-followup',{action:'acknowledge'})
  step(template,template==='plan_approval'?'اشتراط إفادتي المالية والتخطيط قبل الرد النهائي على الخطة':'متابعة تنفيذ توجيه بإفادة التخطيط ثم الإغلاق',plan.referenceNumber)
 }
}
async function main(){
 try{await run()}catch(error){report.errors.push(error.stack);console.error(error.stack);process.exitCode=1}
 finally{
  for(const actor of tokens.keys())try{await api(actor,'/auth/logout',204,'POST')}catch(e){report.errors.push(e.message);process.exitCode=1}
  report.finished=new Date().toISOString();report.statuses=report.traffic.reduce((o,e)=>(o[e.actual]=(o[e.actual]||0)+1,o),{})
  log();console.log({report:suffix,requests:report.traffic.length,actors:report.actors.length,steps:report.steps.length,extras:report.extras.length,statuses:report.statuses})
 }
}
main()
async function verifyDB(initial,source,edit){
 const sql = await require('./sql.cjs')(initial.id,source.id)
 assert.equal(sql.status,'draft')
 assert.equal(sql.body,edit.body)
 assert.equal(sql.reference,initial.referenceNumber)
 assert.equal(sql.hash,digest(origin))
 step(5,'تحقق SQL مستقل من المسودة ونصها ومرجعها وبصمة المرفق',{id:initial.id,reference:sql.reference,attachment:source.id,sha256:sql.hash})
}

