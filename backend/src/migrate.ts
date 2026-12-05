import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { pool } from './db';

async function migrate() {
  const directory = path.resolve(process.cwd(),'../database/migrations');
  const files = fs.readdirSync(directory).filter((name) => name.endsWith('.sql')).sort();
  const client = await pool.connect();
  try {
    await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())');
    for (const file of files) {
      const exists = await client.query('SELECT 1 FROM schema_migrations WHERE version=$1',[file]);
      if (exists.rowCount) continue;
      await client.query('BEGIN');
      try {
        await client.query(fs.readFileSync(path.join(directory,file),'utf8'));
        await client.query('INSERT INTO schema_migrations(version) VALUES($1)',[file]);
        await client.query('COMMIT');
        console.log('Applied ' + file);
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    }
  } finally { client.release(); await pool.end(); }
}
migrate().catch((error) => { console.error(error); process.exit(1); });