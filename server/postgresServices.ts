import { Readable } from 'node:stream';
import { PostgresAuth } from './postgresAuth.js';
import { PostgresDocuments } from './postgresDocuments.js';

function connect() {
  if (!process.env.ABYAN_POSTGRES_DATABASE && !process.env.ABYAN_DATABASE_URL) return undefined;
  const documents = new PostgresDocuments({
    connectionString: process.env.ABYAN_DATABASE_URL,
    database: process.env.ABYAN_POSTGRES_DATABASE,
    host: process.env.ABYAN_POSTGRES_HOST,
  });
  const auth = new PostgresAuth(documents.pool);
  const pool = documents.pool;
  return {
    documents,
    auth,
    async initialize() {
      await documents.initialize();
      await auth.initialize();
      await pool.query('CREATE TABLE IF NOT EXISTS abyan_attachments (path text PRIMARY KEY, contents bytea NOT NULL)');
    },
    files: {
      async save(path: string, bytes: Buffer) {
        await pool.query('INSERT INTO abyan_attachments(path, contents) VALUES ($1, $2)', [path, bytes]);
      },
      async exists(path: string) {
        const { rowCount } = await pool.query('SELECT 1 FROM abyan_attachments WHERE path = $1', [path]);
        return rowCount === 1;
      },
      async get(path: string) {
        const { rows } = await pool.query('SELECT contents FROM abyan_attachments WHERE path = $1', [path]);
        const contents: Buffer | undefined = rows[0]?.contents;
        return contents ? { stream: Readable.from([contents]), size: contents.length } : null;
      },
      async delete(path: string) {
        await pool.query('DELETE FROM abyan_attachments WHERE path = $1', [path]);
      },
    },
  };
}

export const postgres = connect();
