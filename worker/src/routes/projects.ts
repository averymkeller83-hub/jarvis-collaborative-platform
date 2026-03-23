import { Hono } from 'hono';
import type { Env } from '../index';

export const projectRoutes = new Hono<{ Bindings: Env }>();

// GET /api/projects
projectRoutes.get('/', async (c) => {
  const { results } = await c.env.DB.prepare(
    'SELECT * FROM projects ORDER BY updated_at DESC'
  ).all();
  return c.json(results);
});

// GET /api/projects/:id
projectRoutes.get('/:id', async (c) => {
  const id = c.req.param('id');
  const result = await c.env.DB.prepare(
    'SELECT * FROM projects WHERE id = ?'
  ).bind(id).first();
  if (!result) return c.json({ error: 'Not found' }, 404);
  return c.json(result);
});

// POST /api/projects
projectRoutes.post('/', async (c) => {
  const body = await c.req.json<{ name: string; path: string; description?: string; teams_enabled?: number }>();
  const id = `proj-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    'INSERT INTO projects (id, name, path, description, status, created_at, updated_at, agent_count, last_activity, teams_enabled) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).bind(id, body.name, body.path, body.description || null, 'active', now, now, 0, now, body.teams_enabled ?? 0).run();

  const project = await c.env.DB.prepare('SELECT * FROM projects WHERE id = ?').bind(id).first();
  return c.json(project, 201);
});

// PATCH /api/projects/:id
projectRoutes.patch('/:id', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json<{ name?: string; description?: string; status?: string; teams_enabled?: number }>();
  const now = new Date().toISOString();

  const sets: string[] = ['updated_at = ?'];
  const values: (string | number | null)[] = [now];

  if (body.name !== undefined) { sets.push('name = ?'); values.push(body.name); }
  if (body.description !== undefined) { sets.push('description = ?'); values.push(body.description); }
  if (body.status !== undefined) { sets.push('status = ?'); values.push(body.status); }
  if (body.teams_enabled !== undefined) { sets.push('teams_enabled = ?'); values.push(body.teams_enabled); }

  values.push(id);
  await c.env.DB.prepare(
    `UPDATE projects SET ${sets.join(', ')} WHERE id = ?`
  ).bind(...values).run();

  const project = await c.env.DB.prepare('SELECT * FROM projects WHERE id = ?').bind(id).first();
  return c.json(project);
});

// DELETE /api/projects/:id
projectRoutes.delete('/:id', async (c) => {
  const id = c.req.param('id');
  await c.env.DB.prepare('DELETE FROM projects WHERE id = ?').bind(id).run();
  return c.json({ success: true });
});
