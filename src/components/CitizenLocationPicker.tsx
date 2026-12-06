import { useEffect, useRef, useState } from 'react';
import type { CitizenLocation } from '../../shared/citizen';
import { validateCitizenLocation } from '../../shared/citizenLocation';
import { citizenButton } from '../../shared/citizenUi';
export function CitizenLocationPicker({value,onChange,onBusy,disabled}:{value?:CitizenLocation;onChange:(value:CitizenLocation|undefined)=>void;onBusy:(busy:boolean)=>void;disabled:boolean}) {
  const [loading,setLoading]=useState(false),[error,setError]=useState('');
  const sequence=useRef(0);
  useEffect(()=>()=>{sequence.current++;onBusy(false);},[onBusy]);
  function remove(){sequence.current++;setLoading(false);onBusy(false);onChange(undefined);setError('');}
  function locate(){
    setError('');
    if(!window.isSecureContext){setError('تحديد الموقع يحتاج اتصالاً آمناً HTTPS. يمكنك إرسال الطلب دون موقع.');return;}
    if(!navigator.geolocation){setError('المتصفح لا يدعم تحديد الموقع. يمكنك إرسال الطلب دون موقع.');return;}
    const current=++sequence.current;setLoading(true);onBusy(true);
    const finish=()=>{setLoading(false);onBusy(false);};
    navigator.geolocation.getCurrentPosition(position=>{
      if(current!==sequence.current)return;finish();
      const result=validateCitizenLocation({latitude:position.coords.latitude,longitude:position.coords.longitude,accuracy:position.coords.accuracy});
      if(result)onChange(result);else setError('تعذّر الحصول على إحداثيات صالحة. حاول مرة أخرى أو تابع دون موقع.');
    },failure=>{
      if(current!==sequence.current)return;finish();
      setError(failure.code===1?'لم تسمح بمشاركة الموقع. يمكنك تفعيل الإذن من المتصفح والمحاولة مجدداً، أو إرسال الطلب دون موقع.':failure.code===3?'انتهت مهلة تحديد الموقع. حاول مرة أخرى أو أرسل الطلب دون موقع.':'تعذّر تحديد الموقع حالياً. تأكد من تشغيل خدمة الموقع، أو أرسل الطلب دون موقع.');
    },{enableHighAccuracy:true,timeout:15000,maximumAge:0});
  }
  return <fieldset disabled={disabled} className="space-y-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4">
    <legend className="px-1 font-semibold">موقع مقدم الطلب (اختياري)</legend>
    <p className="text-sm">سيطلب المتصفح إذنك للحصول على موقعك الحالي مرة واحدة. يُرسل الموقع فقط عند إرسال الطلب، ويطلع عليه الموظفون المخولون بمعالجته. لا تستخدمه كموقع للواقعة إن كنت في مكان آخر.</p>
    <div className="flex flex-wrap gap-3"><button type="button" onClick={locate} disabled={loading} className={citizenButton}>{loading?'جارٍ تحديد الموقع…':value?'تحديث موقعي الحالي':'استخدام موقعي الحالي'}</button>{(value||loading)&&<button type="button" onClick={remove} className="text-sm font-semibold text-red-800 underline">{loading?'إلغاء تحديد الموقع':'إزالة الموقع'}</button>}</div>
    <div role="status" aria-live="polite">{value&&<div className="text-sm"><p>تم تحديد الموقع وسيُرفق عند الإرسال.</p><p dir="ltr">{value.latitude.toFixed(6)}, {value.longitude.toFixed(6)}</p><p>الدقة التقريبية: {Math.ceil(value.accuracy)} متر{value.accuracy>1000?' — الدقة منخفضة؛ يمكنك إعادة المحاولة أو إزالة الموقع.':''}</p></div>}{error&&<p className="text-sm text-red-800">{error}</p>}</div>
  </fieldset>;
}
