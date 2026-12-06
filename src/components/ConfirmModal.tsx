import { ViewportDialog } from './ViewportDialog';
import { AlertTriangle, X } from 'lucide-react';
import React, { useState } from 'react';

interface ConfirmModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  variant?: 'danger' | 'primary' | 'warning';
  requiresNote?: boolean;
  notePlaceholder?: string;
  onConfirm: (note?: string) => void;
  onCancel: () => void;
  loading?: boolean;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  isOpen,
  title,
  message,
  confirmLabel,
  cancelLabel = 'إلغاء',
  variant = 'primary',
  requiresNote = false,
  notePlaceholder = 'اكتب ملاحظتك التوضيحية هنا...',
  onConfirm,
  onCancel,
  loading = false,
}) => {
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleConfirm = () => {
    if (requiresNote && !note.trim()) {
      setError('يرجى كتابة الملاحظة المطلوبة قبل المتابعة');
      return;
    }
    setError('');
    onConfirm(note);
  };

  const variantStyles = {
    primary: 'bg-emerald-700 hover:bg-emerald-800 text-white focus:ring-emerald-500',
    danger: 'bg-red-700 hover:bg-red-800 text-white focus:ring-red-500',
    warning: 'bg-amber-600 hover:bg-amber-700 text-white focus:ring-amber-500',
  };

  return (
    <ViewportDialog label={title} close={() => { if (!loading) onCancel(); }}>
      <div className="relative w-full max-w-lg bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden text-right">
        <div className="flex items-center justify-between p-4 border-b border-slate-100 bg-slate-50">
          <div className="flex items-center gap-2">
            <AlertTriangle className={`w-5 h-5 ${variant === 'danger' ? 'text-red-600' : 'text-amber-600'}`} />
            <h3 className="text-base font-bold text-slate-900">{title}</h3>
          </div>
          <button
            onClick={onCancel}
            disabled={loading}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-sm text-slate-700 leading-relaxed">{message}</p>

          {requiresNote && (
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-800">
                ملاحظات وتوجيهات المدير <span className="text-red-500">*</span>
              </label>
              <textarea
                value={note}
                onChange={(e) => {
                  setNote(e.target.value);
                  if (error) setError('');
                }}
                placeholder={notePlaceholder}
                rows={3}
                className="w-full text-sm rounded-lg border border-slate-300 p-2.5 focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600 outline-hidden transition"
                dir="rtl"
              />
              {error && <p className="text-xs text-red-600 font-medium">{error}</p>}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 p-4 bg-slate-50 border-t border-slate-100">
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={loading}
            className={`px-5 py-2 text-sm font-medium rounded-lg shadow-xs transition focus:outline-hidden focus:ring-2 focus:ring-offset-2 disabled:opacity-50 ${variantStyles[variant]}`}
          >
            {loading ? 'جاري المعالجة...' : confirmLabel}
          </button>
        </div>
      </div>
    </ViewportDialog>
  );
};
