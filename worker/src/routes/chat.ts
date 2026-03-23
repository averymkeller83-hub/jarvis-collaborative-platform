import { Hono } from 'hono';
import type { Env } from '../index';

export const chatRoutes = new Hono<{ Bindings: Env }>();

const DISCORD_API = 'https://discord.com/api/v10';

interface SendRequest {
  conversation_id: string;
  message: string;
}

// Send message to Discord via bot token
async function sendToDiscord(
  botToken: string,
  channelId: string,
  message: string
): Promise<{ id: string; timestamp: string }> {
  const sendRes = await fetch(`${DISCORD_API}/channels/${channelId}/messages`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bot ${botToken}`,
    },
    body: JSON.stringify({ content: message }),
  });

  if (!sendRes.ok) {
    const err = await sendRes.text();
    throw new Error(`Discord send failed: ${err}`);
  }

  return await sendRes.json() as { id: string; timestamp: string };
}

// Store a message locally in D1
async function storeMessage(db: D1Database, conversationId: string, role: string, content: string, discordMsgId?: string) {
  const id = `msg-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();

  await db.prepare(
    'INSERT INTO messages (id, conversation_id, role, content, timestamp, metadata) VALUES (?, ?, ?, ?, ?, ?)'
  ).bind(id, conversationId, role, content, now, JSON.stringify({ discord_message_id: discordMsgId || null })).run();

  await db.prepare(
    'UPDATE conversations SET last_message_at = ?, message_count = message_count + 1 WHERE id = ?'
  ).bind(now, conversationId).run();

  return { id, conversation_id: conversationId, role, content, timestamp: now, metadata: { discord_message_id: discordMsgId } };
}

// Auto-title conversation from first user message
async function autoTitle(db: D1Database, conversationId: string, message: string) {
  const conv = await db.prepare('SELECT title, message_count FROM conversations WHERE id = ?')
    .bind(conversationId).first();

  if (conv && !conv.title && (conv.message_count as number) <= 1) {
    const title = message.length > 60 ? message.slice(0, 57) + '...' : message;
    await db.prepare('UPDATE conversations SET title = ? WHERE id = ?')
      .bind(title, conversationId).run();
  }
}

// POST /api/chat/send — Send message to Discord channel and poll for bot reply
chatRoutes.post('/send', async (c) => {
  const { conversation_id, message } = await c.req.json<SendRequest>();
  const botToken = c.env.DISCORD_BOT_TOKEN;
  const channelId = c.env.DISCORD_CHANNEL_ID;

  if (!botToken || !channelId) {
    return c.json({ error: 'Discord credentials not configured' }, 500);
  }

  const targetBotId = c.env.DISCORD_BOT_ID;

  // Get conversation
  const conv = await c.env.DB.prepare('SELECT * FROM conversations WHERE id = ?')
    .bind(conversation_id).first();
  if (!conv) return c.json({ error: 'Conversation not found' }, 404);

  // Store user message locally
  await storeMessage(c.env.DB, conversation_id, 'user', message);
  await autoTitle(c.env.DB, conversation_id, message);

  // Send message to Discord
  let sentMsg: { id: string; timestamp: string };
  try {
    sentMsg = await sendToDiscord(botToken, channelId, message);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Discord send failed' }, 500);
  }

  // Poll for bot reply (check for messages after our sent message)
  let botReply = '';
  const maxAttempts = 30; // 30 seconds max wait

  for (let i = 0; i < maxAttempts; i++) {
    await new Promise((r) => setTimeout(r, 1000));

    const pollRes = await fetch(
      `${DISCORD_API}/channels/${channelId}/messages?after=${sentMsg.id}&limit=5`,
      {
        headers: { 'Authorization': `Bot ${botToken}` },
      }
    );

    if (!pollRes.ok) continue;

    const msgs = await pollRes.json() as { id: string; content: string; author: { id: string; bot?: boolean } }[];

    // Find a bot reply (any message from a bot after ours)
    const reply = msgs.find((m) => m.author.id === targetBotId && m.content.length > 0);
    if (reply) {
      botReply = reply.content;
      break;
    }
  }

  if (!botReply) {
    return c.json({ error: 'No bot response received within timeout' }, 504);
  }

  // Store bot reply locally
  const stored = await storeMessage(c.env.DB, conversation_id, 'assistant', botReply);
  return c.json(stored);
});

// POST /api/chat/stream — Send to Discord and stream-poll for response
chatRoutes.post('/stream', async (c) => {
  const { conversation_id, message } = await c.req.json<SendRequest>();
  const botToken = c.env.DISCORD_BOT_TOKEN;
  const channelId = c.env.DISCORD_CHANNEL_ID;

  if (!botToken || !channelId) {
    return c.json({ error: 'Discord credentials not configured' }, 500);
  }

  const targetBotId = c.env.DISCORD_BOT_ID;

  const conv = await c.env.DB.prepare('SELECT * FROM conversations WHERE id = ?')
    .bind(conversation_id).first();
  if (!conv) return c.json({ error: 'Conversation not found' }, 404);

  // Store user message
  await storeMessage(c.env.DB, conversation_id, 'user', message);
  await autoTitle(c.env.DB, conversation_id, message);

  // Send message to Discord
  let sentMsg: { id: string };
  try {
    sentMsg = await sendToDiscord(botToken, channelId, message);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Discord send failed' }, 500);
  }

  const db = c.env.DB;
  const convId = conversation_id;

  // Stream-poll: send SSE events as we detect the bot's reply
  const stream = new ReadableStream({
    async start(controller) {
      const encoder = new TextEncoder();
      let lastContent = '';

      function sendEvent(event: string, data: unknown) {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      }

      sendEvent('message_start', { conversation_id: convId });

      let found = false;
      const maxAttempts = 30;

      for (let i = 0; i < maxAttempts; i++) {
        await new Promise((r) => setTimeout(r, 1000));

        try {
          const pollRes = await fetch(
            `${DISCORD_API}/channels/${channelId}/messages?after=${sentMsg.id}&limit=5`,
            {
              headers: { 'Authorization': `Bot ${botToken}` },
            }
          );

          if (!pollRes.ok) continue;

          const msgs = await pollRes.json() as { id: string; content: string; author: { id: string; bot?: boolean } }[];
          const reply = msgs.find((m) => m.author.id === targetBotId && m.content.length > 0);

          if (reply && reply.content !== lastContent) {
            // Send the new content as a delta
            const newPart = reply.content.slice(lastContent.length);
            if (newPart) {
              sendEvent('content_delta', { text: newPart });
            }
            lastContent = reply.content;

            // If the bot has finished (message is complete), break
            // We wait one more poll to see if content is still changing
            if (i > 0) {
              const prevLength = lastContent.length;
              await new Promise((r) => setTimeout(r, 1500));

              const checkRes = await fetch(
                `${DISCORD_API}/channels/${channelId}/messages?after=${sentMsg.id}&limit=5`,
                {
                  headers: { 'Authorization': `Bot ${botToken}` },
                }
              );

              if (checkRes.ok) {
                const checkMsgs = await checkRes.json() as { id: string; content: string; author: { id: string; bot?: boolean } }[];
                const checkReply = checkMsgs.find((m) => m.author.id === targetBotId && m.content.length > 0);

                if (checkReply && checkReply.content.length > prevLength) {
                  const extraPart = checkReply.content.slice(prevLength);
                  sendEvent('content_delta', { text: extraPart });
                  lastContent = checkReply.content;
                }
              }

              found = true;
              break;
            }
          }
        } catch {
          // Continue polling on error
        }
      }

      // Store the final reply
      if (lastContent) {
        await storeMessage(db, convId, 'assistant', lastContent);
      }

      if (!found && !lastContent) {
        sendEvent('error', { message: 'No bot response received' });
      }

      sendEvent('message_stop', { conversation_id: convId });
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': c.req.header('Origin') || '*',
      'Access-Control-Allow-Credentials': 'true',
    },
  });
});

// GET /api/chat/discord-messages — Fetch recent messages from Discord channel
chatRoutes.get('/discord-messages', async (c) => {
  const botToken = c.env.DISCORD_BOT_TOKEN;
  const channelId = c.env.DISCORD_CHANNEL_ID;
  const limit = parseInt(c.req.query('limit') || '50');

  if (!botToken || !channelId) {
    return c.json({ error: 'Discord credentials not configured' }, 500);
  }

  const targetBotId = c.env.DISCORD_BOT_ID;

  const res = await fetch(
    `${DISCORD_API}/channels/${channelId}/messages?limit=${limit}`,
    {
      headers: { 'Authorization': `Bot ${botToken}` },
    }
  );

  if (!res.ok) {
    const err = await res.text();
    return c.json({ error: `Discord API error: ${err}` }, 500);
  }

  const messages = await res.json() as {
    id: string;
    content: string;
    author: { id: string; username: string; bot?: boolean };
    timestamp: string;
  }[];

  // Map to our message format, reversed (oldest first)
  const formatted = messages.reverse().map((m) => ({
    id: m.id,
    role: m.author.id === targetBotId ? 'assistant' : 'user',
    content: m.content,
    timestamp: m.timestamp,
    author: m.author.username,
    is_bot: m.author.id === targetBotId,
  }));

  return c.json(formatted);
});
