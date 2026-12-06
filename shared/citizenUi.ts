export const citizenField = 'min-w-0 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900';
export const citizenButton = 'rounded-lg bg-emerald-800 px-4 py-2 font-semibold text-white disabled:opacity-50';
const dateFormat = new Intl.DateTimeFormat('ar-YE', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Aden',
});
export const citizenDate = (date: string) => dateFormat.format(new Date(date));

export async function citizenApi<T>(path: string, options: RequestInit = {}): Promise<T> {
  const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),options.body instanceof FormData?120000:45000);
  try{const response = await fetch(`/api/citizen${path}`, { ...options, signal:options.signal??controller.signal, cache: 'no-store' });
  if (response.status === 204) return undefined as T;
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload) throw new Error(payload?.error ?? 'تعذر إتمام العملية. حاول مرة أخرى.');
  return payload as T;
  }catch(error){if(error instanceof TypeError||controller.signal.aborted)throw new Error('تعذر الاتصال أو تأخر الرد. بيانات النموذج باقية؛ أعد المحاولة عند تحسن الاتصال، ولن تتكرر محاولة الإرسال نفسها.');throw error;}finally{clearTimeout(timeout);}
}
