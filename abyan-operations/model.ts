export const rooms: Record<string, string> = {
  north: 'إدارة أمن أبين',
  south: 'الشرطة',
  'state-security': 'أمن الدولة',
  'national-security': 'قوات الأمن الوطني',
  'special-security': 'قوات الأمن الخاص',
  'rescue-police': 'قوات النجدة',
  'abyan-axis': 'محور أبين العسكري',
  joint: 'غرفة العمليات المشتركة',
};

export type Room = string;
export type Unit = { id: string; name: string; parent: Room; kind: 'department' | 'brigade' | 'unit' };

export function scopeLabels(units: Unit[]) {
  const labels = { ...rooms };
  for (const unit of units) labels[unit.id] = (labels[unit.parent] ?? unit.parent) + ' / ' + unit.name;
  return labels;
}

export type Role = 'admin' | 'officer' | 'supervisor' | 'coordinator' | 'reviewer' | 'approver';
export const roles: Record<Role, string> = {
  officer: 'موظف العمليات', supervisor: 'مشرف الغرفة', coordinator: 'منسق الغرفة المشتركة',
  reviewer: 'مراجع التصاريح', approver: 'معتمد التصاريح',
  admin: 'مدير النظام',
};

export type Account = { id: string; name: string; room: Room; role: Role };
export type Event = { at: string; by: string; text: string };
export type Attachment = { id: string; name: string; text: string };
export const statuses = {
  registered: 'مسجل', assigned: 'مسند', referred: 'محال',
  supplements: 'بانتظار الاستكمال', processing: 'قيد المعالجة', closed: 'مغلق',
} as const;
export const actions = {
  assign: 'إسناد البلاغ', refer: 'إحالة للغرفة المشتركة', request: 'طلب استكمال',
  respond: 'إرسال الاستكمال', close: 'إغلاق البلاغ', reopen: 'إعادة فتح البلاغ', edit: 'تعديل البلاغ',
} as const;
export type Action = keyof typeof actions;
export type Incident = {
  id: string; ref: string; owner: Room; title: string; detail: string;
  district: string; status: keyof typeof statuses; version: number;
  createdAt: string; updatedAt: string; due: string; assignedTo?: string;
  attachments: Attachment[]; history: Event[]; internalHistory: Event[];
  referral?: { summary: string; attachmentIds: string[] };
};
export type IncidentView = Omit<Incident, 'attachments' | 'referral' | 'internalHistory'> & {
  attachments: Pick<Attachment, 'id' | 'name'>[]; allowed: Action[]; shared: boolean;
};
export type Circular = {
  id: string; owner: Room; versions: {
    version: number; title: string; body: string; rooms: Room[];
    state: 'draft' | 'review' | 'approved' | 'published'; acknowledged: Record<string, string>;
    assignments?: AssignmentPlan[];
    approval?: Event & { actorId: string; delegationId?: string };
  }[];
};
export type AssignmentPlan = { room: Room; assignee: string; due: string; instruction: string };
export type Assignment = AssignmentPlan & {
  id: string; issuer: Room; title: string; assigneeName: string;
  circularId: string; circularVersion: number;
  state: 'open' | 'submitted' | 'returned' | 'closed';
  evidence?: string; reviewNote?: string;
  history: (Event & { actorId: string; delegationId?: string; evidence?: string; note?: string })[];
};
export type Permit = {
  id: string; ref: string; owner: Room; subject: string; reason?: string; expires: string;
  state: 'submitted' | 'supplements' | 'reviewed' | 'issued' | 'rejected' | 'revoked'; token: string;
  reviewer?: string; history: Event[];
};
export type Verification = { status: 'ساري' | 'ملغى' | 'منتهي'; expires: string };
export type Handover = {
  id: string; by: string; to: string; sender: string; room: Room; note: string;
  items: { ref: string; due: string }[];
  assignments?: Pick<Assignment, 'id' | 'title' | 'due' | 'assigneeName' | 'state'>[];
  at: string; acceptedAt?: string;
  responses?: Record<string, import('./administration-model.ts').HandoverResponse>;
  overview?: { total: number; received: number };
};
export const districts = ['المديرية التجريبية الأولى', 'المديرية التجريبية الثانية', 'المديرية التجريبية الثالثة'];

export type MapPoint = [number, number];
export type MapMark = {
  id: string;
  owner: string;
  name: string;
  points: MapPoint[];
  color: string;
  audience: { kind: 'private' } | { kind: 'room'; id: Room } | { kind: 'account'; id: string; room: Room };
  importId?: string;
};

