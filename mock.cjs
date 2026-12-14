'use strict'
// Synthetic contract for an isolated, unmodified Android QA build.
const http = require('node:http')
const assert = require('node:assert/strict')
const offices = [
  {id:'first', nameAr:'مكتب الإنشاء', isActive:true},
  {id:'second', nameAr:'مكتب الاستلام', isActive:true},
  {id:'third', nameAr:'مكتب الإحالة', isActive:true}
]
const actors = new Map([
  ['first.clerk','المحرر التجريبي'], ['first.manager','المعتمد التجريبي'],
  ['second.manager','المستلم التجريبي'], ['third.clerk','المحال إليه التجريبي']
])
const events = []
const received = new Set(), archived = new Set()
let active = '', saved = null
function trace(label) {
  events.push(label)
  console.log('FLOW', label)
}
function route(method, url, authorization, body) {
  const {pathname: path, searchParams} = new URL(url, 'http://127.0.0.1:18443')
  if (method === 'GET') {
    if (path === '/ready') return {fixture:'abyan-local-15', events}
    if (path === '/api/public/portal-content') return {articles:[]}
    if (path === '/api/offices') {trace('OFFICES'); return {offices}}
    if (path === '/api/healthz') return {authentication:'postgres',demoMode:false}
    if (path === '/api/public-settings') return {loginNotice:'Isolated QA 15'}
  }
  if (path === '/api/auth/login' && method === 'POST') {
    const actor = body.officeId + '.' + body.role
    assert(!active && actors.has(actor) && body.password === 'FixtureOnly42')
    active = actor
    trace('LOGIN ' + actor)
    return {token:'qa15-'+active}
  }
  assert(active && authorization === 'Bearer qa15-' + active)
  const [officeId, role] = active.split('.')
  if (path === '/api/auth/me' && method === 'GET') return {
    user:{uid:active, officeId, role, displayName:actors.get(active), canApprove:role==='manager', isActive:true}
  }
  if (path === '/api/auth/logout' && method === 'POST') {
    trace('LOGOUT '+active)
    active = ''
    return {}
  }
  if (path === '/api/letters' && method === 'POST') {
    assert(!saved && active === 'first.clerk')
    assert(body.title === 'FieldTest14' && body.body === 'FixtureBody2026')
    assert(body.destinationOfficeId === 'second' && body.isCircular === false)
    saved = {...body, id:'demo14', referenceNumber:'TEST-014', sourceOfficeId:officeId,
      authorUid:active, originalDestinationOfficeId:body.destinationOfficeId, status:'draft'}
    trace('SAVED '+active)
    return {letter:saved}
  }
  const visible = officeId === 'first' || received.has(officeId)
  const letter = {...saved, receivedOffices:[...received], archivedOffices:[...archived]}
  if (method === 'GET' && ['/api/inbox','/api/letters'].includes(path)) {
    const box = path === '/api/inbox' ? 'inbox' : searchParams.get('box')
    const match = box === 'outbox' ? officeId === 'first'
      : box === 'archive' ? archived.has(officeId)
      : box === 'inbox' && received.has(officeId) && !archived.has(officeId)
    const letters = saved && visible && match ? [letter] : []
    return {total:letters.length, letters}
  }
  assert(saved && visible)
  const base = '/api/letters/demo14'
  if (method === 'GET' && path === base) {
    trace('OPEN '+active+' '+saved.status)
    return {letter, attachments:[]}
  }
  if (path === base+'/read' && method === 'POST') return {}
  if (path === base+'/followup' && method === 'GET') return {people:[]}
  assert(method === 'POST')
  switch (path) {
    case base+'/submit':
      assert(active==='first.clerk' && saved.status==='draft')
      saved.status='pending'
      trace('SUBMITTED '+active)
      break
    case base+'/approve':
      assert(active==='first.manager' && saved.status==='pending')
      saved.status='approved'
      trace('APPROVED '+active)
      break
    case base+'/send':
      assert(active==='first.manager' && saved.status==='approved' && !received.size)
      received.add(saved.originalDestinationOfficeId)
      saved.status='sent'
      trace('SENT '+active)
      break
    case base+'/forward':
      assert(active==='second.manager' && body.targetOfficeId==='third' && !received.has('third'))
      received.add('third')
      trace('FORWARDED '+active)
      break
    case base+'/archive':
      assert(received.has(officeId) && !archived.has(officeId))
      archived.add(officeId)
      trace('ARCHIVED '+active)
      break
    case base+'/unarchive':
      assert(archived.delete(officeId))
      trace('RESTORED '+active)
      break
    default: throw Error('Unexpected request')
  }
  return {letter:{...saved, receivedOffices:[...received], archivedOffices:[...archived]}}
}
http.createServer(async(req,res)=>{
  res.setHeader('content-type','application/json; charset=utf-8')
  res.setHeader('cache-control','no-store')
  try {
    const chunks=[]
    let size=0
    for await (const chunk of req) {
      size+=chunk.length
      assert(size<65536)
      chunks.push(chunk)
    }
    const input = size ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}
    res.end(JSON.stringify(route(req.method, req.url, req.headers.authorization, input)))
  } catch {
    console.log('REJECTED',req.method)
    res.statusCode=409
    res.end('{"error":"Unexpected synthetic request"}')
  }
}).listen(18443,'127.0.0.1',()=>console.log('READY http://127.0.0.1:18443/ready'))
