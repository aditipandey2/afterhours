import crypto from 'crypto';
import { many, one, run, transaction } from './db';
import { HttpError, nowIso, round1, type Category } from './http';
import { notify } from './notify';
import { ensureConnection, hostStats, hostStatsFor, interestNames, isMember, noteRepeat } from './people';

type EventRow = {
  id: string;
  title: string;
  description: string | null;
  category: string;
  city: string;
  neighborhood: string;
  venue_name: string | null;
  travel_minutes: number;
  starts_at: string;
  ends_at: string | null;
  price_inr: number;
  capacity: number;
  host_id: string;
  host_name: string;
  host_verified: number;
  community_id: string | null;
  status: string;
  going_count: number;
};

export type EventView = {
  id: string;
  title: string;
  description: string | null;
  category: string;
  city: string;
  neighborhood: string;
  venueName: string | null;
  travelMinutes: number;
  startsAt: string;
  endsAt: string | null;
  priceInr: number;
  capacity: number;
  spotsLeft: number;
  goingCount: number;
  status: string;
  host: { id: string; name: string; verified: boolean; rating: number | null; hostedCount: number };
  attendees?: Array<{ id: string; name: string; verified: boolean; sharedInterests: string[] }>;
  membership?: { status: string; attended: boolean | null } | null;
};

const EVENT_SELECT = `
  SELECT e.id, e.title, e.description, e.category, e.city, e.neighborhood, e.venue_name,
         e.travel_minutes, e.starts_at, e.ends_at, e.price_inr, e.capacity, e.host_id,
         e.community_id, e.status, u.name AS host_name, u.verified AS host_verified,
         (SELECT COUNT(*) FROM event_members m WHERE m.event_id = e.id AND m.status = 'joined') AS going_count
  FROM events e
  JOIN users u ON u.id = e.host_id
`;

function present(row: EventRow, stats: { rating: number | null; hosted: number }): EventView {
  const going = Number(row.going_count);
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    category: row.category,
    city: row.city,
    neighborhood: row.neighborhood,
    venueName: row.venue_name,
    travelMinutes: row.travel_minutes,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    priceInr: row.price_inr,
    capacity: row.capacity,
    spotsLeft: Math.max(0, row.capacity - going),
    goingCount: going,
    status: row.status,
    host: {
      id: row.host_id,
      name: row.host_name,
      verified: Boolean(row.host_verified),
      rating: stats.rating,
      hostedCount: stats.hosted,
    },
  };
}

export function listEvents(filters: {
  city?: string;
  neighborhood?: string;
  category?: string;
  maxPrice?: number;
  q?: string;
}): EventView[] {
  const where: string[] = ["e.status = 'scheduled'"];
  const params: Array<string | number> = [];
  if (filters.city) {
    where.push('e.city = ?');
    params.push(filters.city);
  }
  if (filters.neighborhood) {
    where.push('e.neighborhood = ?');
    params.push(filters.neighborhood);
  }
  if (filters.category) {
    where.push('e.category = ?');
    params.push(filters.category);
  }
  if (filters.maxPrice != null) {
    where.push('e.price_inr <= ?');
    params.push(filters.maxPrice);
  }
  if (filters.q) {
    where.push('(e.title LIKE ? OR e.description LIKE ?)');
    const like = `%${filters.q.replace(/[%_]/g, '')}%`;
    params.push(like, like);
  }
  const rows = many<EventRow>(
    `${EVENT_SELECT} WHERE ${where.join(' AND ')} ORDER BY e.starts_at ASC LIMIT 50`,
    ...params,
  );
  const stats = hostStatsFor(rows.map((row) => row.host_id));
  return rows.map((row) => present(row, stats.get(row.host_id) ?? { rating: null, hosted: 0 }));
}

export function recordView(eventId: string, userId: string): void {
  run(
    `INSERT OR IGNORE INTO event_views (event_id, user_id, viewed_at) VALUES (?, ?, ?)`,
    eventId,
    userId,
    nowIso(),
  );
}

