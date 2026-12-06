import React from 'react';
import { LetterStatus } from '../types';

interface StatusBadgeProps {
  status: LetterStatus;
  size?: 'sm' | 'md' | 'lg';
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, size = 'md' }) => {
  const configs: Record<LetterStatus, { text: string; bg: string; textCol: string; border: string; dot: string }> = {
    draft: {
      text: 'مسودة',
      bg: 'bg-slate-100',
      textCol: 'text-slate-800',
      border: 'border-slate-300',
      dot: 'bg-slate-400',
    },
    pending: {
      text: 'قيد الاعتماد',
      bg: 'bg-amber-50',
      textCol: 'text-amber-800',
      border: 'border-amber-300',
      dot: 'bg-amber-500 animate-pulse',
    },
    approved: {
      text: 'معتمد',
      bg: 'bg-emerald-50',
      textCol: 'text-emerald-800',
      border: 'border-emerald-300',
      dot: 'bg-emerald-600',
    },
    sent: {
      text: 'مرسل رسمياً',
      bg: 'bg-blue-50',
      textCol: 'text-blue-800',
      border: 'border-blue-300',
      dot: 'bg-blue-600',
    },
  };

  const config = configs[status] || configs.draft;
  const sizeClasses = {
    sm: 'text-xs px-2 py-0.5',
    md: 'text-sm px-2.5 py-1',
    lg: 'text-base px-3.5 py-1.5 font-semibold',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border font-medium ${config.bg} ${config.textCol} ${config.border} ${sizeClasses[size]}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${config.dot}`}></span>
      <span>{config.text}</span>
    </span>
  );
};
