import React, { type FormEvent, type ReactNode, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';

export function useResource<T>(loader: () => Promise<T>, deps: readonly unknown[]) {
  const [result, setResult] = useState<T>();
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    setError('');
    setResult(undefined);
    loader().then(data => { if (active) setResult(data); }, error => { if (active) setError(error.message); });
    return () => { active = false; };
  }, [...deps, revision]);
  return { result, error, refresh: () => setRevision(value => value + 1) };
}
export function Notice({ error }: { error: string }) {
  return error ? <p className="error" role="alert">{error}</p> : null;
}
export function Pending({ error, retry }: { error: string; retry: () => void }) {
  return error ? <><Notice error={error} /><button className="ghost" onClick={retry}><RefreshCw size={15} /> إعادة المحاولة</button></>
    : <p className="empty" role="status">جارٍ التحميل…</p>;
}
export function Form({ children, submit, label, className }: {
  children?: ReactNode; submit: (data: FormData) => Promise<void>; label: string; className?: string;
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function handle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setError('');
    setBusy(true);
    try { await submit(new FormData(form)); }
    catch (error) { setError(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  return <form className={className} onSubmit={handle}>
    <fieldset disabled={busy}>{children}<Notice error={error} /><button type="submit">{busy ? 'جارٍ الحفظ…' : label}</button></fieldset>
  </form>;
}
export function value(data: FormData, id: string) { return String(data.get(id) ?? ''); }