export function getEvent(eventId: string, viewerId?: string): EventView {
  const row = one<EventRow>(`${EVENT_SELECT} WHERE e.id = ?`, eventId);
  if (!row) throw new HttpError(404, 'EVENT_NOT_FOUND', 'Experience not found');
  const stats = hostStats(row.host_id);
  const event = present(row, stats);
  const mine = new Set(viewerId ? interestNames(viewerId) : []);
  const people = many<{ id: string; name: string; verified: number; interest: string | null }>(
    `SELECT u.id, u.name, u.verified, i.name AS interest
     FROM event_members m
     JOIN users u ON u.id = m.user_id
     LEFT JOIN user_interests ui ON ui.user_id = u.id
     LEFT JOIN interests i ON i.id = ui.interest_id
     WHERE m.event_id = ? AND m.status = 'joined' AND u.id <> ?
     ORDER BY u.name`,
    eventId,
    row.host_id,
  );
  const attendees = new Map<string, { id: string; name: string; verified: boolean; sharedInterests: string[] }>();
  for (const person of people) {
    const current = attendees.get(person.id) ?? {
      id: person.id,
      name: person.name,
      verified: Boolean(person.verified),
      sharedInterests: [],
    };
    if (person.interest && mine.has(person.interest)) current.sharedInterests.push(person.interest);
    attendees.set(person.id, current);
  }
  event.attendees = [...attendees.values()];
  if (viewerId) {
    const membership = one<{ status: string; attended: number | null }>(
      `SELECT status, attended FROM event_members WHERE event_id = ? AND user_id = ?`,
      eventId,
      viewerId,
    );
    event.membership = membership
      ? { status: membership.status, attended: membership.attended == null ? null : Boolean(membership.attended) }
      : null;
  }
  return event;
}

export function createEvent(hostId: string, input: {
  title: string;
  description: string | null;
  category: Category;
  city: string;
  neighborhood: string;
  venueName: string | null;
  travelMinutes: number;
  startsAt: string;
  endsAt: string | null;
  priceInr: number;
  capacity: number;
  communityId: string | null;
}): EventView {
  return transaction(() => {
    const id = crypto.randomUUID();
    const now = nowIso();
    run(
      `INSERT INTO events (
        id, title, description, category, city, neighborhood, venue_name, travel_minutes,
        starts_at, ends_at, price_inr, capacity, host_id, community_id, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'scheduled', ?)`,
      id,
      input.title,
      input.description,
      input.category,
      input.city,
      input.neighborhood,
      input.venueName,
      input.travelMinutes,
      input.startsAt,
      input.endsAt,
      input.priceInr,
      input.capacity,
      hostId,
      input.communityId,
      now,
    );
    run(
      `INSERT INTO event_members (event_id, user_id, status, joined_at) VALUES (?, ?, 'joined', ?)`,
      id,
      hostId,
      now,
    );
    return getEvent(id, hostId);
  });
}

