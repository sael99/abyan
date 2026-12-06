import {
  Building2,
  Compass,
  FileText,
  HeartPulse,
  Landmark,
  MapPin,
  ShieldAlert,
  Sprout,
  Wrench,
} from 'lucide-react';
import React, { useContext } from 'react';
import { OfficesContext } from '../context/OfficesContext';
import { OfficeId } from '../types';

interface OfficeBadgeProps {
  officeId: OfficeId;
  variant?: 'full' | 'short';
}

export const OfficeBadge: React.FC<OfficeBadgeProps> = ({ officeId, variant = 'full' }) => {
  const offices = useContext(OfficesContext);
  const configs: Record<
    OfficeId,
    { name: string; short: string; bg: string; text: string; border: string; icon: React.ReactNode }
  > = {
    // ديوان المحافظة
    governor_office: {
      name: 'ديوان عام محافظة أبين (مكتب المحافظ)',
      short: 'ديوان المحافظة',
      bg: 'bg-amber-50',
      text: 'text-amber-900',
      border: 'border-amber-300',
      icon: <FileText className="w-3.5 h-3.5 text-amber-700" />,
    },
    governor_finance: {
      name: 'المالية الداخلية لمكتب المحافظ',
      short: 'مالية مكتب المحافظ',
      bg: 'bg-amber-50',
      text: 'text-amber-900',
      border: 'border-amber-300',
      icon: <Landmark className="w-3.5 h-3.5 text-amber-700" />,
    },
    // المكاتب التنفيذية والسيادية
    education: {
      name: 'مكتب التربية والتعليم بمحافظة أبين',
      short: 'التربية والتعليم',
      bg: 'bg-emerald-50',
      text: 'text-emerald-900',
      border: 'border-emerald-200',
      icon: <Building2 className="w-3.5 h-3.5 text-emerald-700" />,
    },
    health: {
      name: 'مكتب الصحة العامة والسكان بمحافظة أبين',
      short: 'الصحة العامة',
      bg: 'bg-rose-50',
      text: 'text-rose-900',
      border: 'border-rose-200',
      icon: <HeartPulse className="w-3.5 h-3.5 text-rose-700" />,
    },
    finance: {
      name: 'مكتب المالية بمحافظة أبين',
      short: 'مالية محافظة أبين',
      bg: 'bg-indigo-50',
      text: 'text-indigo-900',
      border: 'border-indigo-200',
      icon: <Landmark className="w-3.5 h-3.5 text-indigo-700" />,
    },
    public_works: {
      name: 'مكتب الأشغال العامة والطرق',
      short: 'الأشغال العامة',
      bg: 'bg-orange-50',
      text: 'text-orange-900',
      border: 'border-orange-200',
      icon: <Wrench className="w-3.5 h-3.5 text-orange-700" />,
    },
    agriculture: {
      name: 'مكتب الزراعة والري بمحافظة أبين',
      short: 'الزراعة والري',
      bg: 'bg-lime-50',
      text: 'text-lime-900',
      border: 'border-lime-200',
      icon: <Sprout className="w-3.5 h-3.5 text-lime-700" />,
    },
    planning: {
      name: 'مكتب التخطيط والتعاون الدولي',
      short: 'التخطيط والتعاون',
      bg: 'bg-teal-50',
      text: 'text-teal-900',
      border: 'border-teal-200',
      icon: <Compass className="w-3.5 h-3.5 text-teal-700" />,
    },
    security: {
      name: 'إدارة أمن وشرطة محافظة أبين',
      short: 'الأمن والشرطة',
      bg: 'bg-slate-100',
      text: 'text-slate-900',
      border: 'border-slate-300',
      icon: <ShieldAlert className="w-3.5 h-3.5 text-slate-700" />,
    },
    // إدارات المديريات الـ 11
    dir_zingibar: {
      name: 'السلطة المحلية بمديرية زنجبار',
      short: 'مديرية زنجبار',
      bg: 'bg-sky-50',
      text: 'text-sky-900',
      border: 'border-sky-200',
      icon: <MapPin className="w-3.5 h-3.5 text-sky-700" />,
    },
    dir_khanfar: {
      name: 'السلطة المحلية بمديرية خنفر (جعار)',
      short: 'مديرية خنفر',
      bg: 'bg-sky-50',
      text: 'text-sky-900',
      border: 'border-sky-200',
      icon: <MapPin className="w-3.5 h-3.5 text-sky-700" />,
    },
    dir_lawdar: {
      name: 'السلطة المحلية بمديرية لودر',
      short: 'مديرية لودر',
      bg: 'bg-sky-50',
      text: 'text-sky-900',
      border: 'border-sky-200',
      icon: <MapPin className="w-3.5 h-3.5 text-sky-700" />,
    },
    dir_rassad: {
      name: 'السلطة المحلية بمديرية رصد (يافع)',
      short: 'مديرية رصد',
      bg: 'bg-cyan-50',
      text: 'text-cyan-900',
      border: 'border-cyan-200',
      icon: <MapPin className="w-3.5 h-3.5 text-cyan-700" />,
    },
    dir_mudiyah: {
      name: 'السلطة المحلية بمديرية مودية',
      short: 'مديرية مودية',
      bg: 'bg-sky-50',
      text: 'text-sky-900',
      border: 'border-sky-200',
      icon: <MapPin className="w-3.5 h-3.5 text-sky-700" />,
    },
    dir_ahwar: {
      name: 'السلطة المحلية بمديرية أحور',
      short: 'مديرية أحور',
      bg: 'bg-sky-50',
      text: 'text-sky-900',
      border: 'border-sky-200',
      icon: <MapPin className="w-3.5 h-3.5 text-sky-700" />,
    },
    dir_alwadi: {
      name: 'السلطة المحلية بمديرية الوضيع',
      short: 'مديرية الوضيع',
      bg: 'bg-sky-50',
      text: 'text-sky-900',
      border: 'border-sky-200',
      icon: <MapPin className="w-3.5 h-3.5 text-sky-700" />,
    },
    dir_mafhad: {
      name: 'السلطة المحلية بمديرية المحفد',
      short: 'مديرية المحفد',
      bg: 'bg-sky-50',
      text: 'text-sky-900',
      border: 'border-sky-200',
      icon: <MapPin className="w-3.5 h-3.5 text-sky-700" />,
    },
    dir_sarar: {
      name: 'السلطة المحلية بمديرية سرار (يافع)',
      short: 'مديرية سرار',
      bg: 'bg-cyan-50',
      text: 'text-cyan-900',
      border: 'border-cyan-200',
      icon: <MapPin className="w-3.5 h-3.5 text-cyan-700" />,
    },
    dir_sibah: {
      name: 'السلطة المحلية بمديرية سباح (يافع)',
      short: 'مديرية سباح',
      bg: 'bg-cyan-50',
      text: 'text-cyan-900',
      border: 'border-cyan-200',
      icon: <MapPin className="w-3.5 h-3.5 text-cyan-700" />,
    },
    dir_jayshan: {
      name: 'السلطة المحلية بمديرية جيشان',
      short: 'مديرية جيشان',
      bg: 'bg-sky-50',
      text: 'text-sky-900',
      border: 'border-sky-200',
      icon: <MapPin className="w-3.5 h-3.5 text-sky-700" />,
    },
  };

  const config = configs[officeId] || {
    name: officeId,
    short: officeId,
    bg: 'bg-slate-50',
    text: 'text-slate-800',
    border: 'border-slate-200',
    icon: <Building2 className="w-3.5 h-3.5 text-slate-600" />,
  };

  const registered = offices.find(office => office.id === officeId);
  if (registered) { config.name = registered.nameAr; config.short = registered.nameAr; }
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded border text-xs font-semibold ${config.bg} ${config.text} ${config.border}`}
    >
      {config.icon}
      <span>{variant === 'full' ? config.name : config.short}</span>
    </span>
  );
};
