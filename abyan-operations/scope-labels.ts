import { createContext, useContext } from 'react';
import { rooms } from './model';

export const ScopeLabels = createContext(rooms);

export function useScopeLabels() {
  return useContext(ScopeLabels);
}
