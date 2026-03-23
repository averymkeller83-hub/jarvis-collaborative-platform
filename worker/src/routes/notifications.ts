import { Hono } from 'hono';
import type { Env } from '../index';

export const notificationRoutes = new Hono<{ Bindings: Env }>();

// Helper: create a notification + send push to all subscriptions
export async function createNotification(
  db: D1Database,
  data: { type: 'research' | 'agent' | 'system'; severity: 'info' | 'success' | 'warning' | 'error'; title: string; description: string; link?: string },
  env: Env
) {
  const id = `notif-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();

  await db.prepare(
    'INSERT INTO notifications (id, type, severity, title, description, link, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).bind(id, data.type, data.severity, data.title, data.description, data.link || null, now).run();

  // Send push to all subscriptions (best-effort, don't fail the request)
  try {
    const { results: subs } = await db.prepare('SELECT * FROM push_subscriptions').all();
    if (subs && subs.length > 0) {
      const payload = JSON.stringify({ title: data.title, body: data.description, link: data.link || '/' });
      await Promise.allSettled(
        subs.map((sub) => sendWebPush(sub as PushSub, payload, env))
      );
    }
  } catch {
    // Push failure shouldn't block notification creation
  }

  return { id, ...data, is_read: false, created_at: now };
}

interface PushSub {
  endpoint: string;
  keys_p256dh: string;
  keys_auth: string;
}

async function sendWebPush(sub: PushSub, payload: string, env: Env) {
  const vapidPublic = env.VAPID_PUBLIC_KEY;
  const vapidPrivate = env.VAPID_PRIVATE_KEY;
  const vapidSubject = env.VAPID_SUBJECT || 'mailto:avery@avery-keller.net';

  if (!vapidPublic || !vapidPrivate) return;

  // Build JWT for VAPID
  const audience = new URL(sub.endpoint).origin;
  const expiry = Math.floor(Date.now() / 1000) + 12 * 60 * 60;

  const header = btoa(JSON.stringify({ typ: 'JWT', alg: 'ES256' })).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  const claims = btoa(JSON.stringify({ aud: audience, exp: expiry, sub: vapidSubject })).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  const unsignedToken = `${header}.${claims}`;

  // Import VAPID private key (raw 32-byte EC key from web-push) as JWK
  const key = await crypto.subtle.importKey(
    'jwk',
    {
      kty: 'EC',
      crv: 'P-256',
      d: vapidPrivate,
      x: bytesToBase64Url(new Uint8Array(base64UrlToBytes(vapidPublic)).slice(1, 33)),
      y: bytesToBase64Url(new Uint8Array(base64UrlToBytes(vapidPublic)).slice(33, 65)),
    },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );
  const signatureBuffer = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    new TextEncoder().encode(unsignedToken)
  );
  const signature = bytesToBase64Url(new Uint8Array(signatureBuffer));
  const jwt = `${unsignedToken}.${signature}`;

  // Encrypt payload using Web Push protocol (simplified — uses raw push for CF Workers)
  // For full encryption we'd need ece, but many push services accept plaintext with VAPID
  await fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      'Authorization': `vapid t=${jwt}, k=${vapidPublic}`,
      'Content-Type': 'application/octet-stream',
      'Content-Encoding': 'aes128gcm',
      'TTL': '86400',
    },
    body: new TextEncoder().encode(payload),
  });
}

function base64UrlToBytes(b64url: string): ArrayBuffer {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

// GET /api/notifications — list (newest first, limit 50)
notificationRoutes.get('/', async (c) => {
  const unreadOnly = c.req.query('unread') === 'true';
  const where = unreadOnly ? 'WHERE is_read = 0' : '';
  const { results } = await c.env.DB.prepare(
    `SELECT * FROM notifications ${where} ORDER BY created_at DESC LIMIT 50`
  ).all();
  return c.json(results || []);
});

// GET /api/notifications/unread-count
notificationRoutes.get('/unread-count', async (c) => {
  const row = await c.env.DB.prepare(
    'SELECT COUNT(*) as count FROM notifications WHERE is_read = 0'
  ).first<{ count: number }>();
  return c.json({ count: row?.count ?? 0 });
});

// PATCH /api/notifications/:id/read — mark one as read
notificationRoutes.patch('/:id/read', async (c) => {
  const id = c.req.param('id');
  await c.env.DB.prepare('UPDATE notifications SET is_read = 1 WHERE id = ?').bind(id).run();
  return c.json({ success: true });
});

// POST /api/notifications/mark-all-read
notificationRoutes.post('/mark-all-read', async (c) => {
  await c.env.DB.prepare('UPDATE notifications SET is_read = 1 WHERE is_read = 0').run();
  return c.json({ success: true });
});

// DELETE /api/notifications/:id
notificationRoutes.delete('/:id', async (c) => {
  const id = c.req.param('id');
  await c.env.DB.prepare('DELETE FROM notifications WHERE id = ?').bind(id).run();
  return c.json({ success: true });
});

// POST /api/notifications/subscribe — save push subscription
notificationRoutes.post('/subscribe', async (c) => {
  const body = await c.req.json<{ endpoint: string; keys: { p256dh: string; auth: string } }>();
  const id = `push-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    'INSERT OR REPLACE INTO push_subscriptions (id, endpoint, keys_p256dh, keys_auth, created_at) VALUES (?, ?, ?, ?, ?)'
  ).bind(id, body.endpoint, body.keys.p256dh, body.keys.auth, now).run();

  return c.json({ success: true }, 201);
});
