import { Hono } from 'hono';
import type { Env } from '../index';

export const traceRoutes = new Hono<{ Bindings: Env }>();

// POST /api/traces — store a completed trace
traceRoutes.post('/', async (c) => {
  const body = await c.req.json<{
    id: string;
    agent_id?: string;
    conversation_id: string;
    query: string;
    steps: string;
    total_turns: number;
    total_tokens: number;
    tool_calls_count: number;
    memories_extracted?: number;
    success: boolean;
    error?: string;
    started_at: string;
    completed_at?: string;
    duration_ms?: number;
  }>();

  await c.env.DB.prepare(
    `INSERT INTO traces (id, agent_id, conversation_id, query, steps, total_turns, total_tokens, tool_calls_count, memories_extracted, success, error, started_at, completed_at, duration_ms)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    body.id,
    body.agent_id || null,
    body.conversation_id,
    body.query.slice(0, 2000),
    body.steps,
    body.total_turns,
    body.total_tokens,
    body.tool_calls_count,
    body.memories_extracted || 0,
    body.success ? 1 : 0,
    body.error || null,
    body.started_at,
    body.completed_at || null,
    body.duration_ms || null,
  ).run();

  return c.json({ id: body.id }, 201);
});

// GET /api/traces — list traces with filters
traceRoutes.get('/', async (c) => {
  const agentId = c.req.query('agent_id');
  const conversationId = c.req.query('conversation_id');
  const success = c.req.query('success');
  const days = c.req.query('days');
  const limit = Math.min(parseInt(c.req.query('limit') || '50'), 200);
  const offset = parseInt(c.req.query('offset') || '0');

  let sql = 'SELECT * FROM traces WHERE 1=1';
  const params: (string | number)[] = [];

  if (agentId) {
    sql += ' AND agent_id = ?';
    params.push(agentId);
  }
  if (conversationId) {
    sql += ' AND conversation_id = ?';
    params.push(conversationId);
  }
  if (success !== undefined) {
    sql += ' AND success = ?';
    params.push(success === 'true' ? 1 : 0);
  }
  if (days) {
    sql += ` AND started_at >= datetime('now', '-' || ? || ' days')`;
    params.push(days);
  }

  sql += ' ORDER BY started_at DESC LIMIT ? OFFSET ?';
  params.push(limit, offset);

  const { results } = await c.env.DB.prepare(sql).bind(...params).all();

  // Parse steps JSON for each trace
  const traces = (results || []).map((row: Record<string, unknown>) => ({
    ...row,
    steps: typeof row.steps === 'string' ? JSON.parse(row.steps as string) : row.steps,
    success: row.success === 1,
  }));

  return c.json({ traces, count: traces.length });
});

// GET /api/traces/:id — single trace detail
traceRoutes.get('/:id', async (c) => {
  const id = c.req.param('id');
  const row = await c.env.DB.prepare('SELECT * FROM traces WHERE id = ?').bind(id).first();

  if (!row) return c.json({ error: 'Trace not found' }, 404);

  return c.json({
    ...row,
    steps: typeof row.steps === 'string' ? JSON.parse(row.steps as string) : row.steps,
    success: row.success === 1,
  });
});

// PATCH /api/traces/:id/feedback — submit feedback score for learning
traceRoutes.patch('/:id/feedback', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json<{ score: number }>();

  if (body.score < -1 || body.score > 1) {
    return c.json({ error: 'Score must be between -1 and 1' }, 400);
  }

  await c.env.DB.prepare(
    'UPDATE traces SET feedback_score = ? WHERE id = ?'
  ).bind(body.score, id).run();

  return c.json({ id, feedback_score: body.score });
});

// GET /api/traces/stats/summary — aggregate stats for learning insights
traceRoutes.get('/stats/summary', async (c) => {
  const days = c.req.query('days') || '30';
  const agentId = c.req.query('agent_id');

  let whereClause = `WHERE started_at >= datetime('now', '-' || ? || ' days')`;
  const params: (string | number)[] = [days];

  if (agentId) {
    whereClause += ' AND agent_id = ?';
    params.push(agentId);
  }

  const summary = await c.env.DB.prepare(`
    SELECT
      COUNT(*) as total_traces,
      COALESCE(SUM(CASE WHEN success = 1 THEN 1 ELSE 0 END), 0) as successful,
      COALESCE(SUM(CASE WHEN success = 0 THEN 1 ELSE 0 END), 0) as failed,
      COALESCE(AVG(total_turns), 0) as avg_turns,
      COALESCE(AVG(total_tokens), 0) as avg_tokens,
      COALESCE(AVG(duration_ms), 0) as avg_duration_ms,
      COALESCE(SUM(total_tokens), 0) as total_tokens_used,
      COALESCE(SUM(tool_calls_count), 0) as total_tool_calls,
      COALESCE(SUM(memories_extracted), 0) as total_memories,
      COALESCE(AVG(feedback_score), 0) as avg_feedback
    FROM traces ${whereClause}
  `).bind(...params).first();

  // Per-agent breakdown
  const agentStats = await c.env.DB.prepare(`
    SELECT
      agent_id,
      COUNT(*) as trace_count,
      SUM(CASE WHEN success = 1 THEN 1 ELSE 0 END) as successful,
      AVG(total_turns) as avg_turns,
      AVG(total_tokens) as avg_tokens,
      AVG(duration_ms) as avg_duration_ms,
      AVG(feedback_score) as avg_feedback
    FROM traces ${whereClause}
    GROUP BY agent_id
    ORDER BY trace_count DESC
    LIMIT 20
  `).bind(...params).all();

  return c.json({
    summary,
    by_agent: agentStats.results || [],
  });
});
