import { Router } from 'express';
import { query } from '../db';
import { route } from '../http';

export const healthRouter = Router();
healthRouter.get('/', route(async (_req,res) => {
  await query('SELECT 1');
  res.json({ status:'ok', database:'postgresql' });
}));