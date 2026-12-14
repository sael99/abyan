import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MAX_BULLETIN_IMAGES, MAX_BULLETIN_IMAGE_BYTES, type Bulletin, type BulletinKind } from '../../shared/bulletins';

const empty = { kind: 'news' as BulletinKind, title: '', summary: '', body: '', issuer: '', deadline: '' };
const inputClass = 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm';
const imageButton = 'rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-emerald-900 focus-visible:ring-2 focus-visible:ring-emerald-700 disabled:opacity-40';

interface EditorImage {
  key: string;
  id?: string;
  alt: string;
  dataUrl?: string;
  mimeType?: string;
}

function readImage(file: File): Promise<EditorImage> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذر قراءة الصورة.'));
    reader.onload = () => resolve({ key: crypto.randomUUID(), alt: '', dataUrl: String(reader.result), mimeType: file.type });
    reader.readAsDataURL(file);
  });
}

function ImagePreview({ image, articleId, token }: { image: EditorImage; articleId?: string; token: string }) {
  const [savedUrl, setSavedUrl] = useState('');
  useEffect(() => {
    if (!articleId || !image.id) return;
    const controller = new AbortController();
    let url = '';
    fetch('/api/admin/bulletins/' + articleId + '/images/' + image.id, {
      headers: { Authorization: 'Bearer ' + token }, signal: controller.signal,
    }).then(response => {
      if (!response.ok) throw new Error('Image unavailable');
      return response.blob();
    }).then(blob => {
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(blob);
      setSavedUrl(url);
    }).catch(() => undefined);
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [articleId, image.id, token]);
  const src = image.dataUrl ?? savedUrl;
  return src ? <img src={src} alt={image.alt} className="h-24 w-32 rounded object-cover" /> : null;
}

export function BulletinAdminPage({ token }: { token: string }) {
  const [entries, setEntries] = useState<Bulletin[]>([]);
  const [selected, setSelected] = useState<Bulletin>();
  const [form, setForm] = useState(empty);
  const [images, setImages] = useState<EditorImage[]>([]);
  const [imageNotice, setImageNotice] = useState('');
  const imageList = useRef<HTMLOListElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const focusIndex = useRef<number | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function request(path = '', init?: RequestInit) {
    const response = await fetch('/api/admin/bulletins' + path, {
      ...init, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || 'تعذر تحميل محتوى البوابة.');
    return body;
  }

  async function refresh() {
    setBusy(true);
    setError('');
    try {
      const result = await request();
      setEntries(result.entries);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { void refresh(); }, [token]);

  useEffect(() => {
    const index = focusIndex.current;
    if (index === null) return;
    focusIndex.current = null;
    if (index < 0) fileInput.current?.focus();
    else imageList.current?.children.item(index)?.querySelector('input')?.focus();
  }, [images]);

  function moveImage(from: number, to: number) {
    if (busy || from === to || !images[from] || !images[to]) return;
    const next = [...images];
    next.splice(to, 0, ...next.splice(from, 1));
    focusIndex.current = to;
    setImages(next);
    setStatus('');
    setImageNotice(`انتقلت الصورة ${from + 1} إلى الموضع ${to + 1} من ${next.length}.` +
      (to === 0 ? ' أصبحت صورة الغلاف.' : from === 0 ? ' أصبحت الصورة الأولى غلاف المادة.' : ''));
  }

  function removeImage(index: number) {
    if (busy || !images[index]) return;
    const next = images.filter((_, position) => position !== index);
    focusIndex.current = Math.min(index, next.length - 1);
    setImages(next);
    setStatus('');
    setImageNotice(`أُزيلت الصورة ${index + 1}.` + (index === 0 && next.length ? ' أصبحت الصورة التالية غلاف المادة.' : ''));
  }

  function select(entry?: Bulletin) {
    setSelected(entry);
    setImageNotice('');
    setImages((entry?.draft.images ?? []).map(image => ({ ...image, key: image.id })));
    setForm(entry ? { ...empty, ...entry.draft, body: entry.draft.body.join('\n\n') } : empty);
    setError('');
    setStatus('');
  }

  function field(key: keyof typeof empty, value: string) {
    setForm(previous => ({ ...previous, [key]: value }));
  }

  async function addImages(files: File[]) {
    if (!files.length) return;
    setError('');
    if (images.length + files.length > MAX_BULLETIN_IMAGES ||
      files.some(file => !['image/jpeg', 'image/png'].includes(file.type) || file.size > MAX_BULLETIN_IMAGE_BYTES)) {
      setError('اختر حتى أربع صور JPEG أو PNG، بحجم لا يتجاوز 768 كيلوبايت للصورة.');
      return;
    }
    setBusy(true);
    try {
      const selectedFiles = await Promise.all(files.map(readImage));
      setImages(previous => [...previous, ...selectedFiles]);
      setImageNotice(`عدد الصور بعد الإضافة · ${images.length + selectedFiles.length}`);
      setStatus('');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function save(action: 'draft' | 'publish' | 'withdraw') {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const result = await request(selected ? '/' + selected.id : '', {
        method: selected ? 'PUT' : 'POST',
        body: JSON.stringify({
          action,
          revision: selected?.revision,
          draft: {
            ...form,
            body: form.body.split(/\n\s*\n/).map(paragraph => paragraph.trim()).filter(Boolean),
            images: images.map(image => image.id ? { id: image.id, alt: image.alt } : {
              alt: image.alt, mimeType: image.mimeType, base64: image.dataUrl?.split(',')[1],
            }),
          },
        }),
      });
      const entry: Bulletin = result.entry;
      setEntries(previous => [entry, ...previous.filter(item => item.id !== entry.id)]);
      select(entry);
      setStatus({ draft: 'تم حفظ المسودة.', publish: 'نُشرت المادة في البوابة.', withdraw: 'سُحبت المادة من النشر.' }[action]);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const button = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    void save(button?.value === 'publish' ? 'publish' : 'draft');
  }

  return (
    <section dir="rtl" className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">إدارة الأخبار والإعلانات</h1>
        <button type="button" disabled={busy} onClick={() => select()} className="rounded-lg bg-emerald-800 px-4 py-2 font-semibold text-white disabled:opacity-50">مادة جديدة</button>
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-900">{error}</p>}
      {status && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-emerald-900">{status}</p>}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(15rem,1fr)_minmax(0,2fr)]">
        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex justify-between gap-3">
            <h2 className="font-bold">المواد</h2>
            <button type="button" disabled={busy} onClick={refresh} className="text-sm text-emerald-800 underline">تحديث القائمة</button>
          </div>
          {entries.length ? (
            <ul className="space-y-2">
              {entries.map(item => <li key={item.id}>
                <button type="button" disabled={busy} onClick={() => select(item)} aria-pressed={selected?.id === item.id}
                  className="w-full rounded-lg border border-slate-200 p-3 text-start aria-pressed:border-emerald-700 aria-pressed:bg-emerald-50">
                  <span className="block break-words font-semibold">{item.draft.title}</span>
                  <span className="text-sm text-slate-600">{item.draft.kind === 'news' ? 'خبر' : 'إعلان'} · {item.published ? (item.published.revision === item.revision ? 'منشور' : 'منشور مع تعديلات غير منشورة') : 'مسودة'}</span>
                </button>
              </li>)}
            </ul>
          ) : <p className="text-sm text-slate-600">{busy ? 'جارٍ التحميل…' : 'لا توجد مواد محفوظة.'}</p>}
        </section>
        <form onSubmit={submit} className="rounded-xl border border-slate-200 bg-white p-5">
          <fieldset disabled={busy} className="space-y-4">
            <legend className="mb-3 font-bold">{selected ? 'تحرير المادة' : 'مادة جديدة'}</legend>
            <label className="block font-semibold">النوع<select className={inputClass} value={form.kind} onChange={event => field('kind', event.target.value)}><option value="news">خبر</option><option value="announcement">إعلان</option></select></label>
            <label className="block font-semibold">العنوان<input required maxLength={160} className={inputClass} value={form.title} onChange={event => field('title', event.target.value)} /></label>
            <label className="block font-semibold">الملخص<textarea required rows={2} maxLength={500} className={inputClass} value={form.summary} onChange={event => field('summary', event.target.value)} /></label>
            <label className="block font-semibold">النص<textarea required rows={8} maxLength={20000} className={inputClass} value={form.body} onChange={event => field('body', event.target.value)} /></label>
            {form.kind === 'announcement' && <div className="grid gap-4 sm:grid-cols-2">
              <label className="block font-semibold">الجهة المعلنة<input maxLength={150} className={inputClass} value={form.issuer} onChange={event => field('issuer', event.target.value)} /></label>
              <label className="block font-semibold">آخر موعد<input type="date" dir="ltr" className={inputClass} value={form.deadline} onChange={event => field('deadline', event.target.value)} /></label>
            </div>}
            <div className="space-y-3 rounded-lg border border-slate-200 p-4">
              <label className="block font-semibold">صور المادة
                <input ref={fileInput} type="file" multiple accept="image/jpeg,image/png" className={inputClass}
                  onChange={event => {
                    const files = Array.from(event.currentTarget.files ?? []);
                    event.currentTarget.value = '';
                    void addImages(files);
                  }} />
              </label>
              <p className="text-sm text-slate-600">حتى أربع صور JPEG أو PNG، بحد أقصى 768 كيلوبايت للصورة. تظهر الصورة الأولى في بطاقة المادة.</p>
              {images.length > 1 && <p id="bulletin-image-keys" className="text-sm text-slate-600">لتغيير ترتيب الصورة استخدم الأزرار أو اضغط <bdi dir="ltr">Alt + ↑</bdi> أو <bdi dir="ltr">Alt + ↓</bdi> داخل وصفها. احفظ المسودة أو انشر المادة لتثبيت الترتيب.</p>}
              <p role="status" aria-atomic="true" className="text-sm text-emerald-900">{imageNotice}</p>
              <ol ref={imageList} aria-label="ترتيب صور المادة" className="space-y-3">
              {images.map((image, index) => <li key={image.key} className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 p-3">
                <span className="w-full font-semibold text-emerald-900">{index === 0 ? 'صورة الغلاف' : 'الصورة ' + (index + 1)}</span>
                <ImagePreview image={image} articleId={selected?.id} token={token}/>
                <label className="min-w-40 flex-1 font-semibold">وصف الصورة {index + 1}
                  <input required maxLength={180} value={image.alt} className={inputClass}
                    aria-describedby={images.length > 1 ? 'bulletin-image-keys' : undefined}
                    aria-keyshortcuts={images.length > 1 ? 'Alt+ArrowUp Alt+ArrowDown' : undefined}
                    onKeyDown={event => {
                      if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
                        (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
                      event.preventDefault();
                      moveImage(index, index + (event.key === 'ArrowUp' ? -1 : 1));
                    }} onChange={event => {
                    const alt = event.target.value;
                    setImages(previous => previous.map(item => item.key === image.key ? { ...item, alt } : item));
                  }} />
                </label>
                <div className="flex w-full flex-wrap gap-2">
                  {images.length > 1 && <>
                    <button type="button" className={imageButton} disabled={index === 0}
                      aria-label={`تقديم الصورة ${index + 1} موضعًا`} onClick={() => moveImage(index, index - 1)}>تقديم</button>
                    <button type="button" className={imageButton} disabled={index === images.length - 1}
                      aria-label={`تأخير الصورة ${index + 1} موضعًا`} onClick={() => moveImage(index, index + 1)}>تأخير</button>
                    <button type="button" className={imageButton} disabled={index === 0}
                      aria-label={`تعيين الصورة ${index + 1} كغلاف`} onClick={() => moveImage(index, 0)}>تعيين كغلاف</button>
                  </>}
                  <button type="button" className="rounded px-3 py-2 text-sm font-semibold text-red-800 underline focus-visible:ring-2 focus-visible:ring-red-700"
                    aria-label={`إزالة الصورة ${index + 1}`} onClick={() => removeImage(index)}>إزالة الصورة</button>
                </div>
              </li>)}
              </ol>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button type="submit" value="draft" className="rounded-lg border border-emerald-800 px-4 py-2 font-semibold text-emerald-900">حفظ مسودة</button>
              <button type="submit" value="publish" className="rounded-lg bg-emerald-800 px-4 py-2 font-semibold text-white">نشر</button>
              {selected?.published && <button type="button" onClick={() => void save('withdraw')} className="rounded-lg border border-red-700 px-4 py-2 font-semibold text-red-800">سحب من النشر</button>}
            </div>
          </fieldset>
        </form>
      </div>
    </section>
  );
}
