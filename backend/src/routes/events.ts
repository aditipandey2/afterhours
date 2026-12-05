import crypto from 'node:crypto';
import { Router } from 'express';
import { requireUser } from '../auth';
import { query, transaction } from '../db';
import { HttpError, integer, isCategory, optionalString, requireString, route } from '../http';

export const eventsRouter = Router();

const eventSelect = `
 SELECT e.id,e.title,e.description,e.category,e.city,e.neighborhood,e.venue_name AS "venueName",
        e.travel_minutes AS "travelMinutes",e.starts_at AS "startsAt",e.ends_at AS "endsAt",
        e.price_inr AS "priceInr",e.capacity,e.status,e.host_id AS "hostId",
        u.name AS "hostName",u.verified AS "hostVerified",
        COUNT(m.user_id) FILTER (WHERE m.status='joined')::int AS "goingCount"
 FROM events e JOIN users u ON u.id=e.host_id
 LEFT JOIN event_members m ON m.event_id=e.id
`;

eventsRouter.get('/', route(async (req, res) => {
  const where = ["e.status='scheduled'", 'e.starts_at > NOW()'];
  const values: unknown[] = [];
  const add = (sql: string, value: unknown) => { values.push(value); where.push(sql.replace('?', '$' + values.length)); };
  if (typeof req.query.city === 'string' && req.query.city.trim()) add('e.city ILIKE ?', req.query.city.trim());
  if (typeof req.query.neighborhood === 'string' && req.query.neighborhood.trim()) add('e.neighborhood ILIKE ?', req.query.neighborhood.trim());
  if (typeof req.query.category === 'string') {
    if (!isCategory(req.query.category)) throw new HttpError(400,'INVALID_CATEGORY','Unknown event category');
    add('e.category = ?', req.query.category);
  }
  if (req.query.maxPrice != null) add('e.price_inr <= ?', integer(req.query.maxPrice,'maxPrice',0,1000000));
  if (typeof req.query.q === 'string' && req.query.q.trim()) add('(e.title ILIKE ? OR COALESCE(e.description,\'\') ILIKE ?)', '%' + req.query.q.trim().slice(0,80) + '%');
  const search = where[where.length-1];
  if (typeof req.query.q === 'string' && req.query.q.trim()) {
    values.pop();
    const n = values.length;
    where[where.length-1] = '(e.title ILIKE $' + (n+1) + ' OR COALESCE(e.description,\'\') ILIKE $' + (n+2) + ')';
    values.push('%' + req.query.q.trim().slice(0,80) + '%','%' + req.query.q.trim().slice(0,80) + '%');
  }
  const result = await query(
    eventSelect + ' WHERE ' + where.join(' AND ') +
    ' GROUP BY e.id,u.id ORDER BY e.starts_at ASC LIMIT 50',
    values,
  );
  res.json({ data: result.rows.map(presentEvent) });
}));

eventsRouter.get('/:id', route(async (req, res) => {
  const result = await query(eventSelect + ' WHERE e.id=$1 GROUP BY e.id,u.id', [req.params.id]);
  if (!result.rowCount) throw new HttpError(404,'EVENT_NOT_FOUND','Experience not found');
  const event = presentEvent(result.rows[0]);
  const attendees = await query(
    `SELECT u.id,u.name,u.verified FROM event_members m JOIN users u ON u.id=m.user_id
     WHERE m.event_id=$1 AND m.status='joined' ORDER BY u.name`,
    [req.params.id],
  );
  res.json({ data: { ...event, attendees: attendees.rows } });
}));

eventsRouter.post('/', requireUser, route(async (req, res) => {
  const category = requireString(req.body.category,'Category');
  if (!isCategory(category)) throw new HttpError(400,'INVALID_CATEGORY','Unknown event category');
  const startsAt = new Date(requireString(req.body.startsAt,'startsAt'));
  if (Number.isNaN(startsAt.getTime()) || startsAt <= new Date()) throw new HttpError(400,'INVALID_DATE','Event must start in the future');
  const endsAt = req.body.endsAt ? new Date(requireString(req.body.endsAt,'endsAt')) : null;
  if (endsAt && (Number.isNaN(endsAt.getTime()) || endsAt <= startsAt)) throw new HttpError(400,'INVALID_DATE','End time must be after start time');
  const input = {
    title: requireString(req.body.title,'Title',120),
    description: optionalString(req.body.description,'Description',2000),
    category,
    city: requireString(req.body.city,'City',80),
    neighborhood: requireString(req.body.neighborhood,'Neighborhood',100),
    venue: optionalString(req.body.venueName,'Venue',160),
    travel: req.body.travelMinutes == null ? 20 : integer(req.body.travelMinutes,'travelMinutes',0,600),
    price: req.body.priceInr == null ? 0 : integer(req.body.priceInr,'priceInr',0,1000000),
    capacity: integer(req.body.capacity,'capacity',2,500),
  };
  const id = crypto.randomUUID();
  await transaction(async (client) => {
    await client.query(
      `INSERT INTO events(id,title,description,category,city,neighborhood,venue_name,travel_minutes,starts_at,ends_at,price_inr,capacity,host_id,status,created_at)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'scheduled',NOW())`,
      [id,input.title,input.description,input.category,input.city,input.neighborhood,input.venue,input.travel,startsAt.toISOString(),endsAt?.toISOString() ?? null,input.price,input.capacity,req.userId],
    );
    await client.query(
      "INSERT INTO event_members(event_id,user_id,status,joined_at) VALUES($1,$2,'joined',NOW())",
      [id,req.userId],
    );
  });
  const created = await query(eventSelect + ' WHERE e.id=$1 GROUP BY e.id,u.id',[id]);
  res.status(201).json({ data: presentEvent(created.rows[0]) });
}));

