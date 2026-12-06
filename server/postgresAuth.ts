import { randomBytes, randomUUID, createHash, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { Pool } from 'pg';
import { platformAdminUid } from './platformAccess.js';

export type LoginIdentity = string | { officeId: string; role: 'manager' | 'clerk' };

const derive = promisify(scrypt);
const tokenHash = (token: string) => createHash('sha256').update(token).digest();
const normalizeEmail = (email: string) => email.trim().toLowerCase();
const sessionLifetimeMs = 8 * 60 * 60 * 1000;
export class PostgresAuth {
  constructor(private readonly pool: Pool) {}

  async initialize() {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS abyan_accounts (
        uid uuid PRIMARY KEY,
        email text NOT NULL UNIQUE,
        salt bytea NOT NULL,
        password_hash bytea NOT NULL,
        disabled boolean NOT NULL DEFAULT false
      );
      ALTER TABLE abyan_accounts ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT false;
      CREATE TABLE IF NOT EXISTS abyan_sessions (
        token_hash bytea PRIMARY KEY,
        uid uuid NOT NULL REFERENCES abyan_accounts(uid) ON DELETE CASCADE,
        expires_at timestamptz NOT NULL
      );
      CREATE INDEX IF NOT EXISTS abyan_sessions_uid ON abyan_sessions(uid);
      CREATE INDEX IF NOT EXISTS abyan_sessions_expiration ON abyan_sessions(expires_at);
    `);
  }

  async createUser({ email, password, disabled = false }: { email: string; password: string; disabled?: boolean }) {
    const uid = randomUUID();
    const salt = randomBytes(32);
    const passwordHash = await derive(password, salt, 64);
    await this.pool.query('INSERT INTO abyan_accounts(uid, email, salt, password_hash, disabled) VALUES ($1, $2, $3, $4, $5)',
      [uid, normalizeEmail(email), salt, passwordHash, disabled]);
    return { uid };
  }

  async getUserByEmail(email: string) {
    const { rows } = await this.pool.query('SELECT uid FROM abyan_accounts WHERE email = $1', [normalizeEmail(email)]);
    if (!rows[0]) throw new Error('Account not found');
    return { uid: rows[0].uid as string };
  }

  async updateUser(uid: string, { disabled }: { disabled: boolean }) {
    await this.pool.query('UPDATE abyan_accounts SET disabled = $2 WHERE uid::text = $1', [uid, disabled]);
  }

  async revokeRefreshTokens(uid: string) {
    await this.pool.query('DELETE FROM abyan_sessions WHERE uid::text = $1', [uid]);
  }

  async deleteUser(uid: string) {
    await this.pool.query('DELETE FROM abyan_accounts WHERE uid::text = $1', [uid]);
  }

  async login(identity: LoginIdentity, password: string) {
    const designatedEmail = typeof identity === 'string'
      ? undefined
      : identity.officeId.replaceAll('_', '-') + (identity.role === 'manager' ? '.manager' : '.secretary') + '@abyan.example';
    const { rows } = typeof identity === 'string'
      ? await this.pool.query(
          'SELECT uid, salt, password_hash, disabled FROM abyan_accounts WHERE email = $1', [normalizeEmail(identity)],
        )
      : await this.pool.query(`
          SELECT account.uid, account.salt, account.password_hash, account.disabled, account.email = $4 AS designated
          FROM abyan_accounts account
          JOIN abyan_documents profile ON profile.collection = 'users' AND profile.id = account.uid::text
          WHERE profile.body->>'officeId' = $1 AND profile.body->>'role' = $2
            AND profile.body->'isActive' = 'true'::jsonb AND NOT account.disabled
            AND account.uid::text IS DISTINCT FROM $3
          ORDER BY designated DESC
          LIMIT 2
        `, [identity.officeId, identity.role, platformAdminUid() ?? null, designatedEmail]);
    const account = rows.length === 1 || rows[0]?.designated ? rows[0] : undefined;
    const hash = await derive(password, account?.salt ?? Buffer.alloc(32), 64) as Buffer;
    if (!account || !timingSafeEqual(hash, account.password_hash) || account.disabled) return { status: 'invalid' } as const;
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + sessionLifetimeMs);
    const result = await this.pool.query(`
      WITH verified AS (
        SELECT uid FROM abyan_accounts
        WHERE uid = $3 AND NOT disabled AND password_hash = $4
        FOR UPDATE
      )
      INSERT INTO abyan_sessions(token_hash, uid, expires_at)
        SELECT $1, uid, $2 FROM verified
    `, [tokenHash(token), expiresAt, account.uid, account.password_hash]);
    await this.pool.query('DELETE FROM abyan_sessions WHERE expires_at <= now()');
    return result.rowCount === 1 ? { status: 'ok', token } as const : { status: 'invalid' } as const;
  }

  async changePassword(uid: string, password: string, currentPassword: string | undefined, audit: { id: string }) {
    const { rows } = await this.pool.query('SELECT salt, password_hash, disabled FROM abyan_accounts WHERE uid::text = $1', [uid]);
    const account = rows[0];
    if (!account || (currentPassword !== undefined && account.disabled)) return false;
    if (currentPassword !== undefined) {
      const current = await derive(currentPassword, account.salt, 64) as Buffer;
      if (!timingSafeEqual(current, account.password_hash)) return false;
    }
    const salt = randomBytes(32);
    const hash = await derive(password, salt, 64);
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const updated = await client.query(
        'UPDATE abyan_accounts SET salt=$2, password_hash=$3, must_change_password=false WHERE uid::text=$1 AND password_hash=$4',
        [uid, salt, hash, account.password_hash],
      );
      if (updated.rowCount === 1) {
        await client.query('DELETE FROM abyan_sessions WHERE uid::text=$1', [uid]);
        await client.query("INSERT INTO abyan_documents(collection,id,body) VALUES ('auditEvents',$1,$2)", [audit.id, JSON.stringify(audit)]);
      }
      await client.query('COMMIT');
      return updated.rowCount === 1;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async verifyIdToken(token: string) {
    if (!/^[\w-]{43}$/.test(token)) throw new Error('Invalid session');
    const { rows } = await this.pool.query(`
      SELECT session.uid, account.must_change_password FROM abyan_sessions session
      JOIN abyan_accounts account ON account.uid = session.uid
      WHERE session.token_hash = $1 AND session.expires_at > now() AND NOT account.disabled
    `, [tokenHash(token)]);
    if (!rows[0]) throw new Error('Invalid session');
    return { uid: rows[0].uid as string, mustChangePassword: rows[0].must_change_password === true };
  }

  async logout(token: string) {
    if (/^[\w-]{43}$/.test(token)) await this.pool.query('DELETE FROM abyan_sessions WHERE token_hash = $1', [tokenHash(token)]);
  }
}
