import type { Account, Assignment, Event, Room } from './model.ts';

export type DecisionScope = 'assignment-review' | 'circular-approval';
export type Delegation = {
  id: string; room: Room; scope: DecisionScope; principal: string; delegate: string;
  starts: string; ends: string; event: Event; revoked?: Event;
};
export type Letter = {
  id: string; number: string; room: Room; direction: 'incoming' | 'outgoing';
  party: string; subject: string; date: string; replyDue?: string; replyTo?: string;
  link?: { type: 'incident' | 'permit'; id: string; ref: string };
  event: Event; delivery?: Event & { proof: string };
};
export type WorkException = {
  id: string; assignmentId: string; title: string; room: Room; recipient: Room; requester: string;
  previousDue: string; proposedDue: string; reason: string; event: Event;
  result?: Event & { approved: boolean; note: string };
};
export type ReviewTarget =
  | { kind: 'membership'; id: string; label: string; account: Account }
  | { kind: 'delegation'; id: string; label: string; ends: string }
  | { kind: 'referral'; id: string; label: string; sharedFiles: number };
export type AccessReview = {
  id: string; room: Room; target: ReviewTarget; keep: boolean; note: string;
  event: Event; nextReview?: string; resolution?: Event & { note: string };
};
export type HandoverResponse = Event & { received: boolean; note?: string; clarification?: Event & { note: string } };
export function handoverKeys(item: {
  items: { ref: string }[]; assignments?: Pick<Assignment, 'id'>[];
}) {
  return [...item.items.map(task => 'incident:' + task.ref), ...(item.assignments ?? []).map(task => 'assignment:' + task.id)];
}
