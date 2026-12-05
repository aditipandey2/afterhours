import crypto from 'crypto';
import { many, run } from './db';
import type { SocialGoal } from './http';
import { nowIso } from './http';
import { hostStatsFor, interestNames } from './people';

export type IntentInput = {
  userId: string;
  socialGoal: SocialGoal;
  budgetInr: number | null;
  city: string;
  neighborhood: string | null;
  category: string | null;
  windowStart: string;
  windowEnd: string;
  note: string | null;
};

type Candidate = {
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
  going_count: number;
};

export type AttendeePreview = {
  id: string;
  name: string;
  verified: boolean;
  sharedInterests: string[];
};

export type Plan = {
  score: number;
  reasons: string[];
  event: {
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
    host: { id: string; name: string; verified: boolean; rating: number | null };
    attendees: AttendeePreview[];
  };
};

export function saveIntent(input: IntentInput): { id: string } {
  const id = crypto.randomUUID();
  const now = nowIso();
  run(`UPDATE intents SET status = 'expired' WHERE user_id = ? AND status = 'open'`, input.userId);
  run(
    `INSERT INTO intents (
      id, user_id, social_goal, budget_inr, city, neighborhood, category,
      window_start, window_end, note, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)`,
    id,
    input.userId,
    input.socialGoal,
    input.budgetInr,
    input.city,
    input.neighborhood,
    input.category,
    input.windowStart,
    input.windowEnd,
    input.note,
    now,
  );
  return { id };
}

