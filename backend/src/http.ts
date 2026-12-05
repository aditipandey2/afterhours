import type { NextFunction, Request, RequestHandler, Response } from 'express';

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export function route(fn: (req: Request, res: Response) => unknown): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res)).catch(next);
  };
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.code, message: err.message });
    return;
  }
  console.error(err);
  res.status(500).json({ error: 'INTERNAL', message: 'Something went wrong' });
}

export function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value.trim() : undefined;
}

export function asInt(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isInteger(value)) return value;
  if (typeof value === 'string' && /^-?\d+$/.test(value)) return Number(value);
  return undefined;
}

export function requireString(value: unknown, label: string): string {
  const text = asString(value);
  if (!text) throw new HttpError(400, 'INVALID_INPUT', `${label} is required`);
  return text;
}

export const SOCIAL_GOALS = [
  'meet_new_people',
  'find_something',
  'go_out_tonight',
  'activity_partners',
  'regular_group',
  'try_something_new',
  'join_community',
] as const;

export const CATEGORIES = [
  'dinner',
  'sports',
  'gaming',
  'workshop',
  'music',
  'fitness',
  'outdoor',
  'cultural',
  'food',
  'local',
] as const;

export type SocialGoal = (typeof SOCIAL_GOALS)[number];
export type Category = (typeof CATEGORIES)[number];

export function isSocialGoal(value: string): value is SocialGoal {
  return (SOCIAL_GOALS as readonly string[]).includes(value);
}

export function isCategory(value: string): value is Category {
  return (CATEGORIES as readonly string[]).includes(value);
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}
