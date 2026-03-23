import { Hono } from 'hono';
import type { Env } from '../index';

export const approvalRoutes = new Hono<{ Bindings: Env }>();

// GET /api/approvals
approvalRoutes.get('/', async (c) => {
  const { results } = await c.env.DB.prepare(
    "SELECT * FROM pending_approvals WHERE status = 'pending' ORDER BY requested_at ASC"
  ).all();

  const approvals = (results || []).map((a: Record<string, unknown>) => ({
    ...a,
    metadata: typeof a.metadata === 'string' ? JSON.parse(a.metadata as string) : a.metadata,
  }));

  return c.json({ approvals, count: approvals.length });
});

// POST /api/approvals/:id/approve
approvalRoutes.post('/:id/approve', async (c) => {
  const id = c.req.param('id');
  const { approved_by, notes } = await c.req.json<{ approved_by: string; notes?: string }>();
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    "UPDATE pending_approvals SET status = 'approved', responded_at = ?, responded_by = ?, response_reason = ? WHERE id = ?"
  ).bind(now, approved_by, notes || null, id).run();

  const approval = await c.env.DB.prepare('SELECT * FROM pending_approvals WHERE id = ?').bind(id).first();
  return c.json({
    ...approval,
    metadata: typeof approval?.metadata === 'string' ? JSON.parse(approval.metadata as string) : approval?.metadata,
  });
});

// POST /api/approvals/:id/reject
approvalRoutes.post('/:id/reject', async (c) => {
  const id = c.req.param('id');
  const { rejected_by, reason } = await c.req.json<{ rejected_by: string; reason?: string }>();
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    "UPDATE pending_approvals SET status = 'rejected', responded_at = ?, responded_by = ?, response_reason = ? WHERE id = ?"
  ).bind(now, rejected_by, reason || null, id).run();

  const approval = await c.env.DB.prepare('SELECT * FROM pending_approvals WHERE id = ?').bind(id).first();
  return c.json({
    ...approval,
    metadata: typeof approval?.metadata === 'string' ? JSON.parse(approval.metadata as string) : approval?.metadata,
  });
});
