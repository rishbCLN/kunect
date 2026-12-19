import type BetterSqlite3 from "better-sqlite3";

export function dataDir(): string;
export const MIGRATIONS_DIR: string;
export function migrate(db: BetterSqlite3.Database): string[];
export function openDatabase(file?: string): BetterSqlite3.Database;
