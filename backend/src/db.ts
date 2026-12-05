import fs from 'fs';
import path from 'path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { seedIfEmpty } from './seed';

export type SqlValue = SQLInputValue;

let database: DatabaseSync | null = null;

export function databasePath(): string {
  return process.env.DATABASE_PATH ?? path.resolve(__dirname, '../../database/afterhours.sqlite');
}

export function openDatabase(file = databasePath()): DatabaseSync {
  if (database) return database;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  database = new DatabaseSync(file);
  database.exec('PRAGMA journal_mode = WAL;');
  database.exec('PRAGMA foreign_keys = ON;');
  const schema = fs.readFileSync(path.resolve(__dirname, '../../database/schema.sql'), 'utf8');
  database.exec(schema);
  seedIfEmpty();
  return database;
}

export function closeDatabase(): void {
  database?.close();
  database = null;
}

function sql(): DatabaseSync {
  return database ?? openDatabase();
}

export function one<T>(statement: string, ...params: SqlValue[]): T | undefined {
  return sql().prepare(statement).get(...params) as T | undefined;
}

export function many<T>(statement: string, ...params: SqlValue[]): T[] {
  return sql().prepare(statement).all(...params) as T[];
}

export function run(statement: string, ...params: SqlValue[]): { changes: number } {
  const result = sql().prepare(statement).run(...params);
  return { changes: Number(result.changes) };
}

export function transaction<T>(fn: () => T): T {
  const db = sql();
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
