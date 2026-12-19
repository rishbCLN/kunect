// Opens Kunect's SQLite database and brings its schema up to date.
// Used by the server (src/lib/db.ts) and by the scripts in scripts/, so there is one
// definition of where the database lives and how migrations run.
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

/** Folder for the database file. Set KUNECT_DATA_DIR to keep it elsewhere. */
export function dataDir() {
  return process.env.KUNECT_DATA_DIR ? path.resolve(process.env.KUNECT_DATA_DIR) : path.join(process.cwd(), "data");
}

// Written out in full (not via a variable) so the Next.js build can tell exactly which folder is read.
export const MIGRATIONS_DIR = path.join(process.cwd(), "db", "migrations");

/**
 * Applies every migration in db/migrations that hasn't run yet, in order, each in its own
 * transaction. Files are named NNNN_description.sql; a migration never changes once shipped.
 */
export function migrate(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version    INTEGER PRIMARY KEY,
    name       TEXT    NOT NULL,
    applied_at INTEGER NOT NULL
  ) STRICT`);
  const done = new Set(db.prepare("SELECT version FROM schema_migrations").pluck().all());
  const files = fs
    .readdirSync(path.join(process.cwd(), "db", "migrations"))
    .filter((f) => /^\d{4}_[a-z0-9_]+\.sql$/.test(f))
    .sort();
  const applied = [];
  for (const file of files) {
    const version = Number.parseInt(file, 10);
    if (done.has(version)) continue;
    const sql = fs.readFileSync(path.join(process.cwd(), "db", "migrations", file), "utf8");
    db.transaction(() => {
      db.exec(sql);
      db.prepare("INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)").run(version, file, Date.now());
    })();
    applied.push(file);
  }
  return applied;
}

/** Opens (or creates) data/kunect.db with safe settings and an up-to-date schema. */
export function openDatabase(file = path.join(dataDir(), "kunect.db")) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma("journal_mode = WAL"); // readers don't block the writer
  db.pragma("synchronous = NORMAL"); // safe with WAL, and much faster
  db.pragma("foreign_keys = ON"); // SQLite leaves these off unless asked
  db.pragma("busy_timeout = 5000"); // wait for a moment if another process is writing
  migrate(db);
  return db;
}
