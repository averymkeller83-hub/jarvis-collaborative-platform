import { Hono } from 'hono';
import type { Env } from '../index';

export const systemRoutes = new Hono<{ Bindings: Env }>();

// GET /api/system/status
systemRoutes.get('/status', async (c) => {
  const activeAgents = await c.env.DB.prepare(
    "SELECT COUNT(*) as count FROM agents WHERE status IN ('spawning', 'working', 'blocked')"
  ).first<{ count: number }>();

  const totalProjects = await c.env.DB.prepare(
    'SELECT COUNT(*) as count FROM projects'
  ).first<{ count: number }>();

  const pendingApprovals = await c.env.DB.prepare(
    "SELECT COUNT(*) as count FROM pending_approvals WHERE status = 'pending'"
  ).first<{ count: number }>();

  return c.json({
    version: '0.1.0',
    uptime_seconds: 0,
    active_agents: activeAgents?.count || 0,
    total_projects: totalProjects?.count || 0,
    pending_approvals: pendingApprovals?.count || 0,
    memory_usage_mb: 128,
    cpu_usage_percent: 5.5,
  });
});
