import { randomUUID } from 'node:crypto';
import { Pool, type PoolClient } from 'pg';

type RecordData = Record<string, unknown>;
type Operator = '==' | '<=' | 'array-contains';
type Direction = 'asc' | 'desc';
type Connection = Pool | PoolClient;

class Snapshot {
  constructor(readonly ref: Document, private readonly value?: RecordData) {}
  get id() { return this.ref.id; }
  get exists() { return this.value !== undefined; }
  data() { return this.value; }
}

class Document {
  constructor(readonly collectionName: string, readonly id: string, private readonly db: PostgresDocuments) {}
  collection(name: string) { return this.db.collection(`${this.collectionName}/${this.id}/${name}`); }
  get() { return this.read(this.db.pool); }
  async read(conn: Connection) {
    const result = await conn.query('SELECT body FROM abyan_documents WHERE collection = $1 AND id = $2', [this.collectionName, this.id]);
    return new Snapshot(this, result.rows[0]?.body);
  }
  set(data: object, options?: { merge: boolean }) { return this.db.write(this, options?.merge ? 'merge' : 'set', data); }
  create(data: object) { return this.db.write(this, 'create', data); }
  update(data: object) { return this.db.write(this, 'update', data); }
  delete() { return this.db.write(this, 'delete'); }
}

class Collection {
  constructor(
    readonly name: string,
    private readonly db: PostgresDocuments,
    private readonly filters: [string, Operator, unknown][] = [],
    private readonly ordering: [string, Direction][] = [],
    private readonly size?: number,
    private readonly cursor?: Snapshot,
  ) {}
  doc(id = randomUUID() as string) { return new Document(this.name, id, this.db); }
  where(field: string, operator: Operator, value: unknown) {
    return new Collection(this.name, this.db, [...this.filters, [field, operator, value]], this.ordering, this.size, this.cursor);
  }
  orderBy(field: string, direction: Direction = 'asc') {
    return new Collection(this.name, this.db, this.filters, [...this.ordering, [field, direction]], this.size, this.cursor);
  }
  limit(size: number) { return new Collection(this.name, this.db, this.filters, this.ordering, size, this.cursor); }
  startAfter(cursor: Snapshot) { return new Collection(this.name, this.db, this.filters, this.ordering, this.size, cursor); }
  get() { return this.read(this.db.pool); }
  async read(conn: Connection) {
    const values: unknown[] = [this.name];
    const param = (value: unknown) => '$' + values.push(value);
    const expression = (field: string) => field === '__name__' ? 'to_jsonb(id)' : `(body -> ${param(field)}::text)`;
    const clauses = ['collection = $1'];
    for (const [field, operator, value] of this.filters) {
      const column = expression(field);
      const operand = param(JSON.stringify(operator === 'array-contains' ? [value] : value));
      const sqlOperator = { '==': '=', '<=': '<=', 'array-contains': '@>' }[operator];
      clauses.push(`${column} ${sqlOperator} ${operand}::jsonb`);
    }
    const ordering: [string, Direction][] = [...this.ordering];
    if (!ordering.some(([field]) => field === '__name__')) ordering.push(['__name__', ordering.at(-1)?.[1] ?? 'asc']);
    const columns = ordering.map(([field, direction]) => ({ field, direction, sql: expression(field) }));
    if (this.cursor) {
      const cursor = this.cursor;
      const comparisons = columns.map(({ field, sql, direction }) => {
        const value = field === '__name__' ? cursor.id : cursor.data()?.[field];
        const bound = param(JSON.stringify(value)) + '::jsonb';
        return { equal: `${sql} = ${bound}`, after: `${sql} ${direction === 'asc' ? '>' : '<'} ${bound}` };
      });
      clauses.push('(' + comparisons.map((comparison, index) =>
        '(' + [...comparisons.slice(0, index).map(item => item.equal), comparison.after].join(' AND ') + ')',
      ).join(' OR ') + ')');
    }
    const orderBy = columns.map(({ sql, direction }) => `${sql} ${direction === 'desc' ? 'DESC' : 'ASC'} NULLS LAST`);
    const limit = this.size === undefined ? '' : ` LIMIT ${param(this.size)}`;
    const result = await conn.query(
      `SELECT id, body FROM abyan_documents WHERE ${clauses.join(' AND ')} ORDER BY ${orderBy.join(', ')}${limit}`,
      values,
    );
    const docs = result.rows.map(row => new Snapshot(this.doc(row.id), row.body));
    return { docs, empty: docs.length === 0, size: docs.length };
  }
}

