import { Hono } from 'hono';
import type { Env } from '../index';

export const agentRoutes = new Hono<{ Bindings: Env }>();

// GET /api/agents
agentRoutes.get('/', async (c) => {
  const projectId = c.req.query('projectId');
  const status = c.req.query('status');

  let sql = 'SELECT * FROM agents WHERE 1=1';
  const params: string[] = [];

  if (projectId) { sql += ' AND project_id = ?'; params.push(projectId); }
  if (status) { sql += ' AND status = ?'; params.push(status); }
  sql += ' ORDER BY spawned_at DESC';

  const { results } = await c.env.DB.prepare(sql).bind(...params).all();

  // Parse tags + skills from JSON string
  const agents = (results || []).map((a: Record<string, unknown>) => ({
    ...a,
    tags: typeof a.tags === 'string' ? JSON.parse(a.tags as string) : a.tags,
    skills: typeof a.skills === 'string' ? JSON.parse(a.skills as string) : (a.skills || []),
  }));

  return c.json(agents);
});

// GET /api/agents/:id
agentRoutes.get('/:id', async (c) => {
  const id = c.req.param('id');
  const result = await c.env.DB.prepare('SELECT * FROM agents WHERE id = ?').bind(id).first();
  if (!result) return c.json({ error: 'Not found' }, 404);

  const agent = {
    ...result,
    tags: typeof result.tags === 'string' ? JSON.parse(result.tags as string) : result.tags,
    skills: typeof result.skills === 'string' ? JSON.parse(result.skills as string) : (result.skills || []),
  };
  return c.json(agent);
});

// POST /api/agents (spawn)
agentRoutes.post('/', async (c) => {
  const body = await c.req.json<{
    project_id?: string;
    name: string;
    task?: string;
    skill?: string;
    system_prompt?: string;
    skills?: string[];
  }>();
  const id = `agent-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  const projectId = body.project_id || 'proj-001';

  await c.env.DB.prepare(
    `INSERT INTO agents (id, name, display_name, project_id, status, current_task, session_key, spawned_at, last_heartbeat_at, spawned_by, completed_tasks, total_tasks, avatar_seed, tags, memory_usage, cpu_usage, system_prompt, skills)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    id, body.name, body.name, projectId, 'idle', body.task || null,
    `agent:main:sub:${crypto.randomUUID().slice(0, 6)}`,
    now, now, 'user', 0, 0, crypto.randomUUID().slice(0, 8),
    JSON.stringify([]), 0, 0,
    body.system_prompt || '',
    JSON.stringify(body.skills || [])
  ).run();

  const agent = await c.env.DB.prepare('SELECT * FROM agents WHERE id = ?').bind(id).first();
  return c.json({
    ...agent,
    tags: [],
    skills: body.skills || [],
  }, 201);
});

// PATCH /api/agents/:id (update)
agentRoutes.patch('/:id', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json<{
    name?: string;
    display_name?: string;
    system_prompt?: string;
    skills?: string[];
    current_task?: string;
    status?: string;
  }>();

  const sets: string[] = [];
  const params: unknown[] = [];

  if (body.name !== undefined) { sets.push('name = ?'); params.push(body.name); sets.push('display_name = ?'); params.push(body.name); }
  if (body.display_name !== undefined) { sets.push('display_name = ?'); params.push(body.display_name); }
  if (body.system_prompt !== undefined) { sets.push('system_prompt = ?'); params.push(body.system_prompt); }
  if (body.skills !== undefined) { sets.push('skills = ?'); params.push(JSON.stringify(body.skills)); }
  if (body.current_task !== undefined) { sets.push('current_task = ?'); params.push(body.current_task); }
  if (body.status !== undefined) { sets.push('status = ?'); params.push(body.status); }

  if (sets.length === 0) return c.json({ error: 'No fields to update' }, 400);

  params.push(id);
  await c.env.DB.prepare(`UPDATE agents SET ${sets.join(', ')} WHERE id = ?`).bind(...params).run();

  const agent = await c.env.DB.prepare('SELECT * FROM agents WHERE id = ?').bind(id).first();
  if (!agent) return c.json({ error: 'Not found' }, 404);

  return c.json({
    ...agent,
    tags: typeof agent.tags === 'string' ? JSON.parse(agent.tags as string) : agent.tags,
    skills: typeof agent.skills === 'string' ? JSON.parse(agent.skills as string) : agent.skills,
  });
});

// POST /api/agents/:id/signal
agentRoutes.post('/:id/signal', async (c) => {
  const id = c.req.param('id');
  const { signal } = await c.req.json<{ signal: string }>();

  const statusMap: Record<string, string> = {
    pause: 'blocked',
    resume: 'working',
    stop: 'terminated',
  };

  const newStatus = statusMap[signal];
  if (!newStatus) return c.json({ error: 'Invalid signal' }, 400);

  await c.env.DB.prepare('UPDATE agents SET status = ? WHERE id = ?').bind(newStatus, id).run();
  return c.json({ success: true });
});

// DELETE /api/agents/:id (kill)
agentRoutes.delete('/:id', async (c) => {
  const id = c.req.param('id');
  await c.env.DB.prepare('UPDATE agents SET status = ? WHERE id = ?').bind('terminated', id).run();
  return c.json({ success: true });
});
