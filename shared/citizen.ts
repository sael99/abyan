export const citizenCategories = {general:'عام', service_delay:'تأخر خدمة أو معاملة', sanitation:'نظافة ومخلفات', water:'مياه', roads:'طرق وبنية تحتية', education:'تعليم', health:'صحة', conduct:'سلوك موظف أو جهة'} as const;
export const proposalStates = {evaluation:'قيد التقييم', study:'يحتاج دراسة', pilot:'معتمد للتجربة', implementing:'جارٍ التنفيذ', implemented:'منفذ', rejected:'غير معتمد'} as const;
export type ProposalState=keyof typeof proposalStates;
export const citizenKinds = { complaint: 'شكوى', suggestion: 'مقترح', report: 'بلاغ خدمي' } as const;
export const citizenStatuses = {
  received: 'تم الاستلام',
  processing: 'قيد المعالجة',
  awaiting_citizen: 'بانتظار استكمال البيانات',
  answered: 'تم الرد — بانتظار تأكيد الحل',
  closed: 'مغلق',
} as const;
export const citizenActions = {
  proposal: 'تحديث قرار المقترح',
  task_update: 'تحديث مهمة التنفيذ',
  start: 'بدء المعالجة',
  refer: 'إحالة إلى مكتب',
  advise: 'رفع الإفادة',
  return: 'طلب استكمال الإفادة',
  request_citizen: 'طلب بيانات من المواطن',
  citizen_supplement: 'استكمال من المواطن',
  close: 'نشر الرد للمواطن',
  assign: 'تعيين المسؤول والبديل',
  note: 'تسجيل سبب التأخير أو ملاحظة داخلية',
  confirm: 'تأكيد الحل',
  reopen: 'إعادة فتح الطلب',
  auto_close: 'إغلاق دون تأكيد المواطن',
  file_added: 'إضافة مرفق',
  warning: 'تنبيه قرب انتهاء المهلة',
  escalate: 'تصعيد التأخير',
} as const;

export type CitizenKind = keyof typeof citizenKinds;
export type CitizenStatus = keyof typeof citizenStatuses;
export type CitizenAction = keyof typeof citizenActions;
export type CitizenStage = 'received' | 'direct' | 'referred' | 'advised' | 'returned' | 'answered' | 'closed';

export interface CitizenFile { id:string; name:string; mimeType:string; size:number; source:'citizen'|'staff'; public:boolean }
export interface CitizenTimeline { at:string; label:string }
export interface CitizenPolicy { processingByCategory?:Partial<Record<keyof typeof citizenCategories,number>>; basis?:'trial'|'approved'; approvalReference?:string; approvedBy?:string; approvedAt?:string; processingByKind?:Partial<Record<CitizenKind,number>>; processingDays:number; confirmationDays:number; warningHours:number }
export interface CitizenTracking { policyBasis?:'trial'|'approved'; smsConsent?:boolean;
  proposalState?:ProposalState;
  proposalUpdate?:string;
  taskSummary?:{officeName:string;dueAt:string;status:string};
  timeline?: CitizenTimeline[];
  officeName?:string;
  nextStep?:string;
  deadline?:string;
  confirmationDeadline?:string;
  closureReason?:'confirmed'|'no_response'|'legacy'|'decision';
  files?:CitizenFile[];
  canConfirm?:boolean;
  canReopen?:boolean;
  reference: string;
  status: CitizenStatus;
  createdAt: string;
  reply: string | null;
  updatedAt?: string;
  supplementRequest?: string;
}

export interface CitizenEvent {
  action: CitizenAction;
  at: string;
  actorId: string;
  actorName: string;
  officeId: string;
  targetOfficeId?: string;
  text: string;
}

export interface CitizenLocation { latitude: number; longitude: number; accuracy: number }

export interface CitizenRequest extends CitizenTracking {
  redactionTerms?:string[];
  sensitive?:boolean;
  complainedOfficeId?:string;
  category?:keyof typeof citizenCategories;
  firstPublicResponseAt?:string;
  citizenRating?:number;
  proposalTask?:{id:string;officeId:string;officeName:string;ownerUid:string;ownerName:string;dueAt:string;status:'open'|'working'|'done';note:string;updatedAt:string};
  location?: CitizenLocation;
  workflowVersion?:number;
  districtId?:string;
  suggestedOfficeId?:string;
  assigneeUid?:string;
  assigneeName?:string;
  backupUid?:string;
  backupName?:string;
  firstResponseAt?:string;
  answeredAt?:string;
  closedAt?:string;
  reopenCount?:number;
  escalationLevel?:number;
  warningAt?:string;
  escalatedAt?:string;
  kind: CitizenKind;
  subject: string;
  details: string;
  stage: CitizenStage;
  assignedOfficeId: string | null;
  revision: number;
  supplementResponse?: string;
}