type WriteKind = 'create' | 'set' | 'merge' | 'update' | 'delete';
type Write = [Document, WriteKind, object?];

class Transaction {
  readonly writes: Write[] = [];
  constructor(private readonly conn?: PoolClient) {}
  get<T extends Document | Collection>(ref: T): ReturnType<T['read']> {
    if (!this.conn) throw new Error('Reads require a transaction');
    return ref.read(this.conn) as ReturnType<T['read']>;
  }
  getAll(...refs: Document[]) { return Promise.all(refs.map(ref => this.get(ref))); }
  create(ref: Document, body: object) { this.writes.push([ref, 'create', body]); return this; }
  set(ref: Document, body: object, options?: { merge: boolean }) {
    this.writes.push([ref, options?.merge ? 'merge' : 'set', body]);
    return this;
  }
  update(ref: Document, body: object) { this.writes.push([ref, 'update', body]); return this; }
  delete(ref: Document) { this.writes.push([ref, 'delete']); return this; }
}

export class PostgresDocuments {
  readonly pool: Pool;
  constructor(config: { connectionString?: string; host?: string; database?: string }) {
    this.pool = new Pool({ ...config, connectionTimeoutMillis: 5000 });
    this.pool.on('error', error => console.error('PostgreSQL idle connection error:', (error as { code?: string }).code));
  }
  async initialize() {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS abyan_documents (
        collection text NOT NULL,
        id text NOT NULL,
        body jsonb NOT NULL,
        PRIMARY KEY (collection, id)
      )
    `);
  }
  collection(name: string) { return new Collection(name, this); }
  doc(path: string) {
    const delimiter = path.lastIndexOf('/');
    return this.collection(path.slice(0, delimiter)).doc(path.slice(delimiter + 1));
  }
  getAll(...refs: Document[]) { return Promise.all(refs.map(ref => ref.get())); }
  batch() {
    const batch = new Transaction();
    return Object.assign(batch, { commit: () => this.runTransaction(async tx => { tx.writes.push(...batch.writes); }) });
  }
  async write(ref: Document, kind: WriteKind, data?: object, conn: Connection = this.pool) {
    const key = [ref.collectionName, ref.id];
    try {
      if (kind === 'delete') {
        await conn.query('DELETE FROM abyan_documents WHERE collection = $1 AND id = $2', key);
        return;
      }
      const values = [...key, JSON.stringify(data)];
      if (kind === 'update') {
        const result = await conn.query('UPDATE abyan_documents SET body = body || $3::jsonb WHERE collection = $1 AND id = $2', values);
        if (result.rowCount !== 1) throw new Error('Record does not exist');
        return;
      }
      const write = 'INSERT INTO abyan_documents (collection, id, body) VALUES ($1, $2, $3::jsonb)';
      const resolution = kind === 'merge' ? 'abyan_documents.body || EXCLUDED.body' : 'EXCLUDED.body';
      await conn.query(kind === 'create' ? write : write + ` ON CONFLICT (collection, id) DO UPDATE SET body = ${resolution}`, values);
    } catch (error) {
      if ((error as { code?: string }).code === '23505') throw Object.assign(new Error('Record already exists'), { code: 6 });
      throw error;
    }
  }
  async runTransaction<T>(fn: (tx: Transaction) => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      const conn = await this.pool.connect();
      try {
        await conn.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
        const tx = new Transaction(conn);
        const result = await fn(tx);
        for (const [ref, kind, body] of tx.writes) await this.write(ref, kind, body, conn);
        await conn.query('COMMIT');
        return result;
      } catch (error) {
        await conn.query('ROLLBACK').catch(() => undefined);
        if (attempt === 5 || !['40001', '40P01'].includes(String((error as { code?: string }).code))) throw error;
      } finally {
        conn.release();
      }
    }
  }
}
