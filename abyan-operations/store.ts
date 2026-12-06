import { demoAccounts } from './demo-accounts.ts';
import { randomUUID } from 'node:crypto';
import { districts, type Account, type Assignment, type Circular, type Handover, type Incident, type Permit, type MapMark, type Unit } from './model.ts';
import type { AccessReview, Delegation, Letter, WorkException } from './administration-model.ts';
import type { accountFile } from './account-file.ts';
import type { recordsFile } from './records-file.ts';

export type PasswordHash = { salt: string; hash: string };

export interface OperationsState {
  accounts: Map<string, Account>;
  passwords: Map<string, PasswordHash>;
  nextIncident: number;
  nextPermit: number;
  incidents: Map<string, Incident>;
  circulars: Map<string, Circular>;
  permits: Map<string, Permit>;
  handovers: Map<string, Handover>;
  requests: Map<string, string>;
  units: Map<string, Unit>;
  mapMarks: Map<string, MapMark>;
  assignments: Map<string, Assignment>;
  delegations: Map<string, Delegation>;
  letters: Map<string, Letter>;
  exceptions: Map<string, WorkException>;
  accessReviews: Map<string, AccessReview>;
}

export interface OperationsStore {
  read<T>(query: (state: OperationsState) => T): T;
  update<T>(change: (state: OperationsState) => T): T;
  updateAccounts<T>(change: (state: OperationsState) => T): T;
}

export function memoryStore(now = new Date(), file?: ReturnType<typeof accountFile>, records?: ReturnType<typeof recordsFile>): OperationsStore {
  const state: OperationsState = {
    accounts: new Map(demoAccounts.map(({ id, name, room, role }) => [id, { id, name, room, role }])),
    passwords: new Map(),
    nextIncident: 1, nextPermit: 1, incidents: new Map(), circulars: new Map(),
    permits: new Map(), handovers: new Map(), requests: new Map(), mapMarks: new Map(), units: new Map(), assignments: new Map(),
    delegations: new Map(), letters: new Map(), exceptions: new Map(), accessReviews: new Map(),
  };
  for (const { account, password } of file?.load() ?? []) {
    if (!password && !state.accounts.has(account.id)) throw new Error('Missing operations account password');
    state.accounts.set(account.id, account);
    if (password) state.passwords.set(account.id, password);
  }
  const savedRecords = records?.load();
  if (savedRecords) Object.assign(state, savedRecords);
  else {
    seedRecords(state, now);
    records?.save(state);
  }
  function commit<T>(change: (draft: OperationsState) => T, persistAccounts: boolean): T {
    const draft = structuredClone(state);
    const result = structuredClone(change(draft));
    if (persistAccounts && file) {
      file.save([...draft.accounts.values()].filter(account => account.role !== 'admin')
        .map(account => ({ account, password: draft.passwords.get(account.id) })));
    }
    if (!persistAccounts) records?.save(draft);
    Object.assign(state, draft);
    return result;
  }
  return {
    read: query => structuredClone(query(state)),
    update: change => commit(change, false),
    updateAccounts: change => commit(change, true),
  };
}



function seedRecords(state: OperationsState, now: Date) {
  const examples = [
    { title: 'انقطاع إنارة قرب مركز خدمة', owner: 'north', district: districts[0], assignedTo: 'officer' },
    { title: 'تجمع مياه في ممر عام', owner: 'north', district: districts[1], assignedTo: 'officer' },
    { title: 'لوحة إرشادية تحتاج إلى تحديث', owner: 'south', district: districts[2], assignedTo: 'other' },
  ] as const;
  for (const example of examples) {
    const id = randomUUID();
    state.incidents.set(id, {
      ...example, id, ref: `BLG-${String(state.nextIncident++).padStart(5, '0')}`,
      detail: 'وصف داخلي اصطناعي للمتابعة في الغرفة المالكة.', status: 'registered', version: 1,
      createdAt: now.toISOString(), updatedAt: now.toISOString(), due: new Date(+now + 86_400_000).toISOString(),
      attachments: [
        { id: randomUUID(), name: 'ملخص ميداني تجريبي.txt', text: 'ملخص تجريبي قابل للمشاركة.' },
        { id: randomUUID(), name: 'ملاحظة داخلية تجريبية.txt', text: 'ملاحظة تجريبية خاصة بالغرفة المالكة.' },
      ],
      history: [{ at: now.toISOString(), by: 'النظام', text: 'تسجيل البلاغ' }], internalHistory: [],
    });
  }
  const circularId = randomUUID();
  state.circulars.set(circularId, {
    id: circularId, owner: 'north', versions: [{
      version: 1, title: 'تحديث مواعيد تسليم المناوبات', body: 'تأكيد استلام ملخص المناوبة عند بدء فترة العمل.',
      rooms: ['north', 'joint'], state: 'published', acknowledged: {},
    }],
  });
}




