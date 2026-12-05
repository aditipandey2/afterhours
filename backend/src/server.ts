import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import { closeDatabase } from './db';
import { errorHandler } from './http';
import { authRouter } from './routes/auth';
import { healthRouter } from './routes/health';
import { eventsRouter } from './routes/events';

const app = express();
const port = Number(process.env.PORT ?? 4000);

app.use(cors({ origin: process.env.CORS_ORIGIN ?? '*' }));
app.use(express.json());

app.get('/', (_req, res) => {
  res.json({ name: 'AfterHours API', version: '0.1.0', status: 'ok' });
});

app.use('/api/health', healthRouter);
app.use('/api/events', eventsRouter);
app.use('/api/auth', authRouter);
app.use(errorHandler);

app.listen(port, () => {
  console.log(`AfterHours API running on http://localhost:${port}`);
});

process.on('SIGTERM', async () => {
  closeDatabase();
  process.exit(0);
});
