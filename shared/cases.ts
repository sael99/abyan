export type CaseStep = 'request' | 'consultation' | 'opinion' | 'final_reply';
export type CaseStatus = 'awaiting_governor' | 'awaiting_finance' | 'awaiting_final_reply' | 'closed';

export const caseTemplates = {
  financial_opinion: { label: 'طلب إفادة مالية', reviewers: ['governor_finance'], stageDays: 3 },
  plan_approval: { label: 'طلب اعتماد خطة', reviewers: ['governor_finance', 'planning'], stageDays: 5 },
  implementation_followup: { label: 'متابعة تنفيذ توجيه', reviewers: ['planning'], stageDays: 5 },
} as const;

export type CaseTemplate = keyof typeof caseTemplates;
export type ReviewerOffice = typeof caseTemplates[CaseTemplate]['reviewers'][number];

export const reviewerNames: Record<ReviewerOffice, string> = {
  governor_finance: 'المالية الداخلية لمكتب المحافظ',
  planning: 'مكتب التخطيط',
};

export const caseStatusLabels: Record<CaseStatus, string> = {
  awaiting_governor: 'بانتظار إجراء مكتب المحافظ',
  awaiting_finance: 'بانتظار الإفادات',
  awaiting_final_reply: 'بانتظار الرد النهائي من مكتب المحافظ',
  closed: 'مغلقة',
};

export interface DraftOption {
  step: Exclude<CaseStep, 'request'>;
  reviewerOffice?: ReviewerOffice;
  attachments: { id: string; fileName: string }[];
}

export interface CaseView {
  referenceNumber: string;
  template: CaseTemplate;
  status: CaseStatus;
  closedAt?: string;
  acknowledgedAt?: string;
  canAcknowledge?: boolean;
  archiveVersions?: ArchiveVersion[];
  corrections?: ArchiveCorrection[];
  canCorrect?: boolean;
  retention?: RetentionReview;
  deadline?: string;
  clarification?: { request: string; requestedAt: string; response?: string; respondedAt?: string; attachment?: { id: string; fileName: string } };
  clarificationHistory?: NonNullable<CaseView['clarification']>[];
  canRequestClarification?: boolean;
  canRespondToClarification?: boolean;
  letters: { id: string; referenceNumber: string; step: CaseStep; reviewerOffice?: ReviewerOffice }[];
  nextDraft?: DraftOption;
  draftOptions?: DraftOption[];
  editableSelection?: { id: string; fileName: string }[];
}

export interface PaperIntake {
  sender: string;
  reference: string;
  receivedOn: string;
}

export interface WorkItem {
  letterId: string;
  referenceNumber: string;
  title: string;
  action: 'submit' | 'approve' | 'send' | 'consultation' | 'opinion' | 'final_reply' | 'clarification' | 'acknowledge';
  deadline?: string;
  reviewerOffice?: ReviewerOffice;
  assignee?: string;
  monitorOnly?: boolean;
  receivedAt?: string;
  blockedReason?: string;
  escalatedAt?: string;
}

export interface ArchivedCase {
  id: string;
  referenceNumber: string;
  template: CaseTemplate | 'paper_intake';
  paperIntake?: PaperIntake;
  retentionReviewAt?: string;
  ocrMatch?: { documentId: string; fileName: string; snippet: string };
  title: string;
  officeId: string;
  confidentiality: string;
  closedAt: string;
  openedAt?: string;
  acknowledgedAt?: string;
  stages?: { status: CaseStatus; startedAt: string; completedAt: string; deadline?: string }[];
  clarificationCount?: number;
  documents: { id: string; referenceNumber: string; title: string; step: CaseStep }[];
}


export interface ArchiveVersion {
  id: string;
  revision: string;
  sha256: string;
  approvedAt: string;
  sentAt: string;
  attachments: { id: string; fileName: string; sha256: string }[];
}
export interface ArchiveCorrection { id: string; documentId: string; at: string; reason: string; text: string }
export interface RetentionReview {
  hold?: { reason: string; at: string };
  recommendation?: { action: 'extend' | 'dispose'; reason: string; days?: number; uid: string };
  decision?: { action: 'extend' | 'dispose'; at: string; reason: string; reviewAt?: string };
}

export const financialServiceCard = {
  owner: 'مكتب المحافظ',
  stages: [
    { office: 'مكتب الصحة', task: 'إعداد الطلب وإرساله', approver: 'مدير الصحة', days: 3 },
    { office: 'مكتب المحافظ', task: 'طلب الإفادة', approver: 'مدير مكتب المحافظ', days: 3 },
    { office: 'المالية الداخلية لمكتب المحافظ', task: 'إعداد الإفادة', approver: 'مدير المالية الداخلية', days: 3 },
    { office: 'مكتب المحافظ', task: 'إرسال الرد وإغلاق المعاملة', approver: 'مدير مكتب المحافظ', days: 3 },
  ],
} as const;
