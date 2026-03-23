import { Hono } from 'hono';
import type { Env } from '../index';
import { hmacSign, hmacVerify } from '../middleware/auth';

export const authRoutes = new Hono<{ Bindings: Env }>();

// POST /api/auth/login
authRoutes.post('/login', async (c) => {
  const { passphrase } = await c.req.json<{ passphrase: string }>();
  if (!passphrase) {
    return c.json({ error: 'Passphrase required' }, 400);
  }

  // Hash the input with SHA-256
  const encoder = new TextEncoder();
  const hashBuffer = await crypto.subtle.digest('SHA-256', encoder.encode(passphrase));
  const hashHex = Array.from(new Uint8Array(hashBuffer))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');

  if (hashHex !== c.env.AUTH_SECRET_HASH) {
    return c.json({ error: 'Invalid passphrase' }, 401);
  }

  // Issue JWT (24h expiry)
  const now = Math.floor(Date.now() / 1000);
  const token = await hmacSign(
    { iat: now, exp: now + 86400 },
    c.env.AUTH_JWT_SECRET
  );

  return c.json({ token });
});

// POST /api/auth/verify
authRoutes.post('/verify', async (c) => {
  const authHeader = c.req.header('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return c.json({ valid: false }, 401);
  }

  const token = authHeader.slice(7);
  const payload = await hmacVerify(token, c.env.AUTH_JWT_SECRET);

  if (!payload) {
    return c.json({ valid: false }, 401);
  }

  return c.json({ valid: true });
});