export function recommend(input: IntentInput): Plan[] {
  const params: Array<string | number> = [input.city, input.windowStart, input.windowEnd, input.userId, input.userId];
  let budgetClause = '';
  if (input.budgetInr != null) {
    budgetClause = 'AND e.price_inr <= ?';
    params.push(input.budgetInr);
  }

  const candidates = many<Candidate>(
    `SELECT e.id, e.title, e.description, e.category, e.city, e.neighborhood, e.venue_name,
            e.travel_minutes, e.starts_at, e.ends_at, e.price_inr, e.capacity, e.host_id,
            u.name AS host_name, u.verified AS host_verified,
            (SELECT COUNT(*) FROM event_members m WHERE m.event_id = e.id AND m.status = 'joined') AS going_count
     FROM events e
     JOIN users u ON u.id = e.host_id
     WHERE e.status = 'scheduled'
       AND e.city = ?
       AND e.starts_at >= ?
       AND e.starts_at <= ?
       AND e.host_id <> ?
       AND NOT EXISTS (
         SELECT 1 FROM event_members mine
         WHERE mine.event_id = e.id AND mine.user_id = ? AND mine.status = 'joined'
       )
       ${budgetClause}
     ORDER BY e.starts_at ASC
     LIMIT 40`,
    ...params,
  ).filter((event) => Number(event.going_count) < event.capacity);

  const mine = new Set(interestNames(input.userId));
  const tried = new Set(
    many<{ category: string }>(
      `SELECT DISTINCT e.category FROM event_members m
       JOIN events e ON e.id = m.event_id
       WHERE m.user_id = ? AND m.status = 'joined' AND e.status = 'completed'`,
      input.userId,
    ).map((row) => row.category),
  );
  const friendIds = new Set(connectionIds(input.userId));
  const stats = hostStatsFor(candidates.map((event) => event.host_id));

  const ranked = candidates.map((event) => {
    const attendees = attendeePreviews(event.id, event.host_id, mine);
    const sharedPeople = attendees.filter((person) => person.sharedInterests.length > 0);
    const friendsGoing = attendees.filter((person) => friendIds.has(person.id));
    const reasons: string[] = [];
    let score = 0;

    if (input.neighborhood && event.neighborhood === input.neighborhood) {
      score += 40;
      reasons.push(`In ${event.neighborhood}, about ${event.travel_minutes} minutes away`);
    } else {
      score += Math.max(0, 24 - event.travel_minutes);
      reasons.push(`About ${event.travel_minutes} minutes away in ${event.neighborhood}`);
    }

    if (input.budgetInr != null) {
      score += 12;
      reasons.push(`₹${event.price_inr}, inside your ₹${input.budgetInr} budget`);
    }

    if (input.category && event.category === input.category) {
      score += 28;
      reasons.push(`Matches the kind of plan you asked for`);
    } else if (input.socialGoal === 'try_something_new' && !tried.has(event.category)) {
      score += 26;
      reasons.push(`You have not tried a ${event.category} on AfterHours yet`);
    }

    if (sharedPeople.length > 0) {
      score += sharedPeople.length * 10;
      reasons.push(
        `${sharedPeople.length} ${sharedPeople.length === 1 ? 'person' : 'people'} going share your interests`,
      );
    }

    if (friendsGoing.length > 0 && (input.socialGoal === 'regular_group' || input.socialGoal === 'activity_partners')) {
      score += 24;
      reasons.push(`${friendsGoing[0].name} is already going`);
    } else if (friendsGoing.length > 0) {
      score += 8;
    }

    const rating = stats.get(event.host_id)?.rating ?? null;
    if (rating != null) score += rating * 4;
    if (event.host_verified) score += 6;
    if (event.capacity <= 8) {
      score += 8;
      reasons.push(`Small group of ${event.capacity}`);
    }
    if (input.socialGoal === 'meet_new_people' && attendees.length >= 2) score += 10;

    return { event, attendees, score, reasons: reasons.slice(0, 4), rating };
  });

  ranked.sort((a, b) => b.score - a.score || a.event.starts_at.localeCompare(b.event.starts_at));

  return ranked.slice(0, 3).map((item) => ({
    score: item.score,
    reasons: item.reasons,
    event: {
      id: item.event.id,
      title: item.event.title,
      description: item.event.description,
      category: item.event.category,
      city: item.event.city,
      neighborhood: item.event.neighborhood,
      venueName: item.event.venue_name,
      travelMinutes: item.event.travel_minutes,
      startsAt: item.event.starts_at,
      endsAt: item.event.ends_at,
      priceInr: item.event.price_inr,
      capacity: item.event.capacity,
      spotsLeft: item.event.capacity - Number(item.event.going_count),
      goingCount: Number(item.event.going_count),
      host: {
        id: item.event.host_id,
        name: item.event.host_name,
        verified: Boolean(item.event.host_verified),
        rating: item.rating,
      },
      attendees: item.attendees,
    },
  }));

  function connectionIds(userId: string): string[] {
    return many<{ other_id: string }>(
      `SELECT CASE WHEN user_low = ? THEN user_high ELSE user_low END AS other_id
       FROM connections WHERE user_low = ? OR user_high = ?`,
      userId,
      userId,
      userId,
    ).map((row) => row.other_id);
  }
}

function attendeePreviews(eventId: string, hostId: string, mine: Set<string>): AttendeePreview[] {
  const rows = many<{ id: string; name: string; verified: number; interest: string | null }>(
    `SELECT u.id, u.name, u.verified, i.name AS interest
     FROM event_members m
     JOIN users u ON u.id = m.user_id
     LEFT JOIN user_interests ui ON ui.user_id = u.id
     LEFT JOIN interests i ON i.id = ui.interest_id
     WHERE m.event_id = ? AND m.status = 'joined' AND m.user_id <> ?
     ORDER BY u.name`,
    eventId,
    hostId,
  );
  const byId = new Map<string, AttendeePreview>();
  for (const row of rows) {
    const current = byId.get(row.id) ?? {
      id: row.id,
      name: row.name,
      verified: Boolean(row.verified),
      sharedInterests: [],
    };
    if (row.interest && mine.has(row.interest) && !current.sharedInterests.includes(row.interest)) {
      current.sharedInterests.push(row.interest);
    }
    byId.set(row.id, current);
  }
  return [...byId.values()];
}
