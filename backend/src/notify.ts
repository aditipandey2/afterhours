import crypto from 'crypto';
import { run } from './db';
import { nowIso } from './http';

export function notify(userId: string, type: string, payload: Record<string, unknown>): void {
  run(
    `INSERT INTO notifications (id, user_id, type, payload, created_at) VALUES (?, ?, ?, ?, ?)`,
    crypto.randomUUID(),
    userId,
    type,
    JSON.stringify(payload),
    nowIso(),
  );
}
