import Database from "better-sqlite3";
import fs from "fs";
import path from "path";
import { seedIfNeeded } from "./seed";

export function dataDir() {
  if (process.env.HEART_REMEDY_DATA_DIR) return process.env.HEART_REMEDY_DATA_DIR;
  if (process.env.VERCEL) return "/tmp/heart-remedy-data";
  return path.join(process.cwd(), "data");
}

const dbPath = () => path.join(dataDir(), "heart-remedy.db");

declare global {
  var __heartRemedyDb: Database.Database | undefined;
}

function createDb() {
  fs.mkdirSync(dataDir(), { recursive: true });
  const db = new Database(dbPath());
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  migrate(db);
  ensureSettingsColumns(db);
  seedIfNeeded(db);
  db.prepare(
    "UPDATE settings SET tagline = ? WHERE tagline = ?",
  ).run("Emotion Code healing", "Gentle Emotion Code healing for a lighter heart.");
  db.prepare(
    "UPDATE settings SET seal_path = ? WHERE seal_path = ?",
  ).run("/seal/official-seal.png", "/seal.svg");
  return db;
}

function ensureSettingsColumns(db: Database.Database) {
  const columns = db.prepare("PRAGMA table_info(settings)").all() as { name: string }[];
  if (!columns.some((column) => column.name === "photo_path")) {
    db.exec("ALTER TABLE settings ADD COLUMN photo_path TEXT NOT NULL DEFAULT '/profile/madelyn-profile.jpg'");
  }
  if (!columns.some((column) => column.name === "docket_key_sha256")) {
    db.exec("ALTER TABLE settings ADD COLUMN docket_key_sha256 TEXT NOT NULL DEFAULT ''");
  }
  const bookingColumns = db.prepare("PRAGMA table_info(bookings)").all() as { name: string }[];
  if (bookingColumns.length && !bookingColumns.some((column) => column.name === "updated_at")) {
    db.exec("ALTER TABLE bookings ADD COLUMN updated_at TEXT NOT NULL DEFAULT ''");
  }
  if (bookingColumns.length && !bookingColumns.some((column) => column.name === "notes")) {
    db.exec("ALTER TABLE bookings ADD COLUMN notes TEXT NOT NULL DEFAULT ''");
  }
  if (bookingColumns.length) {
    db.prepare("UPDATE bookings SET updated_at = created_at WHERE updated_at = '' OR updated_at IS NULL").run();
  }
}

function migrate(db: Database.Database) {
  db.exec(`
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
      cutoff_minute INTEGER NOT NULL DEFAULT 0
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

    CREATE INDEX IF NOT EXISTS idx_bookings_date ON bookings(local_date, status);
    CREATE INDEX IF NOT EXISTS idx_messages_client ON messages(client_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_sessions_client ON session_records(client_id, local_date);
  `);
}

export function getDb() {
  if (!global.__heartRemedyDb) {
    global.__heartRemedyDb = createDb();
  }
  return global.__heartRemedyDb;
}

export function nowIso() {
  return new Date().toISOString();
}

export function newId() {
  return crypto.randomUUID();
}

export function bumpSync(db = getDb()) {
  const current = Number(
    (db.prepare("SELECT value FROM meta WHERE key = 'sync_revision'").get() as { value: string } | undefined)
      ?.value ?? "0",
  );
  db.prepare(
    "INSERT INTO meta(key, value) VALUES('sync_revision', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
  ).run(String(current + 1));
  return current + 1;
}

export function getSyncRevision(db = getDb()) {
  return Number(
    (db.prepare("SELECT value FROM meta WHERE key = 'sync_revision'").get() as { value: string } | undefined)
      ?.value ?? "0",
  );
}
