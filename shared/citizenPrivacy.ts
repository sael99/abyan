/** Deterministic assistance, not a guarantee of automatic entity recognition. */
export function redactCitizenText(text:string,terms:string[]=[]){
 let result=text.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,'[بريد محجوب]')
  .replace(/(?:\+?[0-9٠-٩۰-۹][\s()-]?){7,}/g,'[رقم محجوب]')
  .replace(/((?:الاسم|اسمي|اسم مقدم الشكوى)\s*[:：]\s*)[^\n،,؛;]+/g,'$1[اسم محجوب]');
 for(const term of [...terms].sort((a,b)=>b.length-a.length))if(term.trim())result=result.split(term.trim()).join('[بيان محجوب]');
 return result;
}
export function privacyTerms(value:unknown):string[]{
 if(value===undefined||value==='')return [];
 if(typeof value!=='string'||value.length>1000)throw Error('أدخل بيانات الحجب في حدود 1000 حرف.');
 const terms=[...new Set(value.split(/[\n،,]/).map(t=>t.trim()).filter(Boolean))];
 if(terms.length>30||terms.some(t=>t.length<2||t.length>100))throw Error('أدخل حتى 30 اسماً أو عبارة، بين 2 و100 حرف للعبارة.');return terms;
}
