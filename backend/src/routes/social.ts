import crypto from 'node:crypto';
import { Router } from 'express';
import { requireUser } from '../auth';
import { query, transaction } from '../db';
import { HttpError, requireString, route } from '../http';

export const socialRouter = Router();
socialRouter.use(requireUser);

socialRouter.get('/communities', route(async (req,res) => {
  const city = typeof req.query.city === 'string' ? req.query.city : null;
  const result = await query(
    `SELECT c.id,c.name,c.description,c.kind,c.city,c.neighborhood,c.owner_id AS "ownerId",
       u.name AS "ownerName",COUNT(cm.user_id)::int AS "memberCount",
       BOOL_OR(cm.user_id=$2::uuid) AS "isMember"
     FROM communities c JOIN users u ON u.id=c.owner_id
     LEFT JOIN community_members cm ON cm.community_id=c.id
     WHERE ($1::text IS NULL OR c.city ILIKE $1)
     GROUP BY c.id,u.id ORDER BY "memberCount" DESC,c.name LIMIT 50`,
    [city,req.userId],
  );
  res.json({ data:result.rows });
}));

socialRouter.post('/communities', route(async (req,res) => {
  const id = crypto.randomUUID();
  const name = requireString(req.body.name,'Name',120);
  const kind = req.body.kind === 'circle' ? 'circle' : 'community';
  await transaction(async (client) => {
    await client.query(
      'INSERT INTO communities(id,name,description,kind,city,neighborhood,owner_id,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,NOW())',
      [id,name,typeof req.body.description === 'string' ? req.body.description.trim().slice(0,2000) || null : null,
        kind,requireString(req.body.city,'City',80),
        typeof req.body.neighborhood === 'string' ? req.body.neighborhood.trim().slice(0,100) || null : null,req.userId],
    );
    await client.query('INSERT INTO community_members(community_id,user_id,joined_at) VALUES($1,$2,NOW())',[id,req.userId]);
  });
  res.status(201).json({ data:{ id,name,kind } });
}));

socialRouter.post('/communities/:id/join', route(async (req,res) => {
  const community = await query('SELECT id FROM communities WHERE id=$1',[req.params.id]);
  if (!community.rowCount) throw new HttpError(404,'COMMUNITY_NOT_FOUND','Community not found');
  await query('INSERT INTO community_members(community_id,user_id,joined_at) VALUES($1,$2,NOW()) ON CONFLICT DO NOTHING',[req.params.id,req.userId]);
  res.json({ data:{ status:'joined' } });
}));

socialRouter.delete('/communities/:id/membership', route(async (req,res) => {
  const owner = await query('SELECT owner_id FROM communities WHERE id=$1',[req.params.id]);
  if (!owner.rowCount) throw new HttpError(404,'COMMUNITY_NOT_FOUND','Community not found');
  if (owner.rows[0].owner_id === req.userId) throw new HttpError(409,'OWNER_CANNOT_LEAVE','Community owners cannot leave their own community');
  await query('DELETE FROM community_members WHERE community_id=$1 AND user_id=$2',[req.params.id,req.userId]);
  res.json({ data:{ status:'left' } });
}));

socialRouter.get('/connections', route(async (req,res) => {
  const result = await query(
    `SELECT c.id,c.repeat_count AS "repeatCount",c.last_interaction_at AS "lastInteractionAt",
       u.id AS "userId",u.name,u.city,u.neighborhood,u.bio
     FROM connections c JOIN users u ON u.id=CASE WHEN c.user_low=$1 THEN c.user_high ELSE c.user_low END
     WHERE c.user_low=$1 OR c.user_high=$1 ORDER BY c.last_interaction_at DESC LIMIT 100`,
    [req.userId],
  );
  res.json({ data:result.rows });
}));

socialRouter.get('/notifications', route(async (req,res) => {
  const result = await query(
    'SELECT id,type,payload,read_at AS "readAt",created_at AS "createdAt" FROM notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50',
    [req.userId],
  );
  res.json({ data:result.rows });
}));

socialRouter.patch('/notifications/:id/read', route(async (req,res) => {
  const result = await query(
    'UPDATE notifications SET read_at=COALESCE(read_at,NOW()) WHERE id=$1 AND user_id=$2 RETURNING id,read_at AS "readAt"',
    [req.params.id,req.userId],
  );
  if (!result.rowCount) throw new HttpError(404,'NOTIFICATION_NOT_FOUND','Notification not found');
  res.json({ data:result.rows[0] });
}));

socialRouter.get('/communities/:id/messages', route(async (req,res) => {
  const member = await query('SELECT 1 FROM community_members WHERE community_id=$1 AND user_id=$2',[req.params.id,req.userId]);
  if (!member.rowCount) throw new HttpError(403,'NOT_A_MEMBER','Join this community to view its chat');
  const result = await query(
    `SELECT m.id,m.body,m.created_at AS "createdAt",u.id AS "senderId",u.name AS "senderName"
     FROM messages m JOIN users u ON u.id=m.sender_id WHERE m.community_id=$1
     ORDER BY m.created_at DESC LIMIT 100`,
    [req.params.id],
  );
  res.json({ data:result.rows.reverse() });
}));

socialRouter.post('/communities/:id/messages', route(async (req,res) => {
  const member = await query('SELECT 1 FROM community_members WHERE community_id=$1 AND user_id=$2',[req.params.id,req.userId]);
  if (!member.rowCount) throw new HttpError(403,'NOT_A_MEMBER','Join this community to send messages');
  const body = requireString(req.body.body,'Message',2000);
  const id = crypto.randomUUID();
  const result = await query(
    'INSERT INTO messages(id,community_id,sender_id,body,created_at) VALUES($1,$2,$3,$4,NOW()) RETURNING id,body,created_at AS "createdAt"',
    [id,req.params.id,req.userId,body],
  );
  res.status(201).json({ data:result.rows[0] });
}));

socialRouter.get('/events/:id/messages', route(async (req,res) => {
  const member = await query("SELECT 1 FROM event_members WHERE event_id=$1 AND user_id=$2 AND status='joined'",[req.params.id,req.userId]);
  if (!member.rowCount) throw new HttpError(403,'NOT_A_MEMBER','Join this experience to view its chat');
  const result = await query(
    `SELECT m.id,m.body,m.created_at AS "createdAt",u.id AS "senderId",u.name AS "senderName"
     FROM messages m JOIN users u ON u.id=m.sender_id WHERE m.event_id=$1
     ORDER BY m.created_at DESC LIMIT 100`,
    [req.params.id],
  );
  res.json({ data:result.rows.reverse() });
}));

socialRouter.post('/events/:id/messages', route(async (req,res) => {
  const member = await query("SELECT 1 FROM event_members WHERE event_id=$1 AND user_id=$2 AND status='joined'",[req.params.id,req.userId]);
  if (!member.rowCount) throw new HttpError(403,'NOT_A_MEMBER','Join this experience to send messages');
  const body = requireString(req.body.body,'Message',2000);
  const id = crypto.randomUUID();
  const result = await query(
    'INSERT INTO messages(id,event_id,sender_id,body,created_at) VALUES($1,$2,$3,$4,NOW()) RETURNING id,body,created_at AS "createdAt"',
    [id,req.params.id,req.userId,body],
  );
  res.status(201).json({ data:result.rows[0] });
}));