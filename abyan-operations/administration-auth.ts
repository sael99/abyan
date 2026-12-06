import type { Account } from './model.ts';
import type { DecisionScope } from './administration-model.ts';
import type { OperationsState } from './store.ts';

export function activeDelegation(state: OperationsState, user: Account, scope: DecisionScope, now = Date.now()) {
  return [...state.delegations.values()].find(item => {
    const principal = state.accounts.get(item.principal);
    return item.room === user.room && item.delegate === user.id && item.scope === scope && !item.revoked
      && principal?.role === 'supervisor' && principal.room === item.room
      && Date.parse(item.starts) <= now && now < Date.parse(item.ends);
  });
}
