import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { query } from './db';
import { HttpError } from './http';

declare global {
  namespace Express { interface Request { userId?: string } }
}

const KEY_LENGTH = 64;
function jwtSecret(): string {
  const value = process.env.JWT_SECRET;
  if (!value || value.length < 32) throw new Error('JWT_SECRET must contain at least 32 characters');
  return value;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, KEY_LENGTH).toString('hex');
  return 'scrypt$' + salt + '$' + derived;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, salt, hash] = stored.split('$');
  if (scheme !== 'scrypt' || !salt || !hash) return false;
  const actual = crypto.scryptSync(password, salt, KEY_LENGTH);
  const expected = Buffer.from(hash, 'hex');
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

export function signToken(userId: string): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({
    sub: userId,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 7,
  })).toString('base64url');
  const body = header + '.' + payload;
  const signature = crypto.createHmac('sha256', jwtSecret()).update(body).digest('base64url');
  return body + '.' + signature;
}

function verifyToken(token: string): string {
  const [header, payload, signature] = token.split('.');
  if (!header || !payload || !signature) throw new HttpError(401, 'AUTH_INVALID', 'Sign in again');
  const body = header + '.' + payload;
  const expected = crypto.createHmac('sha256', jwtSecret()).update(body).digest();
  const actual = Buffer.from(signature, 'base64url');
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) {
    throw new HttpError(401, 'AUTH_INVALID', 'Sign in again');
  }
  let claims: { sub?: string; exp?: number };
  try { claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')); }
  catch { throw new HttpError(401, 'AUTH_INVALID', 'Sign in again'); }
  if (!claims.sub || !claims.exp || claims.exp <= Math.floor(Date.now() / 1000)) {
    throw new HttpError(401, 'AUTH_EXPIRED', 'Your session has expired');
  }
  return claims.sub;
}

export function requireUser(req: Request, _res: Response, next: NextFunction): void {
  const authorization = req.header('authorization') ?? '';
  if (!authorization.startsWith('Bearer ')) {
    next(new HttpError(401, 'AUTH_REQUIRED', 'Sign in required'));
    return;
  }
  try { req.userId = verifyToken(authorization.slice(7)); next(); }
  catch (error) { next(error); }
}

export async function publicUser(userId: string) {
  const result = await query(
    `SELECT u.id, u.email, u.name, u.occupation, u.company, u.city, u.neighborhood, u.bio,
            u.verified, u.created_at,
            COALESCE(array_agg(i.name) FILTER (WHERE i.name IS NOT NULL), '{}') AS interests
     FROM users u
     LEFT JOIN user_interests ui ON ui.user_id = u.id
     LEFT JOIN interests i ON i.id = ui.interest_id
     WHERE u.id = $1
     GROUP BY u.id`,
    [userId],
  );
  return result.rows[0] ?? null;
}