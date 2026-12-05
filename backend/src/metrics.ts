import { one } from './db';
import { round1 } from './http';

function ratio(part: number, whole: number): number | null {
  if (!whole) return null;
  return round1(part / whole);
}

export function cityMetrics(city: string) {
  const connections = Number(one<{ n: number }>(
    `SELECT COUNT(*) AS n FROM connections c
     JOIN users a ON a.id = c.user_low
     WHERE a.city = ?`,
    city,
  )?.n ?? 0);

  const repeats = Number(one<{ n: number }>(
    `SELECT COUNT(*) AS n FROM connections c
     JOIN users a ON a.id = c.user_low
     WHERE a.city = ? AND c.repeat_count > 0`,
    city,
  )?.n ?? 0);

  const views = Number(one<{ n: number }>(`SELECT COUNT(*) AS n FROM event_views v JOIN events e ON e.id = v.event_id WHERE e.city = ?`, city)?.n ?? 0);
  const viewedJoins = Number(one<{ n: number }>(
    `SELECT COUNT(*) AS n FROM event_views v
     JOIN event_members m ON m.event_id = v.event_id AND m.user_id = v.user_id AND m.status = 'joined'
     JOIN events e ON e.id = v.event_id
     WHERE e.city = ?`,
    city,
  )?.n ?? 0);

  const joinedPast = Number(one<{ n: number }>(
    `SELECT COUNT(*) AS n FROM event_members m
     JOIN events e ON e.id = m.event_id
     WHERE e.city = ? AND e.status = 'completed' AND m.status = 'joined'`,
    city,
  )?.n ?? 0);
  const attended = Number(one<{ n: number }>(
    `SELECT COUNT(*) AS n FROM event_members m
     JOIN events e ON e.id = m.event_id
     WHERE e.city = ? AND e.status = 'completed' AND m.status = 'joined' AND m.attended = 1`,
    city,
  )?.n ?? 0);

  const completedGroups = Number(one<{ n: number }>(
    `SELECT COUNT(*) AS n FROM events e
     WHERE e.city = ? AND e.status = 'completed'
       AND (SELECT COUNT(*) FROM event_members m WHERE m.event_id = e.id AND m.status = 'joined' AND m.user_id <> e.host_id) >= 2`,
    city,
  )?.n ?? 0);
  const groupsWithConnection = Number(one<{ n: number }>(
    `SELECT COUNT(DISTINCT c.source_event_id) AS n
     FROM connections c
     JOIN events e ON e.id = c.source_event_id
     WHERE e.city = ? AND e.status = 'completed'`,
    city,
  )?.n ?? 0);

  const connectedUsers = Number(one<{ n: number }>(
    `SELECT COUNT(DISTINCT user_id) AS n FROM (
       SELECT user_low AS user_id FROM connections c JOIN users u ON u.id = c.user_low WHERE u.city = ?
       UNION
       SELECT user_high AS user_id FROM connections c JOIN users u ON u.id = c.user_high WHERE u.city = ?
     )`,
    city,
    city,
  )?.n ?? 0);
  const connectedInCommunity = Number(one<{ n: number }>(
    `SELECT COUNT(DISTINCT cm.user_id) AS n FROM community_members cm
     JOIN users u ON u.id = cm.user_id
     WHERE u.city = ? AND cm.user_id IN (
       SELECT user_low FROM connections UNION SELECT user_high FROM connections
     )`,
    city,
  )?.n ?? 0);

  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const retained = Number(one<{ n: number }>(
    `SELECT COUNT(DISTINCT u.id) AS n FROM users u
     WHERE u.city = ? AND u.id IN (
       SELECT user_low FROM connections UNION SELECT user_high FROM connections
     ) AND (
       EXISTS (SELECT 1 FROM intents i WHERE i.user_id = u.id AND i.created_at >= ?)
       OR EXISTS (
         SELECT 1 FROM event_members m WHERE m.user_id = u.id AND m.status = 'joined' AND m.joined_at >= ?
       )
     )`,
    city,
    since,
    since,
  )?.n ?? 0);

  return {
    city,
    northStar: 'meaningful_connections',
    meaningfulConnections: connections,
    experienceConversion: ratio(viewedJoins, views),
    attendanceRate: ratio(attended, joinedPast),
    connectionRate: ratio(groupsWithConnection, completedGroups),
    repeatConnectionRate: ratio(repeats, connections),
    communityConversion: ratio(connectedInCommunity, connectedUsers),
    socialRetention: ratio(retained, connectedUsers),
    definitions: {
      meaningfulConnections: 'Two people met at an experience and both asked to meet again.',
      experienceConversion: 'Signed-in views that became a join.',
      attendanceRate: 'Joined members who checked in, across completed experiences.',
      connectionRate: 'Completed group experiences that produced a mutual connection.',
      repeatConnectionRate: 'Connections that shared another experience afterward.',
      communityConversion: 'Connected people who belong to a circle or community.',
      socialRetention: 'Connected people active again in the last 30 days.',
    },
  };
}
