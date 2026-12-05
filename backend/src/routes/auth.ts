import crypto from 'crypto';
import { Router } from 'express';
import { hashPassword, requireUser, signToken, userByEmail, userById, verifyPassword } from '../auth';
import { run } from '../db';
import { HttpError, requireString, route } from '../http';

export const authRouter = Router();

authRouter.post('/register', route((req, res) => {
  const email = requireString(req.body.email, 'Email').toLowerCase();
  const password = requireString(req.body.password, 'Password');
  const name = requireString(req.body.name, 'Name');
  const city = requireString(req.body.city, 'City');
  if (password.length < 8) throw new HttpError(400, 'WEAK_PASSWORD', 'Password must be at least 8 characters');
  if (userByEmail(email)) throw new HttpError(409, 'EMAIL_TAKEN', 'An account already uses that email');

  const id = crypto.randomUUID();
  run(
    `INSERT INTO users (id, email, password_hash, name, occupation, company, city, neighborhood, bio, verified, created_at)
     VALUES (?, ?, ?, ?, ?, NULL, ?, ?, NULL, 0, ?)`,
    id,
    email,
    hashPassword(password),
    name,
    typeof req.body.occupation === 'string' ? req.body.occupation.trim() || null : null,
    city,
    typeof req.body.neighborhood === 'string' ? req.body.neighborhood.trim() || null : null,
    new Date().toISOString(),
  );
  res.status(201).json({ data: { token: signToken(id), user: publicUser(id)! } });
}));

authRouter.post('/login', route((req, res) => {
  const email = requireString(req.body.email, 'Email').toLowerCase();
  const password = requireString(req.body.password, 'Password');
  const user = userByEmail(email);
  if (!user || !verifyPassword(password, user.password_hash)) {
    throw new HttpError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect');
  }
  res.json({ data: { token: signToken(user.id), user: publicUser(user.id)! } });
}));

authRouter.get('/me', requireUser, route((req, res) => {
  const user = publicUser(req.userId!);
  if (!user) throw new HttpError(404, 'USER_NOT_FOUND', 'User not found');
  res.json({ data: user });
}));

function publicUser(id: string) {
  const user = userById(id);
  if (!user) return null;
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    occupation: user.occupation,
    company: user.company,
    city: user.city,
    neighborhood: user.neighborhood,
    bio: user.bio,
    verified: Boolean(user.verified),
  };
}
