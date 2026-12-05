import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { one } from './db';
import { HttpError } from './http';

const SCRYPT_KEYLEN = 32;

type TokenPayload = { sub: string; exp: number };

declare global {
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}

function secret(): string {
  return process.env.JWT_SECRET ?? 'dev-afterhours-secret';
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, SCRYPT_KEYLEN).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, salt, hash] = stored.split('$');
  if (scheme !== 'scrypt' || !salt || !hash) return false;
  const actual = crypto.scryptSync(password, salt, SCRYPT_KEYLEN);
  const expected = Buffer.from(hash, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export function signToken(userId: string): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({ sub: userId, exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 14 }),
  ).toString('base64url');
  const signature = crypto.createHmac('sha256', secret()).update(`${header}.${payload}`).digest('base64url');
  return `${header}.${payload}.${signature}`;
}

export function readToken(token: string): TokenPayload {
  const [header, payload, signature] = token.split('.');
  if (!header || !payload || !signature) throw new HttpError(401, 'AUTH_INVALID', 'Sign in required');
  const expected = crypto.createHmac('sha256', secret()).update(`${header}.${payload}`).digest('base64url');
  const actualBuf = Buffer.from(signature);
  const expectedBuf = Buffer.from(expected);
  if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
    throw new HttpError(401, 'AUTH_INVALID', 'Sign in required');
  }
  const body = JSON.parse(Buffer.from(payload, 'base64url').toString()) as TokenPayload;
  if (!body.sub || body.exp < Math.floor(Date.now() / 1000)) {
    throw new HttpError(401, 'AUTH_INVALID', 'Sign in required');
  }
  return body;
}

function tokenFrom(req: Request): string | undefined {
  const header = req.header('authorization') ?? '';
  return header.startsWith('Bearer ') ? header.slice(7) : undefined;
}

export function optionalUser(req: Request, _res: Response, next: NextFunction): void {
  const token = tokenFrom(req);
  if (!token) {
    next();
    return;
  }
  try {
    req.userId = readToken(token).sub;
    next();
  } catch (error) {
    next(error);
  }
}

export function requireUser(req: Request, _res: Response, next: NextFunction): void {
  const token = tokenFrom(req);
  if (!token) {
    next(new HttpError(401, 'AUTH_REQUIRED', 'Sign in required'));
    return;
  }
  try {
    req.userId = readToken(token).sub;
    next();
  } catch (error) {
    next(error);
  }
}

export type UserRow = {
  id: string;
  email: string;
  password_hash: string;
  name: string;
  occupation: string | null;
  company: string | null;
  city: string;
  neighborhood: string | null;
  bio: string | null;
  verified: number;
  created_at: string;
};

export function userByEmail(email: string): UserRow | undefined {
  return one<UserRow>('SELECT * FROM users WHERE email = ?', email.toLowerCase());
}

export function userById(id: string): UserRow | undefined {
  return one<UserRow>('SELECT * FROM users WHERE id = ?', id);
}
