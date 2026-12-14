import {createCanvas,loadImage,type Canvas} from '@napi-rs/canvas';
import {createWorker,PSM,type Line} from 'tesseract.js';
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
// Arabic-Indic digits are often split into punctuation, Latin digits and
// low-confidence words. A high score for the label says little about its value.
function sensitiveLine(line:Line,terms:string[]):boolean {
 const text=line.text.normalize('NFKC').replace(/\p{Cf}/gu,'');
 if(redactCitizenText(text,terms)!==text || /(?:الاسم|اسمي|اسم المواطن)/.test(text))return true;
 if(/(?:\p{Nd}[\p{P}\p{Z}\s+]*){7}/u.test(text))return true;

 // Group adjacent number fragments, including uncertain output between digits.
 // Do not hide a generic label such as "هاتف" or a short year by itself.
 const height=Math.max(1,line.bbox.y1-line.bbox.y0);
 let digits=0,left=Infinity,right=-Infinity,uncertain=false;
 for(const word of line.words){
   const value=word.text.normalize('NFKC').replace(/[\p{Cf}\s]/gu,'');
   const n=value.match(/\p{Nd}/gu)?.length??0;
   // A reasonably legible label is not part of a number. Only very uncertain
   // letter-only tokens may stand in for digits that OCR read as a word.
   const weak=word.confidence<(!n && /^\p{L}+$/u.test(value) ? 45 : 70);
   if(!n && !weak && /\p{L}/u.test(value)){
     digits=0;left=Infinity;right=-Infinity;uncertain=false;
     continue;
   }
   digits+=n;
   left=Math.min(left,word.bbox.x0);
   right=Math.max(right,word.bbox.x1);
   uncertain ||= weak;
   // A run of seven Arabic-Indic digits can decode as just a few letters.
   // Use its physical span as a second signal, including when there are no
   // surviving digits. A rotated column is not a horizontal numeric run.
   const wide=(right-left)>=height*2.85;
   if(digits>=7 || (uncertain && wide && digits>0))return true;
   if(word.confidence<25 && word.bbox.x1-word.bbox.x0>=height*3.1)return true;
 }
 return false;
}

// OCR sometimes joins independent table columns into a single line. Narrow
// a numeric mask only when the number is still detected in its own column.
// Never split names, emails, user-supplied terms or ambiguous number groups.
function redactionBounds(line:Line,terms:string[]){
 const whole=line.bbox;
 const height=whole.y1-whole.y0;
 if(height<=0 || line.words.length<2 || !/\p{Nd}/u.test(line.text) ||
    /الاسم|اسمي|اسم المواطن|@/.test(line.text) ||
    terms.some(term=>term.trim() && line.text.includes(term.trim())))return whole;
 const ordered=[...line.words].sort((a,b)=>a.bbox.x0-b.bbox.x0);
 const cells:{left:number;right:number;words:Line['words']}[]=[];
 for(const word of ordered){
   const {x0,x1}=word.bbox;
   const cell=cells.at(-1);
   if(!cell || x0-cell.right>4*height)cells.push({left:x0,right:x1,words:[word]});
   else{cell.right=Math.max(cell.right,x1);cell.words.push(word);}
 }
 if(cells.length<2)return whole;
 const protectedCells=cells.filter(cell=>cell.words.some(w=>w.confidence<70 ||
    !/^[\p{L}\p{M}]+$/u.test(w.text.replace(/\p{Cf}/gu,''))));
 if(protectedCells.length!==1)return whole;
 const cell=protectedCells[0];
 const words=line.words.filter(w=>cell.words.includes(w));
 const text=words.map(w=>w.text).join(' ');
 if(!sensitiveLine({...line,words,text},terms))return whole;
 return {...whole,x0:Math.max(whole.x0,cell.left),x1:Math.min(whole.x1,cell.right)};
}

