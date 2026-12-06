import { AlertTriangle, CheckCircle2, Clock, Info, ShieldCheck } from 'lucide-react';
import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';

export const ServiceStatusAlert: React.FC = () => {
  const { statusInfo } = useAuth();
  const [expanded, setExpanded] = useState(false);

  if (!statusInfo) return null;

  return (
    <div className="bg-slate-900 text-slate-200 text-xs py-2 px-4 border-b border-slate-800">
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {statusInfo.isCloudConnected ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0" />
          )}
          <span className="font-semibold text-white">منصة أبين للمراسلات الحكومية:</span>
          <span>
            المشروع: <code className="bg-slate-800 px-1.5 py-0.5 rounded text-amber-300 font-mono text-[11px]">{statusInfo.projectId}</code>
          </span>
          <span className="hidden md:inline text-slate-500">|</span>
          <span className={`hidden md:inline ${statusInfo.isCloudConnected ? 'text-emerald-300' : 'text-amber-300'}`}>
            {statusInfo.isCloudConnected ? (statusInfo.firestoreDatabaseId === 'PostgreSQL' ? 'متصل بقاعدة PostgreSQL' : 'متصل بسحابة Firebase') : 'وضع التشغيل المحلي الآمن (Isolated Storage)'}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 text-slate-300">
            <Clock className="w-3.5 h-3.5 text-slate-400" />
            <span>توقيت اليمن (Asia/Aden - UTC+3)</span>
          </div>
          <button
            onClick={() => setExpanded(!expanded)}
            className="text-slate-400 hover:text-white underline cursor-pointer text-[11px]"
          >
            {expanded ? 'إخفاء الإيضاح' : 'حالة الخدمات والتخزين'}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="max-w-7xl mx-auto mt-2 pt-2 border-t border-slate-800 text-[11px] text-slate-300 space-y-2 animate-in fade-in">
          <div className="flex items-start gap-2">
            <Info className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              {statusInfo.messageAr}
            </p>
          </div>
          <div className="flex items-center gap-4 text-[10px] text-slate-400 pr-6">
            <span>قاعدة البيانات: <strong className="text-slate-200 font-mono">{statusInfo.firestoreDatabaseId}</strong></span>
            <span>حاوية المرفقات: <strong className="text-slate-200 font-mono">{statusInfo.storageBucket}</strong></span>
            <span>قواعد الأمان: <strong className="text-emerald-400">Zero-Trust مفعلة</strong></span>
          </div>
        </div>
      )}
    </div>
  );
};
