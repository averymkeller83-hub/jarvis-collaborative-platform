import { Hono } from 'hono';
import type { Env } from '../index';

export const settingsRoutes = new Hono<{ Bindings: Env }>();

// GET /api/settings — return all settings as flat object
settingsRoutes.get('/', async (c) => {
  const rows = await c.env.DB.prepare('SELECT key, value FROM settings').all();
  const settings: Record<string, unknown> = {};
  for (const row of rows.results || []) {
    try {
      settings[row.key as string] = JSON.parse(row.value as string);
    } catch {
      settings[row.key as string] = row.value;
    }
  }
  return c.json(settings);
});

// PUT /api/settings/:key — upsert a setting
settingsRoutes.put('/:key', async (c) => {
  const key = c.req.param('key');
  const body = await c.req.json<{ value: unknown }>();
  const value = typeof body.value === 'string' ? body.value : JSON.stringify(body.value);
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
  ).bind(key, value, now).run();

  return c.json({ key, value: body.value, updated_at: now });
});

// DELETE /api/settings/:key — delete a setting
settingsRoutes.delete('/:key', async (c) => {
  const key = c.req.param('key');
  await c.env.DB.prepare('DELETE FROM settings WHERE key = ?').bind(key).run();
  return c.json({ deleted: true });
});
