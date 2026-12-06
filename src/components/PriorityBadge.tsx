import { AlertCircle, AlertTriangle, Clock } from 'lucide-react';
import React from 'react';
import { LetterPriority } from '../types';

interface PriorityBadgeProps {
  priority?: LetterPriority;
}

export const PriorityBadge: React.FC<PriorityBadgeProps> = ({ priority = 'normal' }) => {
  switch (priority) {
    case 'top_urgent':
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-xs font-bold bg-rose-600 text-white animate-pulse">
          <AlertCircle className="w-3.5 h-3.5" />
          <span>عاجل وهام جداً</span>
        </span>
      );
    case 'urgent':
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-xs font-semibold bg-amber-500 text-slate-950">
          <AlertTriangle className="w-3.5 h-3.5 text-slate-950" />
          <span>عاجل</span>
        </span>
      );
    case 'normal':
    default:
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs text-slate-600 bg-slate-100 border border-slate-200">
          <Clock className="w-3 h-3 text-slate-400" />
          <span>أولوية عادية</span>
        </span>
      );
  }
};