let busy=false;
export async function redactCitizenFile(bytes:Buffer,mime:string,terms:string[],masks:Mask[]){
 if(busy)throw Error('تجري معالجة وثيقة أخرى. أعد المحاولة بعد قليل.');busy=true;
 let worker:Awaited<ReturnType<typeof createWorker>>|undefined,timer:ReturnType<typeof setTimeout>|undefined;
 try{worker=await createWorker('ara',1,{langPath:join(dirname(require.resolve('@tesseract.js-data/ara/package.json')),'4.0.0'),gzip:true,cacheMethod:'none'});await worker.setParameters({tessedit_pageseg_mode:PSM.AUTO});
  const work=async()=>{const pages:{bytes:Buffer;width:number;height:number}[]=[];let count=0;
   const paint=async(canvas:Canvas,page:number)=>{
    const png=canvas.toBuffer('image/png');
    const read=async()=> {
      const {data}=await worker!.recognize(png,{}, {blocks:true,text:true});
      return (data.blocks??[]).flatMap(block=>block.paragraphs.flatMap(p=>p.lines))
        .filter(line=>/[\p{L}\p{Nd}]/u.test(line.text));
    };
    let lines=await read();
    if(!lines.length){
      await worker!.setParameters({tessedit_pageseg_mode:PSM.SINGLE_BLOCK});
      try{lines=await read();}
      finally{await worker!.setParameters({tessedit_pageseg_mode:PSM.AUTO});}
    }
    if(!lines.length && !masks.some(m=>m.page===page)){
      throw Error('تعذّرت قراءة الصفحة. راجع الأصل وحدّد مناطق الحجب يدويًا.');
    }
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#000';
    for(const line of lines){
      if(!sensitiveLine(line,terms))continue;
      const {x0,y0,x1,y1}=redactionBounds(line,terms);
      // Extend the detected line by about two digit widths at either edge.
      // A vertical reading must never expand to a page-wide rectangle.
      const size=Math.min(x1-x0,y1-y0);
      const padX=Math.max(5,Math.ceil(size*1.1));
      const padY=Math.max(5,Math.ceil(size*0.20));
      ctx.fillRect(x0-padX,y0-padY,x1-x0+2*padX,y1-y0+2*padY);
      count++;
    }
    for(const m of masks.filter(m=>m.page===page)){ctx.fillRect(Math.floor(m.x*canvas.width),Math.floor(m.y*canvas.height),Math.ceil(m.width*canvas.width),Math.ceil(m.height*canvas.height));count++;}pages.push({bytes:canvas.toBuffer('image/jpeg'),width:canvas.width,height:canvas.height});};
   if(mime==='application/pdf'){const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');const loading=getDocument({data:new Uint8Array(bytes),maxImageSize:20000000,stopAtErrors:true});try{const pdf=await loading.promise;if(pdf.numPages>10)throw Error('الحجب الآلي يدعم حتى 10 صفحات في الوثيقة.');if(masks.some(m=>m.page>pdf.numPages))throw Error('صفحة الحجب غير موجودة.');for(let n=1;n<=pdf.numPages;n++){const page=await pdf.getPage(n),base=page.getViewport({scale:1}),viewport=page.getViewport({scale:Math.min(2,1600/Math.max(base.width,base.height))}),canvas=createCanvas(Math.ceil(viewport.width),Math.ceil(viewport.height));await page.render({viewport,canvas:canvas as any,canvasContext:canvas.getContext('2d') as any}).promise;await paint(canvas,n);page.cleanup();}}finally{await loading.destroy();}
   }else{if(masks.some(m=>m.page!==1))throw Error('الصورة صفحة واحدة.');const image=await loadImage(bytes);if(image.width*image.height>20000000)throw Error('الصورة كبيرة جداً.');const canvas=createCanvas(image.width,image.height);canvas.getContext('2d').drawImage(image,0,0);await paint(canvas,1);}
   return {bytes:mime==='application/pdf'?imagePdf(pages):pages[0].bytes,mime:mime==='application/pdf'?'application/pdf':'image/jpeg',count};
  };
  return await Promise.race([work(),new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error('انتهت مهلة تجهيز النسخة المحجوبة. الأصل محفوظ.')),90000);})]);
 }finally{clearTimeout(timer);await worker?.terminate();busy=false;}
}
