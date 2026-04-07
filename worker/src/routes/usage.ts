import { Hono } from 'hono';
import type { Env } from '../index';

export const usageRoutes = new Hono<{ Bindings: Env }>();

// GET /api/usage — aggregate usage, optional ?days=7 filter
usageRoutes.get('/', async (c) => {
  const days = c.req.query('days');

  let sql = `SELECT
    COALESCE(SUM(input_tokens), 0) as total_input,
    COALESCE(SUM(output_tokens), 0) as total_output,
    COALESCE(SUM(input_tokens + output_tokens), 0) as total_tokens,
    COUNT(*) as record_count
    FROM token_usage`;
  const params: string[] = [];

  if (days) {
    sql += ` WHERE timestamp >= datetime('now', '-' || ? || ' days')`;
    params.push(days);
  }

  const result = await c.env.DB.prepare(sql).bind(...params).first();
  return c.json(result);
});

// GET /api/usage/by-agent — grouped totals per agent
usageRoutes.get('/by-agent', async (c) => {
  const days = c.req.query('days');

  let sql = `SELECT
    tu.agent_id,
    COALESCE(a.display_name, a.name, tu.agent_id) as agent_name,
    SUM(tu.input_tokens) as total_input,
    SUM(tu.output_tokens) as total_output,
    SUM(tu.input_tokens + tu.output_tokens) as total_tokens,
    MAX(tu.timestamp) as last_used
    FROM token_usage tu
    LEFT JOIN agents a ON tu.agent_id = a.id`;
  const params: string[] = [];

  if (days) {
    sql += ` WHERE tu.timestamp >= datetime('now', '-' || ? || ' days')`;
    params.push(days);
  }

  sql += ' GROUP BY tu.agent_id ORDER BY total_tokens DESC';

  const { results } = await c.env.DB.prepare(sql).bind(...params).all();
  return c.json(results || []);
});

// GET /api/usage/by-agent/:id — single agent usage history
usageRoutes.get('/by-agent/:id', async (c) => {
  const id = c.req.param('id');
  const days = c.req.query('days');

  let sql = 'SELECT * FROM token_usage WHERE agent_id = ?';
  const params: string[] = [id];

  if (days) {
    sql += ` AND timestamp >= datetime('now', '-' || ? || ' days')`;
    params.push(days);
  }

  sql += ' ORDER BY timestamp DESC';

  const { results } = await c.env.DB.prepare(sql).bind(...params).all();
  return c.json(results || []);
});

// POST /api/usage — insert a usage record
usageRoutes.post('/', async (c) => {
  const body = await c.req.json<{
    agent_id?: string;
    conversation_id: string;
    input_tokens: number;
    output_tokens: number;
    cache_read_tokens?: number;
    cache_creation_tokens?: number;
  }>();

  const id = `usage-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    `INSERT INTO token_usage (id, agent_id, conversation_id, input_tokens, output_tokens, cache_read_tokens, cache_creation_tokens, timestamp)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    id,
    body.agent_id || null,
    body.conversation_id,
    body.input_tokens,
    body.output_tokens,
    body.cache_read_tokens || 0,
    body.cache_creation_tokens || 0,
    now
  ).run();

  const record = await c.env.DB.prepare('SELECT * FROM token_usage WHERE id = ?').bind(id).first();
  return c.json(record, 201);
});
