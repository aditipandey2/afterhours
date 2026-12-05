import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import { closeDatabase, query } from './db';
import { errorHandler } from './http';
import { authRouter } from './routes/auth';
import { eventsRouter } from './routes/events';
import { healthRouter } from './routes/health';
import { profileRouter } from './routes/profile';
import { socialRouter } from './routes/social';

const app=express();
const port=Number(process.env.PORT ?? 4000);
const origins=(process.env.CORS_ORIGIN ?? 'http://localhost:8081').split(',').map((v)=>v.trim());
app.disable('x-powered-by');
app.use(cors({origin(origin,callback){
  if (!origin || origins.includes('*') || origins.includes(origin)) return callback(null,true);
  return callback(new Error('Origin not allowed by CORS'));
}}));
app.use(express.json({limit:'1mb'}));
app.get('/',(_req,res)=>res.json({name:'AfterHours API',version:'0.3.0',status:'ok'}));
app.use('/api/health',healthRouter);
app.use('/api/auth',authRouter);
app.use('/api/profile',profileRouter);
app.use('/api/events',eventsRouter);
app.use('/api/social',socialRouter);
app.use(errorHandler);

async function start(){
  await query('SELECT 1');
  app.listen(port,()=>console.log('AfterHours API listening on port '+port));
}
start().catch((error)=>{console.error('API startup failed',error);process.exit(1);});
async function shutdown(){await closeDatabase();process.exit(0);}
process.on('SIGINT',shutdown);
process.on('SIGTERM',shutdown);