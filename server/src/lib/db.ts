/**
 * The server's handle on Kunect's SQLite database (data/kunect.db).
 *
 * - The schema lives in db/migrations and is applied automatically on first use.
 * - better-sqlite3 is synchronous, so a transaction can't interleave with another
 *   request in this process. `tx` also takes the write lock up front (IMMEDIATE),
 *   so two processes sharing the file can't deadlock each other.
 * - Table design and the reasoning behind it: DATABASE.md.
 */
import crypto from "crypto";
import type BetterSqlite3 from "better-sqlite3";
import { openDatabase } from "../../db/database.mjs";

export type Db = BetterSqlite3.Database;

// Kept on globalThis so hot reloads in development reuse one connection.
const g = globalThis as unknown as { __kunectDb?: Db };

export function db(): Db {
  return (g.__kunectDb ??= openDatabase());
}

/** Runs `fn` in one transaction: all of its changes are saved, or none if it throws. */
export function tx<T>(fn: (db: Db) => T): T {
  const handle = db();
  return handle.transaction(() => fn(handle)).immediate();
}

export const newId = () => crypto.randomUUID();
export const now = () => Date.now();
export const iso = (ms: number) => new Date(ms).toISOString();
