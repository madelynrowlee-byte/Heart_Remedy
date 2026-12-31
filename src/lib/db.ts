import { AsyncLocalStorage } from "async_hooks";
import { randomBytes } from "crypto";
import fs from "fs";
import path from "path";
import Database from "better-sqlite3";
import { Pool, PoolClient, QueryResultRow } from "pg";
import { seedIfNeeded, syncServiceCatalog } from "./seed";

export type SqlParam = unknown;

export type Queryable = {
  dialect: "sqlite" | "postgres";
  get<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T | undefined>;
  all<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T[]>;
  run(sql: string, params?: SqlParam[]): Promise<void>;
  exec(sql: string): Promise<void>;
};

type ReadyState = {
  db: Queryable;
  engine: "sqlite" | "postgres";
};

declare global {
  var __heartRemedyReady: Promise<ReadyState> | undefined;
  var __heartRemedyPool: Pool | undefined;
  var __heartRemedySqlite: Database.Database | undefined;
}

const txStore = new AsyncLocalStorage<Queryable>();
const sqliteLockStore = new AsyncLocalStorage<boolean>();

let sqliteChain: Promise<unknown> = Promise.resolve();

export function dataDir() {
  if (process.env.HEART_REMEDY_DATA_DIR) return process.env.HEART_REMEDY_DATA_DIR;
  if (process.env.VERCEL) return "/tmp/heart-remedy-data";
  return path.join(process.cwd(), "data");
}

export function postgresUrl() {
  return (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    process.env.DATABASE_URL_UNPOOLED ||
    process.env.POSTGRES_URL_NON_POOLING ||
    ""
  ).trim();
}

export function storageStatus() {
  const postgres = Boolean(postgresUrl());
  return {
    engine: postgres ? ("postgres" as const) : ("sqlite" as const),
    durable: postgres,
  };
}

function sqliteHeld() {
  return Boolean(txStore.getStore() || sqliteLockStore.getStore());
}

function withSqliteLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = sqliteChain.then(() => sqliteLockStore.run(true, fn), () => sqliteLockStore.run(true, fn));
  sqliteChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function toPgSql(sql: string) {
  let index = 0;
  return sql.replace(/\?/g, () => {
    index += 1;
    return `$${index}`;
  });
}

function sqliteDb(): Queryable {
  const db = global.__heartRemedySqlite;
  if (!db) throw new Error("SQLite is not ready.");
  const queryable: Queryable = {
    dialect: "sqlite",
    async get<T>(sql: string, params: SqlParam[] = []) {
      const run = () => db.prepare(sql).get(...params) as T | undefined;
      if (sqliteHeld()) return run();
      return withSqliteLock(async () => run());
    },
    async all<T>(sql: string, params: SqlParam[] = []) {
      const run = () => db.prepare(sql).all(...params) as T[];
      if (sqliteHeld()) return run();
      return withSqliteLock(async () => run());
    },
    async run(sql: string, params: SqlParam[] = []) {
      const run = () => {
        db.prepare(sql).run(...params);
      };
      if (sqliteHeld()) {
        run();
        return;
      }
      await withSqliteLock(async () => {
        run();
      });
    },
    async exec(sql: string) {
      const run = () => {
        db.exec(sql);
      };
      if (sqliteHeld()) {
        run();
        return;
      }
      await withSqliteLock(async () => {
        run();
      });
    },
  };
  return queryable;
}

function postgresQueryable(client: Pool | PoolClient): Queryable {
  return {
    dialect: "postgres",
    async get<T>(sql: string, params: SqlParam[] = []) {
      const result = await client.query(toPgSql(sql), params);
      return (result.rows[0] as T | undefined) ?? undefined;
    },
    async all<T>(sql: string, params: SqlParam[] = []) {
      const result = await client.query(toPgSql(sql), params);
      return result.rows as T[];
    },
    async run(sql: string, params: SqlParam[] = []) {
      await client.query(toPgSql(sql), params);
    },
    async exec(sql: string) {
      await client.query(sql);
    },
  };
}

