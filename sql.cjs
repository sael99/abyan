const crypto=require('node:crypto')
const {Client}=require('./node_modules/pg')
module.exports=async function(id,file){
 const pg=new Client({host:'127.0.0.1',port:Number(process.env.QA_PG_PORT),database:process.env.QA_PG_DB,user:process.env.QA_PG_USER,password:process.env.QA_PG_PASSWORD,ssl:false,connectionTimeoutMillis:4000})
 if(!process.env.QA_PG_PORT||!process.env.QA_PG_DB||!process.env.QA_PG_USER)throw Error('Missing test database configuration')
 await pg.connect()
 try{
  await pg.query('BEGIN READ ONLY')
  const result=await pg.query("SELECT l.body->>'body' AS body,l.body->>'status' AS status,l.body->>'referenceNumber' AS reference,b.contents AS bytes FROM abyan_documents l JOIN abyan_documents a ON a.collection='letters/'||l.id||'/attachments' AND a.id=$2 JOIN abyan_attachments b ON b.path=a.body->>'storagePath' WHERE l.collection='letters' AND l.id=$1",[id,file])
  if(result.rowCount!==1)throw Error('Missing database row')
  const {bytes,...rest}=result.rows[0]
  return {...rest,hash:crypto.createHash('sha256').update(bytes).digest('hex')}
 }finally{await pg.end()}
}
