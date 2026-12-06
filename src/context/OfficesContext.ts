import { createContext } from 'react';
import type { Office } from '../types';
export const OfficesContext = createContext<Office[]>([]);