export function joinEvent(userId: string, eventId: string, intentId?: string): { status: string } {
  return transaction(() => {
    const event = one<{ status: string; capacity: number; host_id: string }>(
      `SELECT status, capacity, host_id FROM events WHERE id = ?`,
      eventId,
    );
    if (!event) throw new HttpError(404, 'EVENT_NOT_FOUND', 'Experience not found');
    if (event.status !== 'scheduled') throw new HttpError(409, 'EVENT_CLOSED', 'This experience is not open');
    if (event.host_id === userId) return { status: 'joined' };

    const existing = one<{ status: string }>(
      `SELECT status FROM event_members WHERE event_id = ? AND user_id = ?`,
      eventId,
      userId,
    );
    if (existing?.status === 'joined' || existing?.status === 'waitlisted') return { status: existing.status };

    const going = Number(one<{ n: number }>(
      `SELECT COUNT(*) AS n FROM event_members WHERE event_id = ? AND status = 'joined'`,
      eventId,
    )?.n ?? 0);
    const status = going >= event.capacity ? 'waitlisted' : 'joined';
    const now = nowIso();
    if (existing) {
      run(
        `UPDATE event_members SET status = ?, joined_at = ? WHERE event_id = ? AND user_id = ?`,
        status,
        now,
        eventId,
        userId,
      );
    } else {
      run(
        `INSERT INTO event_members (event_id, user_id, status, joined_at) VALUES (?, ?, ?, ?)`,
        eventId,
        userId,
        status,
        now,
      );
    }
    if (status === 'joined') {
      noteRepeat(userId, eventId);
      notify(event.host_id, 'event_join', { eventId, userId });
    } else {
      notify(userId, 'event_waitlisted', { eventId });
    }
    if (intentId) {
      run(
        `UPDATE intents SET status = 'planned', planned_event_id = ?
         WHERE id = ? AND user_id = ? AND status = 'open'`,
        eventId,
        intentId,
        userId,
      );
    }
    return { status };
  });
}

export function leaveEvent(userId: string, eventId: string): { status: string } {
  return transaction(() => {
    const event = one<{ host_id: string }>(`SELECT host_id FROM events WHERE id = ?`, eventId);
    if (!event) throw new HttpError(404, 'EVENT_NOT_FOUND', 'Experience not found');
    if (event.host_id === userId) throw new HttpError(409, 'HOST_CANNOT_LEAVE', 'Hosts stay with the experience');
    const member = one<{ status: string }>(
      `SELECT status FROM event_members WHERE event_id = ? AND user_id = ?`,
      eventId,
      userId,
    );
    if (!member || member.status === 'cancelled') return { status: 'cancelled' };
    run(
      `UPDATE event_members SET status = 'cancelled' WHERE event_id = ? AND user_id = ?`,
      eventId,
      userId,
    );
    if (member.status === 'joined') {
      const next = one<{ user_id: string }>(
        `SELECT user_id FROM event_members
         WHERE event_id = ? AND status = 'waitlisted'
         ORDER BY joined_at ASC LIMIT 1`,
        eventId,
      );
      if (next) {
        run(
          `UPDATE event_members SET status = 'joined', joined_at = ? WHERE event_id = ? AND user_id = ?`,
          nowIso(),
          eventId,
          next.user_id,
        );
        noteRepeat(next.user_id, eventId);
        notify(next.user_id, 'event_promoted', { eventId });
      }
    }
    return { status: 'cancelled' };
  });
}

export function checkIn(userId: string, eventId: string): { attended: true } {
  const member = one<{ status: string }>(
    `SELECT status FROM event_members WHERE event_id = ? AND user_id = ?`,
    eventId,
    userId,
  );
  if (!member || member.status !== 'joined') throw new HttpError(403, 'NOT_A_MEMBER', 'Join this experience first');
  run(
    `UPDATE event_members SET attended = 1, checked_in_at = ? WHERE event_id = ? AND user_id = ?`,
    nowIso(),
    eventId,
    userId,
  );
  return { attended: true };
}

export function markAttendance(hostId: string, eventId: string, userId: string, attended: boolean): void {
  const event = one<{ host_id: string }>(`SELECT host_id FROM events WHERE id = ?`, eventId);
  if (!event) throw new HttpError(404, 'EVENT_NOT_FOUND', 'Experience not found');
  if (event.host_id !== hostId) throw new HttpError(403, 'HOST_ONLY', 'Only the host can mark attendance');
  const member = one(`SELECT 1 AS ok FROM event_members WHERE event_id = ? AND user_id = ? AND status = 'joined'`, eventId, userId);
  if (!member) throw new HttpError(404, 'NOT_A_MEMBER', 'That person is not in this experience');
  run(
    `UPDATE event_members SET attended = ?, checked_in_at = ? WHERE event_id = ? AND user_id = ?`,
    attended ? 1 : 0,
    attended ? nowIso() : null,
    eventId,
    userId,
  );
}

