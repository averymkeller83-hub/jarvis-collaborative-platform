import { Hono } from 'hono';
import type { Env } from '../index';

export const discordOAuthRoutes = new Hono<{ Bindings: Env }>();

const DISCORD_API = 'https://discord.com/api/v10';
const DISCORD_OAUTH = 'https://discord.com/api/oauth2';

// GET /api/auth/discord/authorize — return the Discord OAuth2 URL
discordOAuthRoutes.get('/authorize', async (c) => {
  const clientId = c.env.DISCORD_CLIENT_ID;
  if (!clientId) {
    return c.json({ error: 'DISCORD_CLIENT_ID not configured' }, 500);
  }

  // Derive redirect URI from the actual request URL
  const requestUrl = new URL(c.req.url);
  const redirectUri = `${requestUrl.origin}/api/auth/discord/callback`;

  // Generate a simple state param for CSRF protection
  const state = crypto.randomUUID();

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'identify',
    state,
  });

  return c.json({
    url: `${DISCORD_OAUTH}/authorize?${params}`,
    state,
  });
});

// GET /api/auth/discord/callback — exchange code for token, fetch user, store in settings
discordOAuthRoutes.get('/callback', async (c) => {
  const code = c.req.query('code');
  if (!code) {
    return c.text('Missing authorization code', 400);
  }

  const clientId = c.env.DISCORD_CLIENT_ID;
  const clientSecret = c.env.DISCORD_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    return c.text('OAuth not configured', 500);
  }

  // Derive redirect URI from the actual request URL (guarantees match with authorize step)
  const requestUrl = new URL(c.req.url);
  const redirectUri = `${requestUrl.origin}/api/auth/discord/callback`;
  const isLocal = requestUrl.hostname === 'localhost';

  // Exchange code for access token
  const tokenRes = await fetch(`${DISCORD_API}/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
    }),
  });

  if (!tokenRes.ok) {
    const err = await tokenRes.text();
    return c.text(`Token exchange failed: ${err}`, 500);
  }

  const tokenData = await tokenRes.json() as { access_token: string };

  // Fetch user profile
  const userRes = await fetch(`${DISCORD_API}/users/@me`, {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });

  if (!userRes.ok) {
    return c.text('Failed to fetch Discord user profile', 500);
  }

  const user = await userRes.json() as {
    id: string;
    username: string;
    avatar: string | null;
    global_name: string | null;
  };

  // Store in settings
  const discordUser = {
    id: user.id,
    username: user.username,
    avatar: user.avatar,
    global_name: user.global_name,
  };

  const now = new Date().toISOString();
  await c.env.DB.prepare(
    'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
  ).bind('discord_user', JSON.stringify(discordUser), now).run();

  // Redirect to settings page
  const frontendBase = isLocal ? 'http://localhost:5173' : 'https://avery-keller.net';
  return c.redirect(`${frontendBase}/settings?discord=connected`);
});

// POST /api/auth/discord/disconnect — remove discord_user from settings
discordOAuthRoutes.post('/disconnect', async (c) => {
  await c.env.DB.prepare('DELETE FROM settings WHERE key = ?').bind('discord_user').run();
  return c.json({ disconnected: true });
});
