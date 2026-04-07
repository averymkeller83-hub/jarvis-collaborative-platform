import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { projectRoutes } from './routes/projects';
import { agentRoutes } from './routes/agents';
import { conversationRoutes } from './routes/conversations';
import { activityRoutes } from './routes/activities';
import { approvalRoutes } from './routes/approvals';
import { systemRoutes } from './routes/system';
import { chatRoutes } from './routes/chat';
import { taskRoutes } from './routes/tasks';
import { memoryRoutes } from './routes/memories';
import { authRoutes } from './routes/auth';
import { settingsRoutes } from './routes/settings';
import { discordOAuthRoutes } from './routes/discord-oauth';
import { telegramRoutes } from './routes/telegram';
import { researchRoutes } from './routes/research';
import { notificationRoutes } from './routes/notifications';
import { ttsRoutes } from './routes/tts';
import { usageRoutes } from './routes/usage';
import { kimiRoutes } from './routes/kimi';
import { swarmRoutes } from './routes/swarm';
import { traceRoutes } from './routes/traces';
import { authMiddleware } from './middleware/auth';

export type Env = {
  DB: D1Database;
  DISCORD_BOT_TOKEN: string;
  DISCORD_CHANNEL_ID: string;
  DISCORD_BOT_ID: string;
  DISCORD_CLIENT_ID: string;
  DISCORD_CLIENT_SECRET: string;
  TELEGRAM_BOT_TOKEN: string;
  TELEGRAM_CHAT_ID: string;
  TELEGRAM_API_ID: string;
  TELEGRAM_API_HASH: string;
  TELEGRAM_SESSION: string;
  AUTH_SECRET_HASH: string;
  AUTH_JWT_SECRET: string;
  KIMI_WEBHOOK_SECRET: string;
  VAPID_PUBLIC_KEY: string;
  VAPID_PRIVATE_KEY: string;
  VAPID_SUBJECT: string;
};

const app = new Hono<{ Bindings: Env }>();

app.use('/*', cors({
  origin: ['https://avery-keller.net', 'http://localhost:5173'],
  allowMethods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  allowHeaders: ['Content-Type', 'Authorization'],
}));

app.get('/api/health', (c) => c.json({ status: 'ok', timestamp: new Date().toISOString() }));

// Auth routes (before middleware so login is accessible)
app.route('/api/auth', authRoutes);
app.route('/api/auth/discord', discordOAuthRoutes);

// Auth middleware for all other API routes
app.use('/api/*', authMiddleware);

app.route('/api/projects', projectRoutes);
app.route('/api/agents', agentRoutes);
app.route('/api/conversations', conversationRoutes);
app.route('/api/activities', activityRoutes);
app.route('/api/approvals', approvalRoutes);
app.route('/api/system', systemRoutes);
app.route('/api/chat', chatRoutes);
app.route('/api/tasks', taskRoutes);
app.route('/api/agents', memoryRoutes);
app.route('/api/settings', settingsRoutes);
app.route('/api/telegram', telegramRoutes);
app.route('/api/research', researchRoutes);
app.route('/api/notifications', notificationRoutes);
app.route('/api/tts', ttsRoutes);
app.route('/api/usage', usageRoutes);
app.route('/api/kimi', kimiRoutes);
app.route('/api/swarm', swarmRoutes);
app.route('/api/traces', traceRoutes);

export default app;
