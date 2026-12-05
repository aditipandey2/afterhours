import { Router } from 'express';
import { openDatabase } from '../db';

export const healthRouter = Router();

healthRouter.get('/', (_req, res) => {
  openDatabase();
  res.json({ status: 'ok', database: 'connected' });
});
