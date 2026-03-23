/**
 * Jarvis Claude Bridge Server
 *
 * Bun WebSocket server that bridges the dashboard (HTTPS) to local `claude` CLI processes.
 * Each message spawns a `claude -p` process with `--resume` for multi-turn continuity.
 *
 * Usage: cd bridge && bun run server.ts
 */

import { ObsidianSync } from './obsidian-sync';

const PORT = 18790;
const CLAUDE_BIN = process.env.CLAUDE_BIN || `${process.env.HOME}/.local/bin/claude`;

// Worker API for persisting messages
const WORKER_API_BASE = 'https://avery-keller.net/api';

// Clean env for subprocess — remove nesting guards
const cleanEnv = { ...process.env };
delete cleanEnv.CLAUDECODE;
delete cleanEnv.CLAUDE_CODE_ENTRYPOINT;

// ─── Types ───────────────────────────────────────────────────────────

/** Maps conversationId → claude session ID for multi-turn */
const sessionMap = new Map<string, string>();

/** Maps conversationId → system prompt for consistent persona */
const systemPromptMap = new Map<string, string>();

/** Maps conversationId → teams enabled flag */
const teamsEnabledMap = new Map<string, boolean>();

/** Track active processes so we don't double-send */
const activeProcs = new Map<string, ReturnType<typeof Bun.spawn>>();

interface IncomingMessage {
  type: 'chat.send' | 'chat.resume';
  conversationId: string;
  message: string;
  authToken?: string;
  systemPrompt?: string;
  teamsEnabled?: boolean;
  agentId?: string;
}

// ─── Persistence ─────────────────────────────────────────────────────

async function persistMessage(
  conversationId: string,
  role: string,
  content: string,
  authToken?: string,
) {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) headers['Authorization'] = `Bearer ${authToken}`;

    await fetch(`${WORKER_API_BASE}/conversations/${conversationId}/messages`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ role, content }),
    });
  } catch (err) {
    console.error(`[bridge] Failed to persist ${role} message:`, err);
  }
}

// ─── Agent Memories ──────────────────────────────────────────────────

async function fetchAgentMemories(agentId: string, authToken?: string): Promise<{ key: string; content: string }[]> {
  try {
    const headers: Record<string, string> = {};
    if (authToken) headers['Authorization'] = `Bearer ${authToken}`;
    const res = await fetch(`${WORKER_API_BASE}/agents/${agentId}/memories`, { headers });
    if (!res.ok) return [];
    return await res.json();
  } catch (err) {
    console.error(`[bridge] Failed to fetch memories for agent ${agentId}:`, err);
    return [];
  }
}

