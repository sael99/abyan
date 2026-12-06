import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { roles, type Account } from './model.ts';
import type { PasswordHash } from './store.ts';

export function accountFile(path: string) {
  return {
    load() {
      let text: string;
      try { text = readFileSync(path, 'utf8'); }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
        throw error;
      }
      const data = JSON.parse(text);
      if (data?.version !== 1 || !Array.isArray(data.entries)) throw new Error('Invalid operations account file');
      const ids = new Set<string>();
      for (const { account, password } of data.entries) {
        if (!account || typeof account.id !== 'string' || !/^[a-z][a-z0-9_.-]{2,39}$/.test(account.id) ||
          ids.has(account.id) || account.id === 'admin' || typeof account.name !== 'string' ||
          typeof account.room !== 'string' || !Object.hasOwn(roles, account.role) || account.role === 'admin' ||
          (account.role === 'coordinator' && account.room !== 'joint') ||
          (password && (typeof password.salt !== 'string' || !/^[\da-f]{48}$/.test(password.salt) ||
            typeof password.hash !== 'string' || !/^[\da-f]{64}$/.test(password.hash)))) {
          throw new Error('Invalid operations account entry');
        }
        ids.add(account.id);
      }
      return data.entries as { account: Account; password?: PasswordHash }[];
    },
    save(entries: { account: Account; password?: PasswordHash }[]) {
      writeLocalJson(path, { version: 1, entries });
    },
  };
}

export function writeLocalJson(path: string, data: unknown) {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const temporary = path + '.' + randomUUID() + '.tmp';
  try {
    writeFileSync(temporary, JSON.stringify(data, null, 2), { flag: 'wx', mode: 0o600, flush: true });
    renameSync(temporary, path);
  } finally {
    rmSync(temporary, { force: true });
  }
}