export function completeEvent(hostId: string, eventId: string): { status: 'completed' } {
  return transaction(() => {
    const event = one<{ host_id: string; status: string }>(
      `SELECT host_id, status FROM events WHERE id = ?`,
      eventId,
    );
    if (!event) throw new HttpError(404, 'EVENT_NOT_FOUND', 'Experience not found');
    if (event.host_id !== hostId) throw new HttpError(403, 'HOST_ONLY', 'Only the host can close the experience');
    if (event.status === 'completed') return { status: 'completed' };
    run(`UPDATE events SET status = 'completed' WHERE id = ?`, eventId);
    const members = many<{ user_id: string }>(
      `SELECT user_id FROM event_members WHERE event_id = ? AND status = 'joined' AND user_id <> ?`,
      eventId,
      hostId,
    );
    for (const member of members) notify(member.user_id, 'post_event', { eventId });
    return { status: 'completed' };
  });
}

export function submitFeedback(
  userId: string,
  eventId: string,
  input: { hostRating: number; experienceRating: number; comment: string | null; meetAgainUserIds: string[] },
): { connections: string[] } {
  return transaction(() => {
    const event = one<{ status: string }>(`SELECT status FROM events WHERE id = ?`, eventId);
    if (!event) throw new HttpError(404, 'EVENT_NOT_FOUND', 'Experience not found');
    if (event.status !== 'completed') {
      throw new HttpError(409, 'EVENT_NOT_COMPLETE', 'Feedback opens after the experience');
    }
    if (!isMember(eventId, userId)) throw new HttpError(403, 'NOT_A_MEMBER', 'You were not in this experience');
    if (![1, 2, 3, 4, 5].includes(input.hostRating) || ![1, 2, 3, 4, 5].includes(input.experienceRating)) {
      throw new HttpError(400, 'INVALID_RATING', 'Ratings are from 1 to 5');
    }

    const fellows = new Set(
      many<{ user_id: string }>(
        `SELECT user_id FROM event_members WHERE event_id = ? AND status = 'joined' AND user_id <> ?`,
        eventId,
        userId,
      ).map((row) => row.user_id),
    );
    const picks = [...new Set(input.meetAgainUserIds)];
    for (const pick of picks) {
      if (!fellows.has(pick)) throw new HttpError(400, 'NOT_AN_ATTENDEE', 'You can only choose people who were there');
    }

    const now = nowIso();
    run(
      `INSERT INTO event_reviews (event_id, user_id, host_rating, experience_rating, comment, created_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(event_id, user_id) DO UPDATE SET
         host_rating = excluded.host_rating,
         experience_rating = excluded.experience_rating,
         comment = excluded.comment`,
      eventId,
      userId,
      input.hostRating,
      input.experienceRating,
      input.comment,
      now,
    );

    const connections: string[] = [];
    for (const pick of picks) {
      run(
        `INSERT OR IGNORE INTO meet_again (event_id, from_user_id, to_user_id, created_at) VALUES (?, ?, ?, ?)`,
        eventId,
        userId,
        pick,
        now,
      );
      const reverse = one(
        `SELECT 1 AS ok FROM meet_again WHERE event_id = ? AND from_user_id = ? AND to_user_id = ?`,
        eventId,
        pick,
        userId,
      );
      if (reverse) {
        const link = ensureConnection(userId, pick, eventId);
        if (link.created) connections.push(pick);
      } else {
        notify(pick, 'meet_again', { eventId, fromUserId: userId });
      }
    }
    return { connections };
  });
}