async function saveAgentMemory(agentId: string, key: string, content: string, authToken?: string): Promise<void> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) headers['Authorization'] = `Bearer ${authToken}`;
    await fetch(`${WORKER_API_BASE}/agents/${agentId}/memories/${encodeURIComponent(key)}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ content }),
    });
  } catch (err) {
    console.error(`[bridge] Failed to save memory "${key}" for agent ${agentId}:`, err);
  }
}

function formatMemoryBlock(memories: { key: string; content: string }[]): string {
  if (memories.length === 0) return '';
  const entries = memories.map((m) => `- ${m.key}: ${m.content}`).join('\n');
  return `\n\n<agent_memories>\n${entries}\n</agent_memories>`;
}

function extractMemoryTags(text: string): { cleanText: string; memories: { key: string; content: string }[] } {
  const memories: { key: string; content: string }[] = [];
  const regex = /<memory\s+key="([^"]+)">([\s\S]*?)<\/memory>/g;
  let match;
  while ((match = regex.exec(text)) !== null) {
    memories.push({ key: match[1], content: match[2].trim() });
  }
  const cleanText = text.replace(/<memory\s+key="[^"]+">[\s\S]*?<\/memory>/g, '').trim();
  return { cleanText, memories };
}

const MEMORY_EXTRACTION_INSTRUCTION = `

When you learn something important about the user, their preferences, or key facts worth remembering across conversations, output a <memory> tag:
<memory key="short_key_name">content to remember</memory>
You can output multiple memory tags. They will be saved automatically and not shown to the user. Use descriptive snake_case keys. Only save genuinely useful, stable information — not transient details.`;

// ─── Handle Chat Message ─────────────────────────────────────────────

async function handleChatMessage(ws: any, msg: IncomingMessage) {
  const { conversationId, message, authToken, systemPrompt, teamsEnabled, agentId } = msg;

  // Don't allow concurrent messages to same conversation
  if (activeProcs.has(conversationId)) {
    ws.send(JSON.stringify({ type: 'error', message: 'A message is already being processed for this conversation' }));
    return;
  }

  // Store system prompt for this conversation (first message sets it, subsequent messages reuse)
  if (systemPrompt) {
    systemPromptMap.set(conversationId, systemPrompt);
  }

  // Store teams enabled flag for this conversation
  if (teamsEnabled !== undefined) {
    teamsEnabledMap.set(conversationId, teamsEnabled);
  }

  // Persist user message to D1
  persistMessage(conversationId, 'user', message, authToken);

  // Fetch agent memories and build enhanced system prompt
  let memoriesBlock = '';
  if (agentId) {
    const memories = await fetchAgentMemories(agentId, authToken);
    memoriesBlock = formatMemoryBlock(memories);
    if (memories.length > 0) {
      console.log(`[bridge] Loaded ${memories.length} memories for agent ${agentId}`);
    }
  }

  // Build claude args
  const args = [CLAUDE_BIN, '-p', message, '--output-format', 'stream-json', '--verbose'];

  // Add system prompt if available for this conversation (with memories + vault knowledge + extraction instruction)
  const baseSystemPrompt = systemPromptMap.get(conversationId) || '';
  const vaultContext = obsidianSync?.getCachedKnowledge() || '';
  const enhancedSystemPrompt = baseSystemPrompt + memoriesBlock + vaultContext + (agentId ? MEMORY_EXTRACTION_INSTRUCTION : '');
  if (enhancedSystemPrompt.trim()) {
    args.push('--system-prompt', enhancedSystemPrompt);
  }

  const existingSessionId = sessionMap.get(conversationId);
  if (existingSessionId) {
    // Resume existing conversation
    args.push('--resume', existingSessionId);
  }
  // If no session yet, claude will create one — we'll capture it from the init event

  // Build per-process env — set agent teams flag if enabled
  const procEnv = { ...cleanEnv };
  if (teamsEnabledMap.get(conversationId)) {
    procEnv.CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS = '1';
  }

  console.log(`[bridge] Spawning claude for ${conversationId}${existingSessionId ? ` (resume ${existingSessionId.slice(0, 8)}...)` : ' (new session)'}${teamsEnabledMap.get(conversationId) ? ' [teams]' : ''}`);

  const proc = Bun.spawn(args, {
    stdout: 'pipe',
    stderr: 'pipe',
    env: procEnv,
  });

  activeProcs.set(conversationId, proc);

  // Stream stdout
  let fullText = '';
  let buffer = '';
  const reader = proc.stdout.getReader();
  const decoder = new TextDecoder();

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        if (line.trim() === '') continue;

        let data: any;
        try {
          data = JSON.parse(line);
        } catch {
          continue;
        }

        // Capture session ID from init event
        if (data.type === 'system' && data.subtype === 'init' && data.session_id) {
          sessionMap.set(conversationId, data.session_id);
        }

        // content_block_delta — streaming text chunk
        if (data.type === 'content_block_delta' && data.delta?.text) {
          fullText += data.delta.text;
          try { ws.send(JSON.stringify({ type: 'content_delta', text: data.delta.text })); } catch {}
        }

        // assistant message — may contain text blocks
        if (data.type === 'assistant' && data.message?.content) {
          for (const block of data.message.content) {
            if (block.type === 'text' && block.text) {
              fullText += block.text;
              try { ws.send(JSON.stringify({ type: 'content_delta', text: block.text })); } catch {}
            }
          }
        }

        // result — response complete
        if (data.type === 'result') {
          // Capture session ID from result too
          if (data.session_id) {
            sessionMap.set(conversationId, data.session_id);
          }

          // Extract text from result if we didn't get content_block_deltas
          if (data.result && typeof data.result === 'string' && !fullText) {
            fullText = data.result;
            try { ws.send(JSON.stringify({ type: 'content_delta', text: data.result })); } catch {}
          }
        }
      }
    }
  } catch (err) {
    console.error(`[bridge] Stream error for ${conversationId}:`, err);
  }

  // Process remaining buffer
  if (buffer.trim()) {
    try {
      const data = JSON.parse(buffer);
      if (data.type === 'result' && data.session_id) {
        sessionMap.set(conversationId, data.session_id);
      }
      if (data.result && typeof data.result === 'string' && !fullText) {
        fullText = data.result;
        try { ws.send(JSON.stringify({ type: 'content_delta', text: data.result })); } catch {}
      }
    } catch {}
  }

  // Extract memory tags before signalling completion
  if (agentId && fullText) {
    const { cleanText, memories: extracted } = extractMemoryTags(fullText);
    if (extracted.length > 0) {
      console.log(`[bridge] Extracted ${extracted.length} memories from response`);
      // Send content_replace so frontend shows clean text (without memory tags)
      fullText = cleanText;
      try { ws.send(JSON.stringify({ type: 'content_replace', text: cleanText })); } catch {}
      // Fire-and-forget: save each extracted memory
      for (const mem of extracted) {
        saveAgentMemory(agentId, mem.key, mem.content, authToken);
      }
    }
  }

  // Signal completion
  try { ws.send(JSON.stringify({ type: 'message_stop', conversationId })); } catch {}

  // Persist assistant response (clean text, without memory tags)
  if (fullText) {
    persistMessage(conversationId, 'assistant', fullText, authToken);
  }

  // Read stderr for debugging
  try {
    const errText = await new Response(proc.stderr).text();
    if (errText.trim()) {
      console.log(`[bridge] claude stderr for ${conversationId}:`, errText.slice(0, 200));
    }
  } catch {}

  activeProcs.delete(conversationId);
  console.log(`[bridge] Response complete for ${conversationId} (${fullText.length} chars)`);
}

// ─── Bun WebSocket Server ────────────────────────────────────────────

console.log(`[bridge] Claude bridge starting on ws://127.0.0.1:${PORT}`);

Bun.serve({
  port: PORT,
  fetch(req, server) {
    if (server.upgrade(req)) return;
    return new Response('Jarvis Claude Bridge — connect via WebSocket', { status: 200 });
  },
  websocket: {
    open(ws) {
      console.log('[bridge] Client connected');
      ws.send(JSON.stringify({ type: 'connected' }));
    },
    async message(ws, raw) {
      let msg: IncomingMessage;
      try {
        msg = JSON.parse(typeof raw === 'string' ? raw : new TextDecoder().decode(raw as ArrayBuffer));
      } catch {
        ws.send(JSON.stringify({ type: 'error', message: 'Invalid JSON' }));
        return;
      }

      if (msg.type === 'chat.send' || msg.type === 'chat.resume') {
        if (!msg.conversationId || !msg.message) {
          ws.send(JSON.stringify({ type: 'error', message: 'Missing conversationId or message' }));
          return;
        }
        try {
          await handleChatMessage(ws, msg);
        } catch (err) {
          console.error(`[bridge] Error:`, err);
          ws.send(JSON.stringify({ type: 'error', message: String(err) }));
        }
      } else {
        ws.send(JSON.stringify({ type: 'error', message: `Unknown type: ${(msg as any).type}` }));
      }
    },
    close(ws) {
      console.log('[bridge] Client disconnected');
    },
  },
});

// ─── Obsidian Sync ──────────────────────────────────────────────────

let obsidianSync: ObsidianSync | null = null;

const authToken = process.env.JARVIS_AUTH_TOKEN;
if (authToken) {
  obsidianSync = new ObsidianSync(authToken);
  obsidianSync.start();
  console.log('[bridge] Obsidian sync started');
} else {
  console.log('[bridge] Obsidian sync disabled — set JARVIS_AUTH_TOKEN');
}

// Cleanup
function shutdown() {
  console.log('\n[bridge] Shutting down...');
  obsidianSync?.stop();
  for (const [id, proc] of activeProcs) {
    try { proc.kill(); } catch {}
    activeProcs.delete(id);
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
