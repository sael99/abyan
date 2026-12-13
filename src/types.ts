import type { CaseStep, CaseTemplate, PaperIntake, ReviewerOffice } from '../shared/cases';

export type OfficeCategory = 'governor' | 'executive' | 'directorate';

export type OfficeId = string;

export type UserRole = 'manager' | 'clerk' | 'reader';

export type LetterStatus = 'draft' | 'pending' | 'approved' | 'sent';

export type LetterPriority = 'normal' | 'urgent' | 'top_urgent';

export type ConfidentialityLevel = 'normal' | 'confidential' | 'top_secret';

export type DirectiveType = 'implement' | 'inform' | 'study' | 'archive';

export interface Directive {
  id: string;
  authorUid: string;
  authorName: string;
  targetDepartment: string;
  directiveType: DirectiveType;
  notes: string;
  createdAt: string;
}

export interface DigitalSignature {
  signedByName: string;
  signedByUid?: string;
  signedByEmail?: string;
  signedByRole?: string;
  signerTitle?: string;
  officeId?: OfficeId;
  signedAt: string;
  signatureHash: string;
  certificateSerial?: string;
  algorithm?: string;
  verificationUrl?: string;
}

export interface Office {
  isActive?: boolean;
  id: OfficeId;
  nameAr: string;
  code: string;
  category: OfficeCategory;
  city?: string;
  kind?: 'office' | 'branch';
  parentOfficeId?: string;
  districtId?: string;
  createdAt: string;
}

export interface AppUser {
  uid: string;
  email: string;
  displayName: string;
  officeId: OfficeId;
  role: UserRole;
  department?: string;
  canPublishBulletins?: boolean;
  canDelegatePublishing?: boolean;
  isActive: boolean;
  canApprove?: boolean;
  canManageAccounts?: boolean;
  isGovernor?: boolean;
  mustChangePassword?: boolean;
  createdAt?: string;
}

export interface Attachment {
  id: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  storagePath: string;
  uploadedByUid: string;
  uploadedByName: string;
  createdAt: string;
  sharedFromOpinion?: boolean;
}

export interface Letter {
  id: string;
  referenceNumber: string;
  title: string;
  body: string;
  authorUid: string;
  authorName: string;
  sourceOfficeId: OfficeId;
  originalDestinationOfficeId: OfficeId;
  status: LetterStatus;
  receivedOffices: OfficeId[];
  archivedOffices: OfficeId[];
  priority?: LetterPriority;
  confidentiality?: ConfidentialityLevel;
  dueDate?: string;
  isCircular?: boolean;
  directives?: Directive[];
  digitalSignature?: DigitalSignature;
  returnNote?: string;
  submittedAt?: string;
  approvedAt?: string;
  sentAt?: string;
  caseId?: string;
  caseStep?: CaseStep;
  caseTemplate?: CaseTemplate;
  caseReviewerOffice?: ReviewerOffice;
  paperIntake?: PaperIntake;
  createdAt: string;
  updatedAt: string;
}

export type AuditAction =
  | 'letter_created'
  | 'letter_updated'
  | 'letter_submitted'
  | 'letter_returned'
  | 'letter_approved'
  | 'letter_sent'
  | 'letter_received'
  | 'approval_delegated'
  | 'approval_delegation_revoked'
  | 'office_changed'
  | 'platform_settings_changed'
  | 'account_changed'
  | 'portal_bulletin_changed'
  | 'portal_content_changed'
  | 'archive_governance'
  | 'work_escalated'
  | 'case_closed'
  | 'case_archive_viewed'
  | 'archive_retention_updated'
  | 'case_acknowledged'
  | 'case_clarification_requested'
  | 'case_clarification_responded'
  | 'case_attachments_selected'
  | 'letter_forwarded'
  | 'letter_archived'
  | 'letter_unarchived'
  | 'directive_added'
  | 'circular_issued'
  | 'attachment_uploaded'
  | 'attachment_deleted'
  | 'attachment_downloaded';

export interface AuditEvent {
  id: string;
  officeId: OfficeId;
  performedByUid: string;
  performedByName: string;
  performedByRole: UserRole;
  action: AuditAction;
  letterId: string;
  letterReference?: string;
  timestamp: string;
  details?: string;
}

export interface AppNotification {
  id: string;
  officeId: OfficeId;
  title: string;
  message: string;
  citizenReference?: string;
  letterId: string;
  letterReference: string;
  type: 'incoming' | 'directive' | 'status' | 'urgent';
  isRead: boolean;
  createdAt: string;
}

export interface AnalyticsSummary {
  totalLetters: number;
  inboxCount: number;
  outboxCount: number;
  archivedCount: number;
  urgentCount: number;
  completedRate: number;
  officeBreakdown: { officeId: OfficeId; name: string; count: number }[];
  statusBreakdown: { status: LetterStatus; count: number }[];
}

export interface FirebaseStatusInfo {
  isConfigured: boolean;
  projectId: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
  authConfigured: boolean;
  firestoreConfigured: boolean;
  storageConfigured: boolean;
  usingEmulators: boolean;
  isCloudConnected?: boolean;
  messageAr: string;
}
