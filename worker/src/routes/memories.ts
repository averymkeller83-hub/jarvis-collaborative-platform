import { Hono } from 'hono';
import type { Env } from '../index';

export const memoryRoutes = new Hono<{ Bindings: Env }>();

// GET /api/agents/:id/memories — List all memories for an agent
memoryRoutes.get('/:id/memories', async (c) => {
  const agentId = c.req.param('id');

  const { results } = await c.env.DB.prepare(
    'SELECT * FROM agent_memories WHERE agent_id = ? ORDER BY updated_at DESC'
  ).bind(agentId).all();

  return c.json(results || []);
});

// PUT /api/agents/:id/memories/:key — Create or update a memory
memoryRoutes.put('/:id/memories/:key', async (c) => {
  const agentId = c.req.param('id');
  const key = c.req.param('key');
  const { content } = await c.req.json<{ content: string }>();
  const now = new Date().toISOString();

  // Upsert: try update first, then insert
  const existing = await c.env.DB.prepare(
    'SELECT id FROM agent_memories WHERE agent_id = ? AND key = ?'
  ).bind(agentId, key).first();

  if (existing) {
    await c.env.DB.prepare(
      'UPDATE agent_memories SET content = ?, updated_at = ? WHERE agent_id = ? AND key = ?'
    ).bind(content, now, agentId, key).run();

    return c.json({ id: existing.id, agent_id: agentId, key, content, updated_at: now });
  } else {
    const id = `mem-${crypto.randomUUID().slice(0, 8)}`;

    await c.env.DB.prepare(
      'INSERT INTO agent_memories (id, agent_id, key, content, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).bind(id, agentId, key, content, now, now).run();

    return c.json({ id, agent_id: agentId, key, content, created_at: now, updated_at: now }, 201);
  }
});

// DELETE /api/agents/:id/memories/:key — Delete a memory
memoryRoutes.delete('/:id/memories/:key', async (c) => {
  const agentId = c.req.param('id');
  const key = c.req.param('key');

  const result = await c.env.DB.prepare(
    'DELETE FROM agent_memories WHERE agent_id = ? AND key = ?'
  ).bind(agentId, key).run();

  if (result.meta.changes === 0) {
    return c.json({ error: 'Memory not found' }, 404);
  }

  return c.json({ success: true });
});
