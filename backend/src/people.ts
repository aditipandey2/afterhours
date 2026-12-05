import crypto from 'crypto';
import { many, one, run } from './db';
import { HttpError, nowIso, round1 } from './http';
import { notify } from './notify';

export type HostStats = { rating: number | null; reviews: number; hosted: number };

export function interestNames(userId: string): string[] {
  return many<{ name: string }>(
    `SELECT i.name FROM user_interests ui
     JOIN interests i ON i.id = ui.interest_id
     WHERE ui.user_id = ?
     ORDER BY i.name`,
    userId,
  ).map((row) => row.name);
}

export function hostStats(hostId: string): HostStats {
  const rating = one<{ rating: number | null; reviews: number }>(
    `SELECT AVG(r.host_rating) AS rating, COUNT(r.user_id) AS reviews
     FROM event_reviews r
     JOIN events e ON e.id = r.event_id
     WHERE e.host_id = ?`,
    hostId,
  );
  const hosted = one<{ n: number }>(
    `SELECT COUNT(*) AS n FROM events WHERE host_id = ? AND status = 'completed'`,
    hostId,
  );
  return {
    rating: rating?.rating == null ? null : round1(Number(rating.rating)),
    reviews: Number(rating?.reviews ?? 0),
    hosted: Number(hosted?.n ?? 0),
  };
}

export function hostStatsFor(hostIds: string[]): Map<string, HostStats> {
  const unique = [...new Set(hostIds)];
  const map = new Map<string, HostStats>();
  if (unique.length === 0) return map;
  const marks = unique.map(() => '?').join(',');
  const ratings = many<{ hostId: string; rating: number | null; reviews: number }>(
    `SELECT e.host_id AS hostId, AVG(r.host_rating) AS rating, COUNT(r.user_id) AS reviews
     FROM events e
     LEFT JOIN event_reviews r ON r.event_id = e.id
     WHERE e.host_id IN (${marks})
     GROUP BY e.host_id`,
    ...unique,
  );
  const hosted = many<{ hostId: string; n: number }>(
    `SELECT host_id AS hostId, COUNT(*) AS n FROM events
     WHERE status = 'completed' AND host_id IN (${marks})
     GROUP BY host_id`,
    ...unique,
  );
  for (const id of unique) map.set(id, { rating: null, reviews: 0, hosted: 0 });
  for (const row of ratings) {
    const current = map.get(row.hostId)!;
    current.reviews = Number(row.reviews);
    current.rating = row.rating == null ? null : round1(Number(row.rating));
  }
  for (const row of hosted) map.get(row.hostId)!.hosted = Number(row.n);
  return map;
}

export function orderedPair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}

export function findConnection(a: string, b: string): { id: string; repeat_count: number } | undefined {
  const [low, high] = orderedPair(a, b);
  return one(
    `SELECT id, repeat_count FROM connections WHERE user_low = ? AND user_high = ?`,
    low,
    high,
  );
}

export function ensureConnection(a: string, b: string, sourceEventId: string): { id: string; created: boolean } {
  if (a === b) throw new HttpError(400, 'INVALID_CONNECTION', 'Choose someone else');
  const existing = findConnection(a, b);
  const now = nowIso();
  if (existing) {
    run(`UPDATE connections SET last_interaction_at = ? WHERE id = ?`, now, existing.id);
    return { id: existing.id, created: false };
  }
  const [low, high] = orderedPair(a, b);
  const id = crypto.randomUUID();
  run(
    `INSERT INTO connections (id, user_low, user_high, source_event_id, repeat_count, created_at, last_interaction_at)
     VALUES (?, ?, ?, ?, 0, ?, ?)`,
    id,
    low,
    high,
    sourceEventId,
    now,
    now,
  );
  notify(a, 'connection_created', { userId: b, eventId: sourceEventId });
  notify(b, 'connection_created', { userId: a, eventId: sourceEventId });
  return { id, created: true };
}

/** When two people who already connected show up to another experience together. */
export function noteRepeat(userId: string, eventId: string): void {
  const others = many<{ user_id: string }>(
    `SELECT user_id FROM event_members WHERE event_id = ? AND status = 'joined' AND user_id <> ?`,
    eventId,
    userId,
  );
  const now = nowIso();
  for (const other of others) {
    const connection = findConnection(userId, other.user_id);
    if (!connection) continue;
    const inserted = run(
      `INSERT OR IGNORE INTO connection_repeats (connection_id, event_id) VALUES (?, ?)`,
      connection.id,
      eventId,
    );
    if (inserted.changes === 1) {
      run(
        `UPDATE connections SET repeat_count = repeat_count + 1, last_interaction_at = ? WHERE id = ?`,
        now,
        connection.id,
      );
    }
  }
}

export function isMember(eventId: string, userId: string): boolean {
  const row = one<{ status: string }>(
    `SELECT status FROM event_members WHERE event_id = ? AND user_id = ?`,
    eventId,
    userId,
  );
  return row?.status === 'joined';
}
