import { Hono } from 'hono';
import type { Env } from '../index';

export const swarmRoutes = new Hono<{ Bindings: Env }>();

// GET /api/swarm/sessions — List recent sessions (last 20)
swarmRoutes.get('/sessions', async (c) => {
  const { DB } = c.env;
  const { results } = await DB.prepare(
    'SELECT * FROM swarm_sessions ORDER BY started_at DESC LIMIT 20'
  ).all();
  return c.json(results || []);
});

// POST /api/swarm/sessions — Create session on init
swarmRoutes.post('/sessions', async (c) => {
  const { DB } = c.env;
  const body = await c.req.json<{
    id: string;
    topology: string;
    max_agents: number;
    agent_count?: number;
  }>();

  if (!body.id || !body.topology || !body.max_agents) {
    return c.json({ error: 'Missing required fields: id, topology, max_agents' }, 400);
  }

  await DB.prepare(
    'INSERT INTO swarm_sessions (id, topology, max_agents, status, started_at, agent_count) VALUES (?, ?, ?, ?, ?, ?)'
  ).bind(
    body.id,
    body.topology,
    body.max_agents,
    'active',
    new Date().toISOString(),
    body.agent_count || 0
  ).run();

  return c.json({ id: body.id, status: 'active' }, 201);
});

// PATCH /api/swarm/sessions/:id — Update on stop
swarmRoutes.patch('/sessions/:id', async (c) => {
  const { DB } = c.env;
  const id = c.req.param('id');
  const body = await c.req.json<{
    status?: string;
    stopped_at?: string;
    agent_count?: number;
  }>();

  const sets: string[] = [];
  const values: unknown[] = [];

  if (body.status) {
    sets.push('status = ?');
    values.push(body.status);
  }
  if (body.stopped_at) {
    sets.push('stopped_at = ?');
    values.push(body.stopped_at);
  }
  if (body.agent_count !== undefined) {
    sets.push('agent_count = ?');
    values.push(body.agent_count);
  }

  if (sets.length === 0) {
    return c.json({ error: 'No fields to update' }, 400);
  }

  values.push(id);
  await DB.prepare(
    `UPDATE swarm_sessions SET ${sets.join(', ')} WHERE id = ?`
  ).bind(...values).run();

  return c.json({ id, updated: true });
});
