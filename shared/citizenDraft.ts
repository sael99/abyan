import type { CitizenLocation } from './citizen';
export interface CitizenDraft { fields:Record<string,string>; files:File[]; location?:CitizenLocation; savedAt:string }
export async function citizenDraft(mode:'read'|'save'|'delete',draft?:CitizenDraft):Promise<CitizenDraft|undefined>{
 const db=await new Promise<IDBDatabase>((resolve,reject)=>{const r=indexedDB.open('abyan-citizen-draft',1);r.onupgradeneeded=()=>r.result.createObjectStore('drafts');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
 try{return await new Promise((resolve,reject)=>{const tx=db.transaction('drafts',mode==='read'?'readonly':'readwrite'),store=tx.objectStore('drafts');const r=mode==='read'?store.get('current'):mode==='save'?store.put(draft,'current'):store.delete('current');let result:CitizenDraft|undefined;r.onsuccess=()=>{result=mode==='read'?r.result:undefined;};tx.oncomplete=()=>resolve(result);tx.onabort=()=>reject(tx.error);tx.onerror=()=>reject(tx.error);});}finally{db.close();}
}
export async function compressCitizenImage(file:File):Promise<File>{
 if(!['image/jpeg','image/png'].includes(file.type))return file;
 const image=await createImageBitmap(file);try{if(image.width*image.height>20000000)throw Error('الصورة كبيرة جداً.');const scale=Math.min(1,1600/Math.max(image.width,image.height));const canvas=document.createElement('canvas');canvas.width=Math.round(image.width*scale);canvas.height=Math.round(image.height*scale);canvas.getContext('2d')!.drawImage(image,0,0,canvas.width,canvas.height);const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('تعذر تجهيز الصورة')),'image/jpeg',.82));return new File([blob],file.name.replace(/\.[^.]+$/,'')+'.jpg',{type:'image/jpeg'});}finally{image.close();}
}
export async function downloadCitizenFile(url:string,credentials:Record<string,unknown>|undefined,name:string,token?:string){
 const r=await fetch(url,{method:credentials?'POST':'GET',headers:{...(credentials?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},body:credentials?JSON.stringify(credentials):undefined});if(!r.ok)throw Error('تعذر تنزيل المرفق.');const object=URL.createObjectURL(await r.blob());const a=document.createElement('a');a.href=object;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(object),1000);
}
