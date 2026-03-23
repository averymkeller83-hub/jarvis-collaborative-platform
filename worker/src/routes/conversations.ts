import { Hono } from 'hono';
import type { Env } from '../index';

export const conversationRoutes = new Hono<{ Bindings: Env }>();

// GET /api/conversations
conversationRoutes.get('/', async (c) => {
  const agentId = c.req.query('agentId');

  let sql = 'SELECT * FROM conversations WHERE 1=1';
  const params: string[] = [];

  if (agentId) { sql += ' AND agent_id = ?'; params.push(agentId); }
  sql += ' ORDER BY last_message_at DESC';

  const { results } = await c.env.DB.prepare(sql).bind(...params).all();

  const conversations = (results || []).map((c: Record<string, unknown>) => ({
    ...c,
    is_archived: Boolean(c.is_archived),
    tags: typeof c.tags === 'string' ? JSON.parse(c.tags as string) : c.tags,
  }));

  return c.json(conversations);
});

// GET /api/conversations/search
conversationRoutes.get('/search', async (c) => {
  const query = c.req.query('query') || '';
  const agentId = c.req.query('agentId');

  let sql = `SELECT m.* FROM messages m JOIN conversations c ON m.conversation_id = c.id WHERE m.content LIKE ?`;
  const params: string[] = [`%${query}%`];

  if (agentId) { sql += ' AND c.agent_id = ?'; params.push(agentId); }
  sql += ' ORDER BY m.timestamp DESC LIMIT 100';

  const { results } = await c.env.DB.prepare(sql).bind(...params).all();

  const messages = (results || []).map((m: Record<string, unknown>) => ({
    ...m,
    metadata: typeof m.metadata === 'string' ? JSON.parse(m.metadata as string) : m.metadata,
  }));

  return c.json(messages);
});

// GET /api/conversations/:id
conversationRoutes.get('/:id', async (c) => {
  const id = c.req.param('id');
  const limit = parseInt(c.req.query('limit') || '50');

  const conversation = await c.env.DB.prepare(
    'SELECT * FROM conversations WHERE id = ?'
  ).bind(id).first();

  if (!conversation) return c.json({ error: 'Not found' }, 404);

  const { results: messages } = await c.env.DB.prepare(
    'SELECT * FROM messages WHERE conversation_id = ? ORDER BY timestamp ASC LIMIT ?'
  ).bind(id, limit).all();

  return c.json({
    conversation: {
      ...conversation,
      is_archived: Boolean(conversation.is_archived),
      tags: typeof conversation.tags === 'string' ? JSON.parse(conversation.tags as string) : conversation.tags,
    },
    messages: (messages || []).map((m: Record<string, unknown>) => ({
      ...m,
      metadata: typeof m.metadata === 'string' ? JSON.parse(m.metadata as string) : m.metadata,
    })),
  });
});

// POST /api/conversations — Create a new conversation
conversationRoutes.post('/', async (c) => {
  const { agent_id, project_id, title } = await c.req.json<{
    agent_id?: string;
    project_id?: string;
    title?: string;
  }>();

  const id = `conv-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  const agentId = agent_id || 'agent-001';
  const projId = project_id || 'proj-001';

  // Disable FK checks for this insert (agent may not exist yet)
  await c.env.DB.prepare('PRAGMA foreign_keys = OFF').run();
  await c.env.DB.prepare(
    'INSERT INTO conversations (id, agent_id, project_id, started_at, last_message_at, message_count, is_archived, tags, title) VALUES (?, ?, ?, ?, ?, 0, 0, ?, ?)'
  ).bind(id, agentId, projId, now, now, '[]', title || null).run();
  await c.env.DB.prepare('PRAGMA foreign_keys = ON').run();

  return c.json({
    id,
    agent_id: agentId,
    project_id: projId,
    started_at: now,
    last_message_at: now,
    message_count: 0,
    is_archived: false,
    tags: [],
    title: title || null,
  }, 201);
});

// POST /api/conversations/:id/messages
conversationRoutes.post('/:id/messages', async (c) => {
  const conversationId = c.req.param('id');
  const { role, content } = await c.req.json<{ role: string; content: string }>();
  const id = `msg-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    'INSERT INTO messages (id, conversation_id, role, content, timestamp, metadata) VALUES (?, ?, ?, ?, ?, ?)'
  ).bind(id, conversationId, role, content, now, '{}').run();

  await c.env.DB.prepare(
    'UPDATE conversations SET last_message_at = ?, message_count = message_count + 1 WHERE id = ?'
  ).bind(now, conversationId).run();

  return c.json({ id, conversation_id: conversationId, role, content, timestamp: now, metadata: {} }, 201);
});
