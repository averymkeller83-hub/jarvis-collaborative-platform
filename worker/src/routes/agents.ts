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

  const now = new Date().toISOString();
  const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();

  // Parse tags + skills, and compute effective status based on heartbeat staleness
  const agents = (results || []).map((a: Record<string, unknown>) => {
    const heartbeat = a.last_heartbeat_at as string | null;
    const isStale = a.status === 'working' && (!heartbeat || heartbeat < fiveMinAgo);
    return {
      ...a,
      tags: typeof a.tags === 'string' ? JSON.parse(a.tags as string) : a.tags,
      skills: typeof a.skills === 'string' ? JSON.parse(a.skills as string) : (a.skills || []),
      is_stale: isStale,
      effective_status: isStale ? 'stale' : a.status,
    };
  });

  return c.json(agents);
});

// GET /api/agents/summary — aggregate counts for dashboard stat cards (must be before /:id)
agentRoutes.get('/summary', async (c) => {
  const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();

  const { results } = await c.env.DB.prepare('SELECT id, status, last_heartbeat_at FROM agents').all();
  const agents = results || [];

  let total = 0, working = 0, idle = 0, stale = 0, error = 0;
  for (const a of agents) {
    total++;
    const heartbeat = a.last_heartbeat_at as string | null;
    const isStale = a.status === 'working' && (!heartbeat || heartbeat < fiveMinAgo);
    if (isStale) { stale++; }
    else if (a.status === 'working') { working++; }
    else if (a.status === 'idle') { idle++; }
    else if (a.status === 'error') { error++; }
  }

  return c.json({ total, working, idle, stale, error });
});

// POST /api/agents/purge-stale — reset stale "working" agents to idle (must be before /:id)
agentRoutes.post('/purge-stale', async (c) => {
  const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
  const { meta } = await c.env.DB.prepare(
    `UPDATE agents SET status = 'idle' WHERE status = 'working' AND (last_heartbeat_at IS NULL OR last_heartbeat_at < ?)`
  ).bind(fiveMinAgo).run();
  return c.json({ success: true, updated: meta?.changes || 0 });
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

// POST /api/agents/:id/heartbeat
agentRoutes.post('/:id/heartbeat', async (c) => {
  const id = c.req.param('id');
  const now = new Date().toISOString();

  // Optionally accept status, current_task, completed_tasks, total_tasks in body
  let body: Record<string, unknown> = {};
  try { body = await c.req.json(); } catch { /* empty body is fine */ }

  const sets: string[] = ['last_heartbeat_at = ?'];
  const params: unknown[] = [now];

  if (body.status !== undefined) { sets.push('status = ?'); params.push(body.status); }
  if (body.current_task !== undefined) { sets.push('current_task = ?'); params.push(body.current_task); }
  if (body.completed_tasks !== undefined) { sets.push('completed_tasks = ?'); params.push(body.completed_tasks); }
  if (body.total_tasks !== undefined) { sets.push('total_tasks = ?'); params.push(body.total_tasks); }
  if (body.memory_usage !== undefined) { sets.push('memory_usage = ?'); params.push(body.memory_usage); }
  if (body.cpu_usage !== undefined) { sets.push('cpu_usage = ?'); params.push(body.cpu_usage); }

  params.push(id);
  await c.env.DB.prepare(`UPDATE agents SET ${sets.join(', ')} WHERE id = ?`).bind(...params).run();
  return c.json({ success: true });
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
