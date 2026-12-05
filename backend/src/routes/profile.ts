import { Router } from 'express';
import { requireUser } from '../auth';
import { query, transaction } from '../db';
import { HttpError, optionalString, requireString, route } from '../http';
import { publicUser } from '../auth';

export const profileRouter = Router();
profileRouter.use(requireUser);

profileRouter.get('/me', route(async (req,res) => {
  const user = await publicUser(req.userId!);
  if (!user) throw new HttpError(404,'USER_NOT_FOUND','User not found');
  res.json({ data:user });
}));

profileRouter.patch('/me', route(async (req,res) => {
  const name = req.body.name == null ? undefined : requireString(req.body.name,'Name',80);
  const city = req.body.city == null ? undefined : requireString(req.body.city,'City',80);
  const neighborhood = req.body.neighborhood === undefined ? undefined : optionalString(req.body.neighborhood,'Neighborhood',100);
  const bio = req.body.bio === undefined ? undefined : optionalString(req.body.bio,'Bio',500);
  const occupation = req.body.occupation === undefined ? undefined : optionalString(req.body.occupation,'Occupation',100);
  await query(
    `UPDATE users SET name=COALESCE($1,name),city=COALESCE($2,city),
       neighborhood=CASE WHEN $3::boolean THEN $4 ELSE neighborhood END,
       bio=CASE WHEN $5::boolean THEN $6 ELSE bio END,
       occupation=CASE WHEN $7::boolean THEN $8 ELSE occupation END
     WHERE id=$9`,
    [name ?? null,city ?? null,neighborhood !== undefined,neighborhood ?? null,bio !== undefined,bio ?? null,occupation !== undefined,occupation ?? null,req.userId],
  );
  res.json({ data:await publicUser(req.userId!) });
}));

profileRouter.put('/me/interests', route(async (req,res) => {
  if (!Array.isArray(req.body.interests) || req.body.interests.length > 30 ||
      req.body.interests.some((v: unknown) => typeof v !== 'string' || !v.trim())) {
    throw new HttpError(400,'INVALID_INTERESTS','interests must be an array of up to 30 names');
  }
  const names = [...new Set((req.body.interests as string[]).map((v) => v.trim().toLowerCase()))];
  await transaction(async (client) => {
    const known = await client.query('SELECT name FROM interests WHERE name = ANY($1::text[])',[names]);
    if (known.rowCount !== names.length) throw new HttpError(400,'UNKNOWN_INTEREST','One or more interests are not available');
    await client.query('DELETE FROM user_interests WHERE user_id=$1',[req.userId]);
    if (names.length) await client.query(
      `INSERT INTO user_interests(user_id,interest_id)
       SELECT $1,id FROM interests WHERE name=ANY($2::text[])`,
      [req.userId,names],
    );
  });
  res.json({ data:await publicUser(req.userId!) });
}));

profileRouter.get('/interests', route(async (_req,res) => {
  const result = await query('SELECT id,name FROM interests ORDER BY name');
  res.json({ data:result.rows });
}));