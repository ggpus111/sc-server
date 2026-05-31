import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import authRouter from './routes/auth';
import boardRouter from './routes/boards';
import chatRouter from './routes/chat';
import { scheduleRouter, checklistRouter, adminRouter, dashboardRouter } from './routes/misc';

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 4000;

app.use(cors({ origin: process.env.CLIENT_URL || 'http://localhost:5173', credentials: true }));
app.use(express.json({ limit: '10mb' }));

app.get('/api/health', (_, res) => res.json({ ok: true, time: new Date() }));
app.use('/api/auth',       authRouter);
app.use('/api/boards',     boardRouter);
app.use('/api/chat',       chatRouter);
app.use('/api/schedules',  scheduleRouter);
app.use('/api/checklists', checklistRouter);
app.use('/api/admin',      adminRouter);
app.use('/api/dashboard',  dashboardRouter);

app.listen(PORT, () => {
  console.log(`🚀 서버 실행: http://localhost:${PORT}`);
});
