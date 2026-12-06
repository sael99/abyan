import {createCanvas,loadImage,type Canvas} from '@napi-rs/canvas';
import {createWorker,PSM} from 'tesseract.js';
import {createRequire} from 'node:module';
import {dirname,join} from 'node:path';
import {redactCitizenText} from '../shared/citizenPrivacy.js';
const require=createRequire(import.meta.url);
export type Mask={page:number;x:number;y:number;width:number;height:number};
export function validateMasks(value:unknown):Mask[]{
 if(value===undefined)return [];if(!Array.isArray(value)||value.length>50)throw Error('حد أقصى 50 منطقة حجب.');
 for(const m of value)if(!m||!Number.isInteger(m.page)||m.page<1||m.page>10||['x','y','width','height'].some(k=>typeof m[k]!=='number'||!Number.isFinite(m[k])||m[k]<0||m[k]>1)||m.width===0||m.height===0||m.x+m.width>1||m.y+m.height>1)throw Error('إحداثيات الحجب غير صحيحة.');return value;
}
// Image-only PDF: no original text layer, metadata or recoverable overlay under the masks.
function imagePdf(pages:{bytes:Buffer;width:number;height:number}[]){
 const parts:Buffer[]=[Buffer.from('%PDF-1.4\n')],offsets=[0];let length=parts[0].length;
 const put=(id:number,body:Buffer|string)=>{offsets[id]=length;const b=Buffer.concat([Buffer.from(id+' 0 obj\n'),typeof body==='string'?Buffer.from(body):body,Buffer.from('\nendobj\n')]);parts.push(b);length+=b.length;};
 put(1,'<< /Type /Catalog /Pages 2 0 R >>');put(2,'<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i)=>(3+i*3)+' 0 R').join(' ')+'] >>');
 pages.forEach((p,i)=>{const id=3+i*3;put(id,`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${p.width} ${p.height}] /Resources << /XObject << /Img ${id+1} 0 R >> >> /Contents ${id+2} 0 R >>`);put(id+1,Buffer.concat([Buffer.from(`<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.bytes.length} >>\nstream\n`),p.bytes,Buffer.from('\nendstream')]));const drawing=`q ${p.width} 0 0 ${p.height} 0 0 cm /Img Do Q`;put(id+2,`<< /Length ${drawing.length} >>\nstream\n${drawing}\nendstream`);});
 parts.push(Buffer.from('xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${length}\n%%EOF`));return Buffer.concat(parts);
}
let busy=false;
export async function redactCitizenFile(bytes:Buffer,mime:string,terms:string[],masks:Mask[]){
 if(busy)throw Error('تجري معالجة وثيقة أخرى. أعد المحاولة بعد قليل.');busy=true;
 let worker:Awaited<ReturnType<typeof createWorker>>|undefined,timer:ReturnType<typeof setTimeout>|undefined;
 try{worker=await createWorker('ara',1,{langPath:join(dirname(require.resolve('@tesseract.js-data/ara/package.json')),'4.0.0'),gzip:true,cacheMethod:'none'});await worker.setParameters({tessedit_pageseg_mode:PSM.AUTO});
  const work=async()=>{const pages:{bytes:Buffer;width:number;height:number}[]=[];let count=0;
   const paint=async(canvas:Canvas,page:number)=>{const recognized=await worker!.recognize(canvas.toBuffer('image/png'),{}, {blocks:true,text:true});const ctx=canvas.getContext('2d');ctx.fillStyle='#000';for(const block of recognized.data.blocks??[])for(const paragraph of block.paragraphs)for(const line of paragraph.lines){if(redactCitizenText(line.text,terms)!==line.text||/(?:الاسم|اسمي|اسم المواطن)/.test(line.text)){const b=line.bbox;ctx.fillRect(Math.max(0,b.x0-5),Math.max(0,b.y0-5),b.x1-b.x0+10,b.y1-b.y0+10);count++;}}
    for(const m of masks.filter(m=>m.page===page)){ctx.fillRect(Math.floor(m.x*canvas.width),Math.floor(m.y*canvas.height),Math.ceil(m.width*canvas.width),Math.ceil(m.height*canvas.height));count++;}pages.push({bytes:canvas.toBuffer('image/jpeg'),width:canvas.width,height:canvas.height});};
   if(mime==='application/pdf'){const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');const loading=getDocument({data:new Uint8Array(bytes),maxImageSize:20000000,stopAtErrors:true});try{const pdf=await loading.promise;if(pdf.numPages>10)throw Error('الحجب الآلي يدعم حتى 10 صفحات في الوثيقة.');if(masks.some(m=>m.page>pdf.numPages))throw Error('صفحة الحجب غير موجودة.');for(let n=1;n<=pdf.numPages;n++){const page=await pdf.getPage(n),base=page.getViewport({scale:1}),viewport=page.getViewport({scale:Math.min(2,1600/Math.max(base.width,base.height))}),canvas=createCanvas(Math.ceil(viewport.width),Math.ceil(viewport.height));await page.render({viewport,canvas:canvas as any,canvasContext:canvas.getContext('2d') as any}).promise;await paint(canvas,n);page.cleanup();}}finally{await loading.destroy();}
   }else{if(masks.some(m=>m.page!==1))throw Error('الصورة صفحة واحدة.');const image=await loadImage(bytes);if(image.width*image.height>20000000)throw Error('الصورة كبيرة جداً.');const canvas=createCanvas(image.width,image.height);canvas.getContext('2d').drawImage(image,0,0);await paint(canvas,1);}
   return {bytes:mime==='application/pdf'?imagePdf(pages):pages[0].bytes,mime:mime==='application/pdf'?'application/pdf':'image/jpeg',count};
  };
  return await Promise.race([work(),new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error('انتهت مهلة تجهيز النسخة المحجوبة. الأصل محفوظ.')),90000);})]);
 }finally{clearTimeout(timer);await worker?.terminate();busy=false;}
}