export function myExperiences(userId: string) {
  const rows = many<EventRow & { attended: number | null }>(
    `SELECT e.id, e.title, e.description, e.category, e.city, e.neighborhood, e.venue_name,
            e.travel_minutes, e.starts_at, e.ends_at, e.price_inr, e.capacity, e.host_id,
            e.community_id, e.status, u.name AS host_name, u.verified AS host_verified,
            (SELECT COUNT(*) FROM event_members em WHERE em.event_id = e.id AND em.status = 'joined') AS going_count,
            m.attended AS attended
     FROM event_members m
     JOIN events e ON e.id = m.event_id
     JOIN users u ON u.id = e.host_id
     WHERE m.user_id = ? AND m.status = 'joined'
     ORDER BY e.starts_at DESC`,
    userId,
  );
  const stats = hostStatsFor(rows.map((row) => row.host_id));
  return rows.map((row) => {
    const event = present(row, stats.get(row.host_id) ?? { rating: null, hosted: 0 });
    const fellows = row.status === 'completed'
      ? many<{ id: string; name: string }>(
          `SELECT u.id, u.name FROM event_members m
           JOIN users u ON u.id = m.user_id
           WHERE m.event_id = ? AND m.status = 'joined' AND u.id <> ?
           ORDER BY u.name`,
          row.id,
          userId,
        )
      : [];
    return {
      ...event,
      attended: row.attended == null ? null : Boolean(row.attended),
      fellows,
    };
  });
}

export function listMessages(scope: { eventId?: string; communityId?: string }, userId: string) {
  if (scope.eventId) {
    if (!isMember(scope.eventId, userId)) throw new HttpError(403, 'NOT_A_MEMBER', 'Join to read this chat');
    return many(
      `SELECT m.id, m.body, m.created_at AS createdAt, u.id AS senderId, u.name AS senderName
       FROM messages m JOIN users u ON u.id = m.sender_id
       WHERE m.event_id = ? ORDER BY m.created_at ASC LIMIT 100`,
      scope.eventId,
    );
  }
  const member = one(
    `SELECT 1 AS ok FROM community_members WHERE community_id = ? AND user_id = ?`,
    scope.communityId!,
    userId,
  );
  if (!member) throw new HttpError(403, 'NOT_A_MEMBER', 'Join to read this chat');
  return many(
    `SELECT m.id, m.body, m.created_at AS createdAt, u.id AS senderId, u.name AS senderName
     FROM messages m JOIN users u ON u.id = m.sender_id
     WHERE m.community_id = ? ORDER BY m.created_at ASC LIMIT 100`,
    scope.communityId!,
  );
}

export function postMessage(
  userId: string,
  scope: { eventId?: string; communityId?: string },
  body: string,
): { id: string } {
  if (scope.eventId && !isMember(scope.eventId, userId)) {
    throw new HttpError(403, 'NOT_A_MEMBER', 'Join to send a message');
  }
  if (scope.communityId) {
    const member = one(
      `SELECT 1 AS ok FROM community_members WHERE community_id = ? AND user_id = ?`,
      scope.communityId,
      userId,
    );
    if (!member) throw new HttpError(403, 'NOT_A_MEMBER', 'Join to send a message');
  }
  const id = crypto.randomUUID();
  run(
    `INSERT INTO messages (id, event_id, community_id, sender_id, body, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
    id,
    scope.eventId ?? null,
    scope.communityId ?? null,
    userId,
    body,
    nowIso(),
  );
  return { id };
}

export function attendanceRate(userId: string): number | null {
  const row = one<{ joined: number; attended: number }>(
    `SELECT COUNT(*) AS joined,
            SUM(CASE WHEN m.attended = 1 THEN 1 ELSE 0 END) AS attended
     FROM event_members m
     JOIN events e ON e.id = m.event_id
     WHERE m.user_id = ? AND m.status = 'joined' AND e.status = 'completed'`,
    userId,
  );
  if (!row || !Number(row.joined)) return null;
  return round1(Number(row.attended) / Number(row.joined));
}
