import crypto from 'node:crypto';
import { Router } from 'express';
import { hashPassword, publicUser, requireUser, signToken, verifyPassword } from '../auth';
import { query } from '../db';
import { HttpError, requireString, route } from '../http';

export const authRouter = Router();

authRouter.post('/register', route(async (req, res) => {
  const email = requireString(req.body.email, 'Email', 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'INVALID_EMAIL', 'Enter a valid email');
  const password = requireString(req.body.password, 'Password', 128);
  if (password.length < 8) throw new HttpError(400, 'WEAK_PASSWORD', 'Password must be at least 8 characters');
  const name = requireString(req.body.name, 'Name', 80);
  const city = requireString(req.body.city, 'City', 80);
  const id = crypto.randomUUID();
  const result = await query(
    `INSERT INTO users (id,email,password_hash,name,city,occupation,neighborhood,created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,NOW()) RETURNING id`,
    [id,email,hashPassword(password),name,city,
      typeof req.body.occupation === 'string' ? req.body.occupation.trim() || null : null,
      typeof req.body.neighborhood === 'string' ? req.body.neighborhood.trim() || null : null],
  );
  const user = await publicUser(result.rows[0].id);
  res.status(201).json({ data: { token: signToken(id), user } });
}));

authRouter.post('/login', route(async (req, res) => {
  const email = requireString(req.body.email, 'Email', 254).toLowerCase();
  const password = requireString(req.body.password, 'Password', 128);
  const result = await query('SELECT id,password_hash FROM users WHERE email=$1', [email]);
  const user = result.rows[0];
  if (!user || !verifyPassword(password, user.password_hash)) {
    throw new HttpError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect');
  }
  res.json({ data: { token: signToken(user.id), user: await publicUser(user.id) } });
}));

authRouter.get('/me', requireUser, route(async (req, res) => {
  const user = await publicUser(req.userId!);
  if (!user) throw new HttpError(404, 'USER_NOT_FOUND', 'User not found');
  res.json({ data: user });
}));