eventsRouter.post('/:id/join', requireUser, route(async (req, res) => {
  const status = await transaction(async (client) => {
    const locked = await client.query('SELECT id,status,capacity,host_id FROM events WHERE id=$1 FOR UPDATE',[req.params.id]);
    const event = locked.rows[0];
    if (!event) throw new HttpError(404,'EVENT_NOT_FOUND','Experience not found');
    if (event.status !== 'scheduled') throw new HttpError(409,'EVENT_CLOSED','This experience is not open');
    if (event.host_id === req.userId) return 'joined';
    const current = await client.query('SELECT status FROM event_members WHERE event_id=$1 AND user_id=$2',[event.id,req.userId]);
    if (current.rows[0]?.status === 'joined' || current.rows[0]?.status === 'waitlisted') return current.rows[0].status;
    const count = await client.query("SELECT COUNT(*)::int AS n FROM event_members WHERE event_id=$1 AND status='joined'",[event.id]);
    const nextStatus = count.rows[0].n >= event.capacity ? 'waitlisted' : 'joined';
    await client.query(
      `INSERT INTO event_members(event_id,user_id,status,joined_at) VALUES($1,$2,$3,NOW())
       ON CONFLICT(event_id,user_id) DO UPDATE SET status=EXCLUDED.status,joined_at=NOW()`,
      [event.id,req.userId,nextStatus],
    );
    return nextStatus;
  });
  res.json({ data: { status } });
}));

eventsRouter.delete('/:id/membership', requireUser, route(async (req, res) => {
  const result = await transaction(async (client) => {
    const locked = await client.query('SELECT id,host_id FROM events WHERE id=$1 FOR UPDATE',[req.params.id]);
    const event = locked.rows[0];
    if (!event) throw new HttpError(404,'EVENT_NOT_FOUND','Experience not found');
    if (event.host_id === req.userId) throw new HttpError(409,'HOST_CANNOT_LEAVE','Hosts cannot leave their own event');
    const member = await client.query('SELECT status FROM event_members WHERE event_id=$1 AND user_id=$2',[event.id,req.userId]);
    if (!member.rowCount || member.rows[0].status === 'cancelled') return { status:'cancelled', promotedUserId:null };
    await client.query("UPDATE event_members SET status='cancelled' WHERE event_id=$1 AND user_id=$2",[event.id,req.userId]);
    let promotedUserId: string | null = null;
    if (member.rows[0].status === 'joined') {
      const next = await client.query(
        "SELECT user_id FROM event_members WHERE event_id=$1 AND status='waitlisted' ORDER BY joined_at ASC FOR UPDATE SKIP LOCKED LIMIT 1",
        [event.id],
      );
      if (next.rowCount) {
        promotedUserId = next.rows[0].user_id;
        await client.query("UPDATE event_members SET status='joined',joined_at=NOW() WHERE event_id=$1 AND user_id=$2",[event.id,promotedUserId]);
      }
    }
    return { status:'cancelled', promotedUserId };
  });
  res.json({ data: { status: result.status, promotedUserId: result.promotedUserId } });
}));

function presentEvent(row: any) {
  const goingCount = Number(row.goingCount ?? 0);
  return {
    id: row.id, title: row.title, description: row.description, category: row.category,
    city: row.city, neighborhood: row.neighborhood, venueName: row.venueName,
    travelMinutes: row.travelMinutes, startsAt: row.startsAt, endsAt: row.endsAt,
    priceInr: Number(row.priceInr), capacity: Number(row.capacity),
    spotsLeft: Math.max(0, Number(row.capacity) - goingCount), goingCount,
    status: row.status,
    host: { id: row.hostId, name: row.hostName, verified: Boolean(row.hostVerified) },
  };
}