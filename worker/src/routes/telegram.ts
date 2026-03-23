import { Hono } from 'hono';
import type { Env } from '../index';

export const telegramRoutes = new Hono<{ Bindings: Env }>();

// ─── Telegram polling routes disabled ────────────────────────────────
// OpenClaw gateway now handles Telegram bot polling directly.
// These routes are stubbed out to avoid competing getUpdates consumers.

telegramRoutes.post('/send', (c) => {
  return c.json({ error: 'Telegram bot polling moved to OpenClaw gateway' }, 410);
});

telegramRoutes.post('/stream', (c) => {
  return c.json({ error: 'Telegram bot polling moved to OpenClaw gateway' }, 410);
});

telegramRoutes.get('/messages', (c) => {
  return c.json({ error: 'Telegram bot polling moved to OpenClaw gateway' }, 410);
});

telegramRoutes.post('/poll-reply', (c) => {
  return c.json({ error: 'Telegram bot polling moved to OpenClaw gateway' }, 410);
});
