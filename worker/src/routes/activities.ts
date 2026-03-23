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
