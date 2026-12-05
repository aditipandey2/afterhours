import type { NextFunction, Request, RequestHandler, Response } from 'express';

export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
    this.name = 'HttpError';
  }
}

export const route = (fn: (req: Request, res: Response) => unknown): RequestHandler =>
  (req, res, next) => { Promise.resolve(fn(req, res)).catch(next); };

export function errorHandler(error: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (error instanceof HttpError) {
    res.status(error.status).json({ error: error.code, message: error.message });
    return;
  }
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = String((error as { code: unknown }).code);
    if (code === '23505') {
      res.status(409).json({ error: 'CONFLICT', message: 'A record with these details already exists' });
      return;
    }
    if (code === '23503' || code === '23514') {
      res.status(400).json({ error: 'INVALID_REFERENCE', message: 'One or more supplied values are invalid' });
      return;
    }
  }
  console.error(error);
  res.status(500).json({ error: 'INTERNAL', message: 'Something went wrong' });
}

export function requireString(value: unknown, label: string, max = 200): string {
  if (typeof value !== 'string' || !value.trim()) throw new HttpError(400, 'INVALID_INPUT', label + ' is required');
  const result = value.trim();
  if (result.length > max) throw new HttpError(400, 'INVALID_INPUT', label + ' is too long');
  return result;
}

export function optionalString(value: unknown, label: string, max = 200): string | null {
  if (value == null || value === '') return null;
  return requireString(value, label, max);
}

export function integer(value: unknown, label: string, min: number, max: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isInteger(n) || n < min || n > max) throw new HttpError(400, 'INVALID_INPUT', label + ' is invalid');
  return n;
}

export const CATEGORIES = ['dinner','sports','gaming','workshop','music','fitness','outdoor','cultural','food','local'] as const;
export type Category = typeof CATEGORIES[number];
export function isCategory(value: string): value is Category {
  return (CATEGORIES as readonly string[]).includes(value);
}