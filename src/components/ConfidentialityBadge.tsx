import { Eye, Lock, ShieldAlert } from 'lucide-react';
import React from 'react';
import { ConfidentialityLevel } from '../types';

interface ConfidentialityBadgeProps {
  level?: ConfidentialityLevel;
}

export const ConfidentialityBadge: React.FC<ConfidentialityBadgeProps> = ({ level = 'normal' }) => {
  switch (level) {
    case 'top_secret':
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-xs font-bold bg-red-950 text-red-200 border border-red-800">
          <ShieldAlert className="w-3.5 h-3.5 text-red-400" />
          <span>سري للغاية ومكتوم</span>
        </span>
      );
    case 'confidential':
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-xs font-semibold bg-purple-100 text-purple-900 border border-purple-300">
          <Lock className="w-3.5 h-3.5 text-purple-700" />
          <span>سري وخاص</span>
        </span>
      );
    case 'normal':
    default:
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs text-slate-600 bg-slate-100 border border-slate-200">
          <Eye className="w-3 h-3 text-slate-400" />
          <span>مراسلة عادية</span>
        </span>
      );
  }
};
