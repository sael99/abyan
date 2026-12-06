import { readFileSync } from 'node:fs';
import { writeLocalJson } from './account-file.ts';
import type { OperationsState } from './store.ts';

type WorkRecords = Omit<OperationsState, 'accounts' | 'passwords'>;
const collections = ['incidents', 'circulars', 'permits', 'handovers', 'requests', 'mapMarks', 'units', 'assignments', 'delegations', 'letters', 'exceptions', 'accessReviews'] as const;

export function recordsFile(path: string) {
  return {
    load(): WorkRecords | undefined {
      let contents: string;
      try { contents = readFileSync(path, 'utf8'); }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
        throw error;
      }
      const data = JSON.parse(contents);
      for (const key of ['assignments', 'delegations', 'letters', 'exceptions', 'accessReviews']) {
        if (data?.version === 1 && data[key] === undefined) data[key] = [];
      }
      if (data?.version === 1 && data.units === undefined) data.units = [];
      if (data?.version === 1 && data.mapMarks === undefined) data.mapMarks = [];
      if (data?.version !== 1 || ![data.nextIncident, data.nextPermit].every(
        value => Number.isSafeInteger(value) && value > 0,
      ) || collections.some(key => !Array.isArray(data[key]) || data[key].some(
        (entry: unknown) => !Array.isArray(entry) || entry.length !== 2 || typeof entry[0] !== 'string' || entry[1] == null,
      ))) throw new Error('Invalid operations records file');
      return {
        nextIncident: data.nextIncident, nextPermit: data.nextPermit,
        incidents: new Map(data.incidents), circulars: new Map(data.circulars),
        permits: new Map(data.permits), handovers: new Map(data.handovers), requests: new Map(data.requests), mapMarks: new Map(data.mapMarks), units: new Map(data.units), assignments: new Map(data.assignments), delegations: new Map(data.delegations), letters: new Map(data.letters),
        exceptions: new Map(data.exceptions), accessReviews: new Map(data.accessReviews),
      };
    },
    save(records: WorkRecords) {
      writeLocalJson(path, {
        version: 1, nextIncident: records.nextIncident, nextPermit: records.nextPermit,
        incidents: [...records.incidents], circulars: [...records.circulars], permits: [...records.permits],
        handovers: [...records.handovers], requests: [...records.requests], mapMarks: [...records.mapMarks], units: [...records.units], assignments: [...records.assignments], delegations: [...records.delegations], letters: [...records.letters],
        exceptions: [...records.exceptions], accessReviews: [...records.accessReviews],
      });
    },
  };
}


