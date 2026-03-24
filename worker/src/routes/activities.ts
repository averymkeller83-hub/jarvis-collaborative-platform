import { Hono } from 'hono';
import type { Env } from '../index';

export const activityRoutes = new Hono<{ Bindings: Env }>();

// GET /api/activities
activityRoutes.get('/', async (c) => {
  const projectId = c.req.query('projectId');
  const agentId = c.req.query('agentId');
  const activityType = c.req.query('type');
  const limit = parseInt(c.req.query('limit') || '50');

  let sql = 'SELECT * FROM activities WHERE 1=1';
  const params: (string | number)[] = [];

  if (projectId) { sql += ' AND project_id = ?'; params.push(projectId); }
  if (agentId) { sql += ' AND agent_id = ?'; params.push(agentId); }
  if (activityType) { sql += ' AND activity_type = ?'; params.push(activityType); }
  sql += ' ORDER BY timestamp DESC LIMIT ?';
  params.push(limit);

  const { results } = await c.env.DB.prepare(sql).bind(...params).all();

  const countResult = await c.env.DB.prepare('SELECT COUNT(*) as total FROM activities').first<{ total: number }>();

  const activities = (results || []).map((a: Record<string, unknown>) => ({
    ...a,
    metadata: typeof a.metadata === 'string' ? JSON.parse(a.metadata as string) : a.metadata,
    is_read: Boolean(a.is_read),
    requires_action: Boolean(a.requires_action),
    action_taken: Boolean(a.action_taken),
  }));

  return c.json({ activities, total: countResult?.total || 0 });
});

// POST /api/activities — create a new activity
activityRoutes.post('/', async (c) => {
  const body = await c.req.json<{
    activity_type: string;
    severity?: string;
    title: string;
    description?: string;
    actor_type?: string;
    actor_id?: string;
    actor_name?: string;
    project_id?: string;
    agent_id?: string;
    metadata?: Record<string, unknown>;
    requires_action?: boolean;
  }>();

  if (!body.title || !body.activity_type) {
    return c.json({ error: 'title and activity_type are required' }, 400);
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    `INSERT INTO activities (id, activity_type, severity, title, description, actor_type, actor_id, actor_name, project_id, agent_id, timestamp, metadata, requires_action)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    id,
    body.activity_type,
    body.severity || 'info',
    body.title,
    body.description || '',
    body.actor_type || 'system',
    body.actor_id || null,
    body.actor_name || 'System',
    body.project_id || null,
    body.agent_id || null,
    now,
    JSON.stringify(body.metadata || {}),
    body.requires_action ? 1 : 0,
  ).run();

  return c.json({ id, timestamp: now }, 201);
});

// GET /api/activities/recent
activityRoutes.get('/recent', async (c) => {
  const minutes = parseInt(c.req.query('minutes') || '60');
  const since = new Date(Date.now() - minutes * 60 * 1000).toISOString();

  const { results } = await c.env.DB.prepare(
    'SELECT * FROM activities WHERE timestamp > ? ORDER BY timestamp DESC'
  ).bind(since).all();

  const activities = (results || []).map((a: Record<string, unknown>) => ({
    ...a,
    metadata: typeof a.metadata === 'string' ? JSON.parse(a.metadata as string) : a.metadata,
    is_read: Boolean(a.is_read),
    requires_action: Boolean(a.requires_action),
    action_taken: Boolean(a.action_taken),
  }));

  return c.json(activities);
});
