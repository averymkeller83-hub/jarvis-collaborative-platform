import { Hono } from 'hono';
import type { Env } from '../index';
import { createNotification } from './notifications';

export const researchRoutes = new Hono<{ Bindings: Env }>();

// GET /api/research — list sessions
researchRoutes.get('/', async (c) => {
  const status = c.req.query('status');
  const search = c.req.query('search');
  const limit = c.req.query('limit');

  let where = 'WHERE 1=1';
  const binds: string[] = [];

  if (status) {
    where += ' AND status = ?';
    binds.push(status);
  }
  if (search) {
    where += ' AND (title LIKE ? OR summary LIKE ? OR content LIKE ?)';
    const pattern = `%${search}%`;
    binds.push(pattern, pattern, pattern);
  }

  const countResult = await c.env.DB.prepare(
    `SELECT COUNT(*) as total FROM research_sessions ${where}`
  ).bind(...binds).first<{ total: number }>();

  let query = `SELECT * FROM research_sessions ${where} ORDER BY created_at DESC`;
  if (limit) {
    query += ` LIMIT ?`;
    binds.push(limit);
  }

  const { results } = await c.env.DB.prepare(query).bind(...binds).all();

  // Parse tags JSON for each result
  const sessions = (results || []).map((r: Record<string, unknown>) => ({
    ...r,
    tags: JSON.parse((r.tags as string) || '[]'),
  }));

  return c.json({ sessions, total: countResult?.total ?? 0 });
});

// GET /api/research/:id — single session
researchRoutes.get('/:id', async (c) => {
  const id = c.req.param('id');
  const result = await c.env.DB.prepare(
    'SELECT * FROM research_sessions WHERE id = ?'
  ).bind(id).first();
  if (!result) return c.json({ error: 'Not found' }, 404);
  return c.json({
    ...result,
    tags: JSON.parse((result.tags as string) || '[]'),
  });
});

// POST /api/research — create (manual or auto-detected from telegram)
researchRoutes.post('/', async (c) => {
  const body = await c.req.json<{
    title: string;
    content?: string;
    summary?: string;
    tags?: string[];
    source?: 'telegram' | 'manual';
    kimi_message_id?: string;
  }>();

  // Dedup: if kimi_message_id provided, check if it already exists
  if (body.kimi_message_id) {
    const existing = await c.env.DB.prepare(
      'SELECT * FROM research_sessions WHERE kimi_message_id = ?'
    ).bind(body.kimi_message_id).first();
    if (existing) {
      return c.json({ ...existing, tags: JSON.parse((existing.tags as string) || '[]') }, 200);
    }
  }

  const id = `res-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    'INSERT INTO research_sessions (id, title, content, summary, tags, status, source, kimi_message_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).bind(
    id,
    body.title,
    body.content || '',
    body.summary || '',
    JSON.stringify(body.tags || []),
    'new',
    body.source || 'manual',
    body.kimi_message_id || null,
    now,
    now
  ).run();

  const session = await c.env.DB.prepare('SELECT * FROM research_sessions WHERE id = ?').bind(id).first();
  return c.json({ ...session, tags: JSON.parse((session!.tags as string) || '[]') }, 201);
});

// PATCH /api/research/:id — update fields
researchRoutes.patch('/:id', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json<{
    title?: string;
    content?: string;
    summary?: string;
    tags?: string[];
    status?: string;
    deployed_project_id?: string;
  }>();
  const now = new Date().toISOString();

  const sets: string[] = ['updated_at = ?'];
  const values: (string | null)[] = [now];

  if (body.title !== undefined) { sets.push('title = ?'); values.push(body.title); }
  if (body.content !== undefined) { sets.push('content = ?'); values.push(body.content); }
  if (body.summary !== undefined) { sets.push('summary = ?'); values.push(body.summary); }
  if (body.tags !== undefined) { sets.push('tags = ?'); values.push(JSON.stringify(body.tags)); }
  if (body.status !== undefined) { sets.push('status = ?'); values.push(body.status); }
  if (body.deployed_project_id !== undefined) { sets.push('deployed_project_id = ?'); values.push(body.deployed_project_id); }

  values.push(id);
  await c.env.DB.prepare(
    `UPDATE research_sessions SET ${sets.join(', ')} WHERE id = ?`
  ).bind(...values).run();

  const session = await c.env.DB.prepare('SELECT * FROM research_sessions WHERE id = ?').bind(id).first();
  if (!session) return c.json({ error: 'Not found' }, 404);
  return c.json({ ...session, tags: JSON.parse((session.tags as string) || '[]') });
});

// POST /api/research/webhook — Kimi bot posts research here
researchRoutes.post('/webhook', async (c) => {
  // Auth via KIMI_WEBHOOK_SECRET bearer token (not JWT)
  const authHeader = c.req.header('Authorization');
  if (!authHeader?.startsWith('Bearer ') || authHeader.slice(7) !== c.env.KIMI_WEBHOOK_SECRET) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  const body = await c.req.json<{
    title: string;
    content: string;
    summary?: string;
    tags?: string[];
    kimi_message_id?: string;
  }>();

  const id = `res-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    'INSERT INTO research_sessions (id, title, content, summary, tags, status, source, kimi_message_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).bind(
    id,
    body.title,
    body.content,
    body.summary || '',
    JSON.stringify(body.tags || []),
    'new',
    'telegram',
    body.kimi_message_id || null,
    now,
    now
  ).run();

  const session = await c.env.DB.prepare('SELECT * FROM research_sessions WHERE id = ?').bind(id).first();

  // Fire notification for new research from webhook
  await createNotification(c.env.DB, {
    type: 'research',
    severity: 'info',
    title: `New Research: ${body.title}`,
    description: body.summary || '',
    link: '/research',
  }, c.env);

  return c.json({ ...session, tags: JSON.parse((session!.tags as string) || '[]') }, 201);
});

// DELETE /api/research/:id
researchRoutes.delete('/:id', async (c) => {
  const id = c.req.param('id');
  await c.env.DB.prepare('DELETE FROM research_sessions WHERE id = ?').bind(id).run();
  return c.json({ success: true });
});