function postgresConfig(url: string) {
  const parsed = new URL(url);
  parsed.searchParams.delete("channel_binding");
  const sslmode = parsed.searchParams.get("sslmode");
  const local = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  parsed.searchParams.delete("sslmode");
  return {
    connectionString: parsed.toString(),
    ssl: local || sslmode === "disable" ? undefined : { rejectUnauthorized: false },
    max: 3,
  };
}

async function columnNames(db: Queryable, table: string) {
  if (db.dialect === "sqlite") {
    const rows = await db.all<{ name: string }>(`PRAGMA table_info(${table})`);
    return rows.map((row) => row.name);
  }
  const rows = await db.all<{ column_name: string }>(
    "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = ?",
    [table],
  );
  return rows.map((row) => row.column_name);
}

async function addColumn(db: Queryable, table: string, column: string, definition: string) {
  const columns = await columnNames(db, table);
  if (!columns.includes(column)) {
    await db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

async function migrate(db: Queryable) {
  const blob = db.dialect === "postgres" ? "BYTEA" : "BLOB";
  await db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      practitioner_name TEXT NOT NULL,
      business_name TEXT NOT NULL,
      tagline TEXT NOT NULL,
      description TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT NOT NULL,
      service_area TEXT NOT NULL,
      timezone TEXT NOT NULL,
      pin_hash TEXT NOT NULL,
      seal_path TEXT NOT NULL,
      photo_path TEXT NOT NULL DEFAULT '/profile/madelyn-profile.jpg',
      docket_key_sha256 TEXT NOT NULL DEFAULT '',
      payment_options TEXT NOT NULL,
      sms_webhook_url TEXT NOT NULL DEFAULT '',
      notify_browser INTEGER NOT NULL DEFAULT 1,
      sample_data INTEGER NOT NULL DEFAULT 1,
      cutoff_hour INTEGER NOT NULL DEFAULT 21,
      cutoff_minute INTEGER NOT NULL DEFAULT 0,
      pin_must_change INTEGER NOT NULL DEFAULT 1,
      profile_published INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS services (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      kind TEXT NOT NULL,
      duration_minutes INTEGER NOT NULL,
      price_cents INTEGER NOT NULL,
      session_count INTEGER NOT NULL DEFAULT 1,
      compare_at_cents INTEGER,
      allow_phone INTEGER NOT NULL DEFAULT 1,
      allow_in_person INTEGER NOT NULL DEFAULT 1,
      enabled INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS weekly_availability (
      id TEXT PRIMARY KEY,
      weekday INTEGER NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS availability_overrides (
      id TEXT PRIMARY KEY,
      date TEXT NOT NULL,
      kind TEXT NOT NULL,
      start_time TEXT,
      end_time TEXT,
      note TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS clients (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      access_code TEXT NOT NULL,
      start_date TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS package_purchases (
      id TEXT PRIMARY KEY,
      client_id TEXT NOT NULL,
      service_id TEXT NOT NULL,
      sessions_total INTEGER NOT NULL,
      sessions_used INTEGER NOT NULL DEFAULT 0,
      price_cents INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (client_id) REFERENCES clients(id)
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id TEXT PRIMARY KEY,
      client_id TEXT NOT NULL,
      service_id TEXT NOT NULL,
      package_purchase_id TEXT,
      starts_at TEXT NOT NULL,
      ends_at TEXT NOT NULL,
      local_date TEXT NOT NULL,
      local_time TEXT NOT NULL,
      format TEXT NOT NULL,
      status TEXT NOT NULL,
      reminder_offsets TEXT NOT NULL DEFAULT '[1440,60,15]',
      reached_out INTEGER NOT NULL DEFAULT 0,
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      FOREIGN KEY (client_id) REFERENCES clients(id)
    );

    CREATE TABLE IF NOT EXISTS session_records (
      id TEXT PRIMARY KEY,
      booking_id TEXT,
      client_id TEXT NOT NULL,
      occurred_at TEXT NOT NULL,
      local_date TEXT NOT NULL,
      format TEXT NOT NULL,
      trapped_emotions TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (client_id) REFERENCES clients(id)
    );

    CREATE TABLE IF NOT EXISTS ledger (
      id TEXT PRIMARY KEY,
      client_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      amount_cents INTEGER NOT NULL,
      description TEXT NOT NULL,
      method TEXT NOT NULL DEFAULT '',
      booking_id TEXT,
      package_purchase_id TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (client_id) REFERENCES clients(id)
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      client_id TEXT NOT NULL,
      sender TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL,
      read_at TEXT,
      FOREIGN KEY (client_id) REFERENCES clients(id)
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      client_id TEXT,
      created_at TEXT NOT NULL,
      read_at TEXT
    );

    CREATE TABLE IF NOT EXISTS uploads (
      id TEXT PRIMARY KEY,
      content_type TEXT NOT NULL,
      bytes ${blob} NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_bookings_date ON bookings(local_date, status);
    CREATE INDEX IF NOT EXISTS idx_messages_client ON messages(client_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_sessions_client ON session_records(client_id, local_date);
  `);

  await addColumn(db, "settings", "photo_path", "TEXT NOT NULL DEFAULT '/profile/madelyn-profile.jpg'");
  await addColumn(db, "settings", "docket_key_sha256", "TEXT NOT NULL DEFAULT ''");
  await addColumn(db, "settings", "pin_must_change", "INTEGER NOT NULL DEFAULT 1");
  await addColumn(db, "settings", "profile_published", "INTEGER NOT NULL DEFAULT 0");
  await addColumn(db, "bookings", "updated_at", "TEXT NOT NULL DEFAULT ''");
  await addColumn(db, "bookings", "notes", "TEXT NOT NULL DEFAULT ''");
  await addColumn(db, "bookings", "reached_out", "INTEGER NOT NULL DEFAULT 0");
  await addColumn(db, "bookings", "payment_code", "TEXT NOT NULL DEFAULT ''");
  await addColumn(db, "bookings", "payment_source", "TEXT NOT NULL DEFAULT ''");
  await addColumn(db, "bookings", "venmo_transaction_id", "TEXT NOT NULL DEFAULT ''");
  await addColumn(db, "bookings", "paid_at", "TEXT NOT NULL DEFAULT ''");
  await addColumn(db, "bookings", "payment_submitted", "INTEGER NOT NULL DEFAULT 0");
  await db.run("UPDATE bookings SET updated_at = created_at WHERE updated_at = '' OR updated_at IS NULL");

  await db.run(
    "INSERT INTO schema_migrations(id, applied_at) VALUES(?, ?) ON CONFLICT(id) DO NOTHING",
    ["001_initial", new Date().toISOString()],
  );
}

async function openSqlite(): Promise<Queryable> {
  fs.mkdirSync(dataDir(), { recursive: true });
  const db = new Database(path.join(dataDir(), "heart-remedy.db"));
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  global.__heartRemedySqlite = db;
  return sqliteDb();
}

async function openPostgres(): Promise<Queryable> {
  const url = postgresUrl();
  if (!global.__heartRemedyPool) {
    global.__heartRemedyPool = new Pool(postgresConfig(url));
  }
  return postgresQueryable(global.__heartRemedyPool);
}

async function prepare(db: Queryable) {
  await migrate(db);
  await seedIfNeeded(db);
  await syncServiceCatalog(db);
  await db.run("UPDATE settings SET tagline = ? WHERE tagline = ?", [
    "Emotion Code healing",
    "Gentle Emotion Code healing for a lighter heart.",
  ]);
  await db.run("UPDATE settings SET seal_path = ? WHERE seal_path = ?", ["/seal/official-seal.png", "/seal.svg"]);
  const settings = await db.get<{ pin_hash: string }>("SELECT pin_hash FROM settings WHERE id = 1");
  if (settings?.pin_hash) {
    const bcrypt = await import("bcryptjs");
    if (bcrypt.compareSync("2468", settings.pin_hash)) {
      await db.run("UPDATE settings SET pin_must_change = 1 WHERE id = 1");
    }
  }
}

async function ready(): Promise<ReadyState> {
  if (!global.__heartRemedyReady) {
    global.__heartRemedyReady = (async () => {
      const engine: ReadyState["engine"] = postgresUrl() ? "postgres" : "sqlite";
      const db = engine === "postgres" ? await openPostgres() : await openSqlite();
      await prepare(db);
      return { db, engine };
    })().catch((error) => {
      global.__heartRemedyReady = undefined;
      throw error;
    });
  }
  return global.__heartRemedyReady;
}

export async function getDb(): Promise<Queryable> {
  const tx = txStore.getStore();
  if (tx) return tx;
  const state = await ready();
  return state.db;
}

export async function withTransaction<T>(fn: (db: Queryable) => Promise<T>): Promise<T> {
  const state = await ready();
  if (state.engine === "sqlite") {
    return withSqliteLock(async () => {
      const db = state.db;
      await db.exec("BEGIN");
      try {
        const result = await txStore.run(db, () => fn(db));
        await db.exec("COMMIT");
        return result;
      } catch (error) {
        await db.exec("ROLLBACK");
        throw error;
      }
    });
  }

  const pool = global.__heartRemedyPool;
  if (!pool) throw new Error("Postgres is not ready.");
  const client = await pool.connect();
  const tx = postgresQueryable(client);
  try {
    await client.query("BEGIN");
    const result = await txStore.run(tx, () => fn(tx));
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export function nowIso() {
  return new Date().toISOString();
}

export function newId() {
  return crypto.randomUUID();
}

export async function bumpSync() {
  const db = await getDb();
  const current = Number(
    (await db.get<{ value: string }>("SELECT value FROM meta WHERE key = 'sync_revision'"))?.value ?? "0",
  );
  await db.run(
    "INSERT INTO meta(key, value) VALUES('sync_revision', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    [String(current + 1)],
  );
  return current + 1;
}

export async function getSyncRevision() {
  const db = await getDb();
  return Number(
    (await db.get<{ value: string }>("SELECT value FROM meta WHERE key = 'sync_revision'"))?.value ?? "0",
  );
}

export async function getAuthSecret() {
  const fromEnv = process.env.AUTH_SECRET?.trim();
  if (fromEnv) return fromEnv;
  const db = await getDb();
  const existing = await db.get<{ value: string }>("SELECT value FROM meta WHERE key = 'auth_secret'");
  if (existing?.value) return existing.value;
  const secret = randomBytes(32).toString("hex");
  await db.run("INSERT INTO meta(key, value) VALUES('auth_secret', ?) ON CONFLICT(key) DO NOTHING", [secret]);
  const saved = await db.get<{ value: string }>("SELECT value FROM meta WHERE key = 'auth_secret'");
  return saved?.value ?? secret;
}

export async function saveUpload(bytes: Buffer, contentType: string) {
  const db = await getDb();
  const id = newId();
  await db.run("INSERT INTO uploads (id, content_type, bytes, created_at) VALUES (?, ?, ?, ?)", [
    id,
    contentType,
    bytes,
    nowIso(),
  ]);
  return id;
}

export async function getUpload(id: string) {
  const db = await getDb();
  const row = await db.get<{ content_type: string; bytes: Buffer | Uint8Array }>(
    "SELECT content_type, bytes FROM uploads WHERE id = ?",
    [id],
  );
  if (!row) return null;
  const bytes = Buffer.isBuffer(row.bytes) ? row.bytes : Buffer.from(row.bytes);
  return { contentType: row.content_type, bytes };
}

export type { QueryResultRow };
