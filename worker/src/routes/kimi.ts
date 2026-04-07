import { Hono } from 'hono';
import type { Env } from '../index';

export const kimiRoutes = new Hono<{ Bindings: Env }>();

// GET /api/kimi/balance — proxy Moonshot balance API
kimiRoutes.get('/balance', async (c) => {
  const row = await c.env.DB.prepare("SELECT value FROM settings WHERE key = 'moonshot_api_key'").first<{ value: string }>();
  if (!row?.value) {
    return c.json({ available_balance: 0, voucher_balance: 0, cash_balance: 0 });
  }

  const apiKey = row.value.replace(/^"|"$/g, '');

  const res = await fetch('https://api.moonshot.ai/v1/users/me/balance', {
    headers: { Authorization: `Bearer ${apiKey}` },
  });

  if (!res.ok) {
    // Return zero balance on upstream failure — degrade gracefully
    return c.json({ available_balance: 0, voucher_balance: 0, cash_balance: 0 });
  }

  const data = await res.json() as any;
  // Moonshot wraps response in { data: { ... } }
  const balance = data?.data || data;
  return c.json(balance);
});

// GET /api/kimi/usage — aggregated usage totals
kimiRoutes.get('/usage', async (c) => {
  const days = c.req.query('days');

  let sql = `SELECT
    COALESCE(SUM(input_tokens), 0) as total_input,
    COALESCE(SUM(output_tokens), 0) as total_output,
    COALESCE(SUM(input_tokens + output_tokens), 0) as total_tokens,
    COUNT(*) as total_calls
    FROM kimi_usage`;
  const params: string[] = [];

  if (days) {
    sql += ` WHERE timestamp >= datetime('now', ?)`;
    params.push(`-${days} days`);
  }

  const result = await c.env.DB.prepare(sql).bind(...params).first<{
    total_input: number;
    total_output: number;
    total_tokens: number;
    total_calls: number;
  }>();

  return c.json(result || { total_input: 0, total_output: 0, total_tokens: 0, total_calls: 0 });
});

// GET /api/kimi/usage/history — individual usage records
kimiRoutes.get('/usage/history', async (c) => {
  const days = c.req.query('days') || '7';

  const { results } = await c.env.DB.prepare(
    `SELECT * FROM kimi_usage WHERE timestamp >= datetime('now', ?) ORDER BY timestamp DESC`
  ).bind(`-${days} days`).all();

  return c.json(results || []);
});

// POST /api/kimi/usage — insert a usage record
kimiRoutes.post('/usage', async (c) => {
  const body = await c.req.json<{
    model?: string;
    input_tokens: number;
    output_tokens: number;
    conversation_id?: string;
  }>();

  const id = `kimi-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    'INSERT INTO kimi_usage (id, model, input_tokens, output_tokens, conversation_id, timestamp) VALUES (?, ?, ?, ?, ?, ?)'
  ).bind(
    id,
    body.model || 'kimi-k2.5',
    body.input_tokens || 0,
    body.output_tokens || 0,
    body.conversation_id || null,
    now,
  ).run();

  return c.json({ id, timestamp: now }, 201);
});
