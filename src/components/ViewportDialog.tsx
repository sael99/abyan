import { useEffect, useRef, type ReactNode } from 'react';
import './verification-dialog.css';

export function ViewportDialog({ label, close, children }: { label: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return <dialog ref={ref} dir="rtl" aria-label={label} className="viewport-dialog fixed"
    onCancel={event => { event.preventDefault(); close(); }}>{children}</dialog>;
}
