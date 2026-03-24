/**
 * Jarvis Claude Bridge Server
 *
 * Bun WebSocket server that bridges the dashboard (HTTPS) to local `claude` CLI processes.
 * Each message spawns a `claude -p` process with `--resume` for multi-turn continuity.
 *
 * Usage: cd bridge && bun run server.ts
 */

import { ObsidianSync } from './obsidian-sync';
import { saveExchange, extractAndSaveMemories } from './conversation-memory';
import { getRelevantMemories } from './memory-retrieval';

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

/** Track the latest connected WebSocket client so responses survive reconnects */
let activeWs: any = null;

/** Safe send to the latest active client — survives reconnects */
function wsSend(data: string) {
  if (activeWs) {
    try { activeWs.send(data); } catch {}
  }
}

interface IncomingMessage {
  type: 'chat.send' | 'chat.resume' | 'swarm.status' | 'swarm.init' | 'swarm.init.all' | 'swarm.stop' | 'deploy';
  conversationId: string;
  message: string;
  authToken?: string;
  systemPrompt?: string;
  teamsEnabled?: boolean;
  agentId?: string;
  rufloEnabled?: boolean;
  topology?: string;
  maxAgents?: number;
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

// ─── Kimi Usage Persistence ──────────────────────────────────────────

async function persistKimiUsage(
  model: string,
  inputTokens: number,
  outputTokens: number,
  conversationId?: string,
  authToken?: string,
) {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) headers['Authorization'] = `Bearer ${authToken}`;

    await fetch(`${WORKER_API_BASE}/kimi/usage`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        input_tokens: inputTokens,
        output_tokens: outputTokens,
        conversation_id: conversationId,
      }),
    });
  } catch (err) {
    console.error('[bridge] Failed to persist Kimi usage:', err);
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

// ─── Activity Logging ────────────────────────────────────────────────

/** Log an activity event to the Worker API */
async function logActivity(
  activity: {
    activity_type: string;
    title: string;
    severity?: string;
    description?: string;
    actor_type?: string;
    actor_id?: string;
    actor_name?: string;
    project_id?: string;
    agent_id?: string;
    metadata?: Record<string, unknown>;
  },
  authToken?: string,
): Promise<void> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) headers['Authorization'] = `Bearer ${authToken}`;
    await fetch(`${WORKER_API_BASE}/activities`, {
      method: 'POST',
      headers,
      body: JSON.stringify(activity),
    });
    console.log(`[Activity] Logged: ${activity.activity_type} — ${activity.title}`);
  } catch (err) {
    console.error(`[Activity] Failed to log activity:`, err);
  }
}

// ─── Agent Status Helpers ────────────────────────────────────────────

/** Send a heartbeat for an agent */
async function sendAgentHeartbeat(
  agentId: string,
  body?: Record<string, unknown>,
  authToken?: string,
): Promise<void> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) headers['Authorization'] = `Bearer ${authToken}`;
    await fetch(`${WORKER_API_BASE}/agents/${agentId}/heartbeat`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body || {}),
    });
    console.log(`[AgentStatus] Heartbeat sent for agent ${agentId}`);
  } catch (err) {
    console.error(`[AgentStatus] Failed to send heartbeat for agent ${agentId}:`, err);
  }
}

/** Update an agent's status via PATCH */
async function updateAgentStatus(
  agentId: string,
  status: string,
  extra?: Record<string, unknown>,
  authToken?: string,
): Promise<void> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) headers['Authorization'] = `Bearer ${authToken}`;
    await fetch(`${WORKER_API_BASE}/agents/${agentId}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ status, ...extra }),
    });
    console.log(`[AgentStatus] Agent ${agentId} status updated to "${status}"`);
  } catch (err) {
    console.error(`[AgentStatus] Failed to update status for agent ${agentId}:`, err);
  }
}

/** Maps agentId → heartbeat interval timer */
const heartbeatIntervals = new Map<string, ReturnType<typeof setInterval>>();

const HEARTBEAT_INTERVAL_MS = 60_000; // 60 seconds

/** Start periodic heartbeat for an agent while its process is running */
function startAgentHeartbeat(agentId: string, authToken?: string): void {
  // Clear any existing interval for this agent
  stopAgentHeartbeat(agentId);

  const interval = setInterval(() => {
    sendAgentHeartbeat(agentId, { status: 'working' }, authToken);
  }, HEARTBEAT_INTERVAL_MS);

  heartbeatIntervals.set(agentId, interval);
  console.log(`[AgentStatus] Started periodic heartbeat for agent ${agentId} (every ${HEARTBEAT_INTERVAL_MS / 1000}s)`);
}

/** Stop periodic heartbeat for an agent */
function stopAgentHeartbeat(agentId: string): void {
  const interval = heartbeatIntervals.get(agentId);
  if (interval) {
    clearInterval(interval);
    heartbeatIntervals.delete(agentId);
    console.log(`[AgentStatus] Stopped periodic heartbeat for agent ${agentId}`);
  }
}

// ─── RuFlow Agent Status Polling ─────────────────────────────────────

let rufloStatusInterval: ReturnType<typeof setInterval> | null = null;
const RUFLO_POLL_INTERVAL_MS = 10_000; // 10 seconds — swarm_status_update fires at this cadence

/** Track last-known agent statuses for change detection (swarm_agent_update) */
const lastAgentStatuses = new Map<string, string>();

/** Normalize RuFlow agent status to our canonical statuses */
const RUFLO_STATUS_MAP: Record<string, string> = {
  running: 'working', active: 'working', idle: 'idle',
  completed: 'complete', failed: 'error', error: 'error', stopped: 'terminated',
};

/** Parse ruflo status output, update Worker API, and broadcast WS updates */
async function pollRufloAgentStatuses(authToken?: string): Promise<void> {
  try {
    const proc = Bun.spawn([RUFLO_BIN, 'status', '--format', 'json'], {
      stdout: 'pipe',
      stderr: 'pipe',
      env: cleanEnv,
      cwd: PROJECT_ROOT,
    });
    const output = await new Response(proc.stdout).text();
    await new Response(proc.stderr).text(); // drain stderr

    if (!output.trim()) return;
    const data = JSON.parse(output);

    // Expected shape: { agents: [{ id, status, task, ... }] } or similar
    const agents = data.agents || data.swarm?.agents || [];
    const agentList: Array<Record<string, unknown>> = [];

    for (const agent of agents) {
      if (!agent.id) continue;
      const mappedStatus = RUFLO_STATUS_MAP[agent.status?.toLowerCase()] || agent.status;
      const agentData = {
        id: agent.id,
        name: agent.name || agent.id,
        role: agent.role || agent.type || 'worker',
        status: mappedStatus,
        current_task: agent.task || agent.current_task || undefined,
        progress: agent.progress,
      };
      agentList.push(agentData);

      await sendAgentHeartbeat(agent.id, {
        status: mappedStatus,
        current_task: agentData.current_task,
      }, authToken);
      console.log(`[Swarm] RuFlow agent ${agent.id}: ${mappedStatus}`);

      // Detect per-agent status change → emit swarm_agent_update
      const prevStatus = lastAgentStatuses.get(agent.id);
      if (prevStatus !== undefined && prevStatus !== mappedStatus) {
        wsSend(JSON.stringify({
          type: 'swarm_agent_update',
          agent: agentData,
          previous_status: prevStatus,
          timestamp: new Date().toISOString(),
        }));
        console.log(`[Swarm] Agent ${agent.id} status changed: ${prevStatus} → ${mappedStatus}`);
      }
      lastAgentStatuses.set(agent.id, mappedStatus);
    }

    // Broadcast swarm_status_update with full agent list
    wsSend(JSON.stringify({
      type: 'swarm_status_update',
      session_id: activeSwarmSessionId,
      active: true,
      agents: agentList,
      topology: null, // Will be filled from session context if available
      timestamp: new Date().toISOString(),
    }));
  } catch (err) {
    // ruflo may not be running — this is expected and non-fatal
    console.log(`[Swarm] RuFlow status poll skipped: ${err}`);
  }
}

/** Start polling RuFlow for agent statuses */
function startRufloStatusPolling(authToken?: string): void {
  if (rufloStatusInterval) return; // already polling
  rufloStatusInterval = setInterval(() => {
    pollRufloAgentStatuses(authToken);
  }, RUFLO_POLL_INTERVAL_MS);
  console.log(`[Swarm] Started RuFlow status polling (every ${RUFLO_POLL_INTERVAL_MS / 1000}s)`);
}

/** Stop polling RuFlow for agent statuses */
function stopRufloStatusPolling(): void {
  if (rufloStatusInterval) {
    clearInterval(rufloStatusInterval);
    rufloStatusInterval = null;
    console.log(`[Swarm] Stopped RuFlow status polling`);
  }
}

// ─── Handle Swarm Status ─────────────────────────────────────────────

const RUFLO_BIN = process.env.RUFLO_BIN || `${process.env.HOME}/.npm-global/bin/ruflo`;

async function handleSwarmStatus(authToken?: string) {
  try {
    const proc = Bun.spawn([RUFLO_BIN, 'status', '--format', 'json'], {
      stdout: 'pipe',
      stderr: 'pipe',
      env: { ...cleanEnv, CLAUDE_FLOW_MODE: 'v3' },
      cwd: PROJECT_ROOT,
    });
    const output = await new Response(proc.stdout).text();
    const errText = await new Response(proc.stderr).text();
    if (errText.trim()) {
      console.log('[Swarm] ruflo status stderr:', errText.slice(0, 200));
    }
    const data = JSON.parse(output || '{}');

    // Sync agent statuses from RuFlow to Worker API
    const agents = data.agents || data.swarm?.agents || [];
    const statusMap: Record<string, string> = {
      running: 'working', active: 'working', idle: 'idle',
      completed: 'complete', failed: 'error', error: 'error', stopped: 'terminated',
    };
    for (const agent of agents) {
      if (!agent.id) continue;
      const mappedStatus = statusMap[agent.status?.toLowerCase()] || agent.status;
      await updateAgentStatus(agent.id, mappedStatus, {
        current_task: agent.task || agent.current_task || undefined,
      }, authToken);
    }

    wsSend(JSON.stringify({ type: 'swarm.status', data }));
  } catch (err) {
    wsSend(JSON.stringify({ type: 'swarm.status', data: null, error: String(err) }));
  }
}

// ─── Swarm Session Persistence ──────────────────────────────────────

/** Track active swarm session ID */
let activeSwarmSessionId: string | null = null;

/** Track agent IDs spawned by the current swarm session */
const swarmAgentIds: string[] = [];

/** Register a swarm agent in the Worker API */
async function registerSwarmAgent(
  name: string,
  role: string,
  authToken?: string,
): Promise<string | null> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) headers['Authorization'] = `Bearer ${authToken}`;
    const res = await fetch(`${WORKER_API_BASE}/agents`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name,
        task: `Swarm agent — role: ${role}`,
        skills: ['swarm', role],
      }),
    });
    const data = await res.json() as { id?: string };
    if (data.id) {
      swarmAgentIds.push(data.id);
      console.log(`[Swarm] Registered agent ${data.id} (${name}, role=${role})`);
      return data.id;
    }
  } catch (err) {
    console.error(`[Swarm] Failed to register agent ${name}:`, err);
  }
  return null;
}

/** Update all tracked swarm agents to a given status */
async function updateAllSwarmAgents(status: string, authToken?: string): Promise<void> {
  for (const agentId of swarmAgentIds) {
    await updateAgentStatus(agentId, status, undefined, authToken);
  }
}

async function createSwarmSession(topology: string, maxAgents: number, authToken?: string): Promise<string> {
  const sessionId = `swarm-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) headers['Authorization'] = `Bearer ${authToken}`;
    await fetch(`${WORKER_API_BASE}/swarm/sessions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ id: sessionId, topology, max_agents: maxAgents }),
    });
    console.log(`[Swarm] Created swarm session ${sessionId}`);
  } catch (err) {
    console.error('[Swarm] Failed to create swarm session:', err);
  }
  return sessionId;
}

async function stopSwarmSession(sessionId: string, authToken?: string): Promise<void> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) headers['Authorization'] = `Bearer ${authToken}`;
    await fetch(`${WORKER_API_BASE}/swarm/sessions/${sessionId}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ status: 'stopped', stopped_at: new Date().toISOString() }),
    });
    console.log(`[Swarm] Stopped swarm session ${sessionId}`);
  } catch (err) {
    console.error('[Swarm] Failed to stop swarm session:', err);
  }
}

// ─── Handle Swarm Init ──────────────────────────────────────────────

async function handleSwarmInit(topology: string, maxAgents: number, task?: string, authToken?: string) {
  console.log(`[Swarm] Spawning ruflo swarm init (topology=${topology}, maxAgents=${maxAgents}, task=${task || 'none'})`);

  // Create persistent session record
  const sessionId = await createSwarmSession(topology, maxAgents, authToken);
  activeSwarmSessionId = sessionId;

  // Clear previously tracked swarm agents
  swarmAgentIds.length = 0;

  // Build command args with task description
  const args = [RUFLO_BIN, 'swarm', 'init', '--topology', topology, '--max-agents', String(maxAgents), '--v3-mode'];
  if (task) {
    args.push('--task', task);
  }

  // Build env with required RuFlow v3 variables
  const swarmEnv = {
    ...cleanEnv,
    CLAUDE_FLOW_MODE: 'v3',
    CLAUDE_FLOW_HOOKS_ENABLED: 'true',
  };

  try {
    const proc = Bun.spawn(args, {
      stdout: 'pipe',
      stderr: 'pipe',
      env: swarmEnv,
      cwd: PROJECT_ROOT,
    });

    const reader = proc.stdout.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const line of lines) {
          if (line.trim()) {
            // Emit both legacy and new protocol message
            wsSend(JSON.stringify({ type: 'swarm.init.output', data: line }));
            wsSend(JSON.stringify({ type: 'swarm_output', stream: 'stdout', data: line, session_id: sessionId, timestamp: new Date().toISOString() }));
          }
        }
      }
    } catch (err) {
      console.error('[Swarm] swarm init stream error:', err);
    }

    if (buffer.trim()) {
      wsSend(JSON.stringify({ type: 'swarm.init.output', data: buffer }));
      wsSend(JSON.stringify({ type: 'swarm_output', stream: 'stdout', data: buffer, session_id: sessionId, timestamp: new Date().toISOString() }));
    }

    const errText = await new Response(proc.stderr).text();
    if (errText.trim()) {
      console.log('[Swarm] ruflo swarm init stderr:', errText.slice(0, 200));
      // Stream stderr lines as swarm_output
      for (const errLine of errText.split('\n')) {
        if (errLine.trim()) {
          wsSend(JSON.stringify({ type: 'swarm_output', stream: 'stderr', data: errLine, session_id: sessionId, timestamp: new Date().toISOString() }));
        }
      }
    }

    // Register agents in Worker API based on topology
    const agentRoles = getAgentRolesForTopology(topology, maxAgents);
    for (const { name, role } of agentRoles) {
      const agentId = await registerSwarmAgent(name, role, authToken);
      if (agentId) {
        // Set initial status to "spawning" then "working"
        await updateAgentStatus(agentId, 'working', { current_task: task || 'Swarm task' }, authToken);
        // Track initial status for change detection
        lastAgentStatuses.set(agentId, 'working');
        logActivity({
          activity_type: 'agent',
          title: 'Swarm agent spawned',
          severity: 'info',
          description: `Agent ${name} (${role}) spawned in swarm session ${sessionId}`,
          actor_type: 'system',
          actor_name: 'Bridge',
          agent_id: agentId,
          metadata: { session_id: sessionId, role, topology },
        }, authToken);
        // Emit swarm_agent_update for newly spawned agent
        wsSend(JSON.stringify({
          type: 'swarm_agent_update',
          agent: { id: agentId, name, role, status: 'working', current_task: task || 'Swarm task' },
          previous_status: null,
          timestamp: new Date().toISOString(),
        }));
      }
    }

    // Update session with actual agent count
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) headers['Authorization'] = `Bearer ${authToken}`;
      await fetch(`${WORKER_API_BASE}/swarm/sessions/${sessionId}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ agent_count: swarmAgentIds.length }),
      });
    } catch {}

    // Start polling RuFlow for agent statuses now that swarm is running
    startRufloStatusPolling(authToken);
    logActivity({
      activity_type: 'system',
      title: 'Swarm started',
      severity: 'info',
      description: `RuFlow swarm initialized (topology=${topology}, maxAgents=${maxAgents}, agents=${swarmAgentIds.length})`,
      actor_type: 'system',
      actor_name: 'Bridge',
      metadata: { session_id: sessionId, topology, max_agents: maxAgents, task },
    }, authToken);
    console.log(`[Swarm] Session ${sessionId} initialized — ${swarmAgentIds.length} agents registered, polling started`);

    // Legacy init done message
    wsSend(JSON.stringify({ type: 'swarm.init.done', sessionId, agentCount: swarmAgentIds.length }));

    // New protocol: swarm_init_result
    wsSend(JSON.stringify({
      type: 'swarm_init_result',
      success: true,
      session_id: sessionId,
      topology,
      max_agents: maxAgents,
      agent_count: swarmAgentIds.length,
      agents: agentRoles.map((r, i) => ({
        id: swarmAgentIds[i] || null,
        name: r.name,
        role: r.role,
        status: 'working',
      })),
      task: task || null,
      timestamp: new Date().toISOString(),
    }));
  } catch (err) {
    wsSend(JSON.stringify({ type: 'swarm.init.output', data: `Error: ${err}` }));
    wsSend(JSON.stringify({ type: 'swarm.init.done', error: String(err) }));
    // New protocol: swarm_init_result with error
    wsSend(JSON.stringify({
      type: 'swarm_init_result',
      success: false,
      error: String(err),
      session_id: sessionId,
      timestamp: new Date().toISOString(),
    }));
  }
}

/** Determine agent roles based on swarm topology */
function getAgentRolesForTopology(topology: string, maxAgents: number): Array<{ name: string; role: string }> {
  const agents: Array<{ name: string; role: string }> = [];
  switch (topology) {
    case 'star':
      agents.push({ name: 'Coordinator', role: 'coordinator' });
      for (let i = 1; i < maxAgents; i++) {
        agents.push({ name: `Worker-${i}`, role: 'worker' });
      }
      break;
    case 'mesh':
      for (let i = 0; i < maxAgents; i++) {
        agents.push({ name: `Node-${i + 1}`, role: 'mesh-node' });
      }
      break;
    case 'hierarchical':
    case 'hierarchical-mesh':
      agents.push({ name: 'Queen', role: 'queen' });
      const supervisors = Math.min(Math.floor(maxAgents / 3), 3);
      for (let i = 0; i < supervisors; i++) {
        agents.push({ name: `Supervisor-${i + 1}`, role: 'supervisor' });
      }
      const workers = maxAgents - 1 - supervisors;
      for (let i = 0; i < workers; i++) {
        agents.push({ name: `Worker-${i + 1}`, role: 'worker' });
      }
      break;
    case 'ring':
      for (let i = 0; i < maxAgents; i++) {
        agents.push({ name: `Ring-${i + 1}`, role: 'ring-node' });
      }
      break;
    default:
      agents.push({ name: 'Coordinator', role: 'coordinator' });
      for (let i = 1; i < maxAgents; i++) {
        agents.push({ name: `Agent-${i}`, role: 'worker' });
      }
  }
  return agents;
}

// ─── Handle Swarm Stop ──────────────────────────────────────────────

async function handleSwarmStop(authToken?: string) {
  console.log('[Swarm] Spawning ruflo swarm stop');

  // Stop RuFlow agent status polling
  stopRufloStatusPolling();

  const stoppingSessionId = activeSwarmSessionId;

  // Update all swarm agents to "terminated" status and emit per-agent updates
  await updateAllSwarmAgents('terminated', authToken);
  for (const agentId of swarmAgentIds) {
    const prevStatus = lastAgentStatuses.get(agentId) || 'working';
    wsSend(JSON.stringify({
      type: 'swarm_agent_update',
      agent: { id: agentId, status: 'terminated' },
      previous_status: prevStatus,
      timestamp: new Date().toISOString(),
    }));
    lastAgentStatuses.delete(agentId);
    logActivity({
      activity_type: 'agent',
      title: 'Swarm agent stopped',
      severity: 'info',
      description: `Agent ${agentId} stopped with swarm`,
      actor_type: 'system',
      actor_name: 'Bridge',
      agent_id: agentId,
    }, authToken);
  }
  const stoppedCount = swarmAgentIds.length;
  swarmAgentIds.length = 0;

  // Stop persistent session record
  if (activeSwarmSessionId) {
    await stopSwarmSession(activeSwarmSessionId, authToken);
    logActivity({
      activity_type: 'system',
      title: 'Swarm stopped',
      severity: 'info',
      description: `Swarm session stopped (${stoppedCount} agents terminated)`,
      actor_type: 'system',
      actor_name: 'Bridge',
      metadata: { session_id: activeSwarmSessionId, agents_stopped: stoppedCount },
    }, authToken);
    activeSwarmSessionId = null;
    console.log(`[Swarm] Swarm stopped — ${stoppedCount} agents terminated, polling stopped`);
  }

  try {
    const proc = Bun.spawn([RUFLO_BIN, 'swarm', 'stop'], {
      stdout: 'pipe',
      stderr: 'pipe',
      env: { ...cleanEnv, CLAUDE_FLOW_MODE: 'v3', CLAUDE_FLOW_HOOKS_ENABLED: 'true' },
      cwd: PROJECT_ROOT,
    });

    const reader = proc.stdout.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const line of lines) {
          if (line.trim()) {
            wsSend(JSON.stringify({ type: 'swarm.stop.output', data: line }));
            wsSend(JSON.stringify({ type: 'swarm_output', stream: 'stdout', data: line, session_id: stoppingSessionId, timestamp: new Date().toISOString() }));
          }
        }
      }
    } catch (err) {
      console.error('[Swarm] swarm stop stream error:', err);
    }

    if (buffer.trim()) {
      wsSend(JSON.stringify({ type: 'swarm.stop.output', data: buffer }));
      wsSend(JSON.stringify({ type: 'swarm_output', stream: 'stdout', data: buffer, session_id: stoppingSessionId, timestamp: new Date().toISOString() }));
    }

    const errText = await new Response(proc.stderr).text();
    if (errText.trim()) {
      console.log('[Swarm] ruflo swarm stop stderr:', errText.slice(0, 200));
      for (const errLine of errText.split('\n')) {
        if (errLine.trim()) {
          wsSend(JSON.stringify({ type: 'swarm_output', stream: 'stderr', data: errLine, session_id: stoppingSessionId, timestamp: new Date().toISOString() }));
        }
      }
    }

    // Legacy stop done
    wsSend(JSON.stringify({ type: 'swarm.stop.done' }));

    // New protocol: swarm_stopped
    wsSend(JSON.stringify({
      type: 'swarm_stopped',
      session_id: stoppingSessionId,
      agents_stopped: stoppedCount,
      timestamp: new Date().toISOString(),
    }));
  } catch (err) {
    wsSend(JSON.stringify({ type: 'swarm.stop.output', data: `Error: ${err}` }));
    wsSend(JSON.stringify({ type: 'swarm.stop.done', error: String(err) }));
    wsSend(JSON.stringify({
      type: 'swarm_stopped',
      session_id: stoppingSessionId,
      agents_stopped: stoppedCount,
      error: String(err),
      timestamp: new Date().toISOString(),
    }));
  }
}

// ─── Handle Swarm Init All (multi-project) ──────────────────────────

async function handleSwarmInitAll(projects: Array<{ id: string; name: string; description?: string }>, authToken?: string) {
  console.log(`[Swarm] Launching swarms for ${projects.length} projects`);
  wsSend(JSON.stringify({ type: 'swarm.init.all.output', data: `Launching swarms for ${projects.length} projects...` }));

  for (const project of projects) {
    const topology = 'star';
    const maxAgents = 4;
    const sessionId = await createSwarmSession(topology, maxAgents, authToken);

    wsSend(JSON.stringify({ type: 'swarm.init.all.output', data: `→ ${project.name}: initializing swarm...` }));

    try {
      const taskDesc = project.description || project.name;
      const proc = Bun.spawn([
        RUFLO_BIN, 'swarm', 'init',
        '--topology', topology,
        '--max-agents', String(maxAgents),
        '--v3-mode',
        '--task', `Work on project: ${taskDesc}`,
      ], {
        stdout: 'pipe',
        stderr: 'pipe',
        env: { ...cleanEnv, CLAUDE_FLOW_MODE: 'v3', CLAUDE_FLOW_HOOKS_ENABLED: 'true' },
        cwd: PROJECT_ROOT,
      });

      const stdout = await new Response(proc.stdout).text();
      const stderr = await new Response(proc.stderr).text();
      const exitCode = await proc.exited;

      if (exitCode !== 0) {
        const errMsg = stderr.trim() || stdout.trim() || `Exit code ${exitCode}`;
        wsSend(JSON.stringify({ type: 'swarm.init.all.output', data: `✗ ${project.name}: ${errMsg.slice(0, 150)}` }));
      } else {
        wsSend(JSON.stringify({ type: 'swarm.init.all.output', data: `✓ ${project.name}: swarm launched (session ${sessionId.slice(0, 12)}...)` }));
      }
    } catch (err) {
      wsSend(JSON.stringify({ type: 'swarm.init.all.output', data: `✗ ${project.name}: ${err}` }));
    }
  }

  wsSend(JSON.stringify({ type: 'swarm.init.all.done' }));
  console.log('[Swarm] All project swarms launched');
}

// ─── Handle Deploy ───────────────────────────────────────────────────

const PROJECT_ROOT = `${process.env.HOME}/Desktop/projects/jarvis-control-center`;

async function handleDeploy() {
  console.log('[bridge] Starting deploy...');
  const steps = [
    { label: 'DB migration', cmd: ['npm', 'run', 'db:migrate:remote'], cwd: `${PROJECT_ROOT}/worker` },
    { label: 'Worker deploy', cmd: ['npm', 'run', 'deploy'], cwd: `${PROJECT_ROOT}/worker` },
    { label: 'Frontend build', cmd: ['npm', 'run', 'build'], cwd: `${PROJECT_ROOT}/frontend` },
    { label: 'Frontend deploy', cmd: ['npx', 'wrangler', 'pages', 'deploy', 'dist', '--project-name', 'jarvis-control-center'], cwd: `${PROJECT_ROOT}/frontend` },
  ];

  for (const step of steps) {
    wsSend(JSON.stringify({ type: 'deploy.output', data: `→ ${step.label}...` }));
    try {
      const proc = Bun.spawn(step.cmd, {
        stdout: 'pipe',
        stderr: 'pipe',
        cwd: step.cwd,
        env: cleanEnv,
      });
      const stdout = await new Response(proc.stdout).text();
      const stderr = await new Response(proc.stderr).text();
      const exitCode = await proc.exited;

      if (exitCode !== 0) {
        const errMsg = stderr.trim() || stdout.trim() || `Exit code ${exitCode}`;
        wsSend(JSON.stringify({ type: 'deploy.output', data: `✗ ${step.label} failed: ${errMsg.slice(0, 200)}` }));
        wsSend(JSON.stringify({ type: 'deploy.done', success: false, error: `${step.label} failed` }));
        return;
      }
      wsSend(JSON.stringify({ type: 'deploy.output', data: `✓ ${step.label} complete` }));
    } catch (err) {
      wsSend(JSON.stringify({ type: 'deploy.output', data: `✗ ${step.label} error: ${err}` }));
      wsSend(JSON.stringify({ type: 'deploy.done', success: false, error: String(err) }));
      return;
    }
  }

  wsSend(JSON.stringify({ type: 'deploy.output', data: '✓ All deployed successfully!' }));

  // Log deploy activity
  const deployToken = process.env.JARVIS_AUTH_TOKEN || await getAutoLoginToken();
  logActivity({
    activity_type: 'system',
    title: 'Deploy triggered',
    severity: 'success',
    description: 'Full deploy completed: DB migration, worker, frontend build & deploy',
    actor_type: 'system',
    actor_name: 'Bridge',
  }, deployToken || undefined);

  // Auto-spawn RuFlow swarm to build the latest research item
  wsSend(JSON.stringify({ type: 'deploy.output', data: '→ Fetching latest research session...' }));
  try {
    const headers: Record<string, string> = {};
    const token = process.env.JARVIS_AUTH_TOKEN || await getAutoLoginToken();
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const res = await fetch(`${WORKER_API_BASE}/research?limit=1&status=new`, { headers });
    if (res.ok) {
      const data = await res.json() as { sessions?: Array<{ id: string; title: string; content?: string; summary?: string }> };
      const latest = data.sessions?.[0];
      if (latest) {
        wsSend(JSON.stringify({ type: 'deploy.output', data: `→ Found: "${latest.title}" — spawning RuFlow swarm...` }));

        // Initialize the swarm
        const topology = 'star';
        const maxAgents = 5;
        const sessionId = await createSwarmSession(topology, maxAgents, token);
        activeSwarmSessionId = sessionId;

        const taskDescription = latest.summary || latest.content?.slice(0, 500) || latest.title;
        const proc = Bun.spawn([
          RUFLO_BIN, 'swarm', 'init',
          '--topology', topology,
          '--max-agents', String(maxAgents),
          '--v3-mode',
          '--task', `Research and build: ${taskDescription}`,
        ], {
          stdout: 'pipe',
          stderr: 'pipe',
          env: cleanEnv,
          cwd: PROJECT_ROOT,
        });

        const reader = proc.stdout.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() || '';
            for (const line of lines) {
              if (line.trim()) {
                wsSend(JSON.stringify({ type: 'deploy.output', data: `  ${line}` }));
              }
            }
          }
        } catch {}
        if (buffer.trim()) {
          wsSend(JSON.stringify({ type: 'deploy.output', data: `  ${buffer}` }));
        }

        wsSend(JSON.stringify({ type: 'deploy.output', data: `✓ RuFlow swarm spawned for "${latest.title}"` }));
      } else {
        wsSend(JSON.stringify({ type: 'deploy.output', data: '— No new research sessions found, skipping swarm' }));
      }
    } else {
      wsSend(JSON.stringify({ type: 'deploy.output', data: '— Could not fetch research sessions, skipping swarm' }));
    }
  } catch (err) {
    wsSend(JSON.stringify({ type: 'deploy.output', data: `— Swarm auto-start failed: ${err}` }));
  }

  wsSend(JSON.stringify({ type: 'deploy.done', success: true }));
  console.log('[bridge] Deploy complete');
}

/** Get a fresh token using the passphrase from env */
async function getAutoLoginToken(): Promise<string | null> {
  if (!process.env.JARVIS_PASSPHRASE) return null;
  try {
    const res = await fetch(`${WORKER_API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passphrase: process.env.JARVIS_PASSPHRASE }),
    });
    if (res.ok) {
      const data = await res.json() as { token: string };
      return data.token;
    }
  } catch {}
  return null;
}

// ─── Handle Chat Message ─────────────────────────────────────────────

async function handleChatMessage(msg: IncomingMessage) {
  const { conversationId, message, authToken, systemPrompt, teamsEnabled, agentId } = msg;

  // Don't allow concurrent messages to same conversation
  if (activeProcs.has(conversationId)) {
    wsSend(JSON.stringify({ type: 'error', message: 'A message is already being processed for this conversation' }));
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

  // Retrieve relevant Obsidian memories for this message
  let obsidianMemoryBlock = '';
  try {
    const relevantMemories = getRelevantMemories(message, 5);
    if (relevantMemories) {
      obsidianMemoryBlock = `\n\n<obsidian_memory>\n${relevantMemories}\n</obsidian_memory>`;
      console.log(`[Memory] Injected Obsidian memory context for ${conversationId}`);
    }
  } catch (err) {
    console.error(`[Memory] Failed to retrieve memories for ${conversationId}:`, err);
  }

  // Build claude args
  const args = [CLAUDE_BIN, '-p', message, '--output-format', 'stream-json', '--verbose'];

  // Add system prompt if available for this conversation (with memories + vault knowledge + extraction instruction)
  const baseSystemPrompt = systemPromptMap.get(conversationId) || '';
  const vaultContext = obsidianSync?.getCachedKnowledge() || '';
  const enhancedSystemPrompt = baseSystemPrompt + memoriesBlock + obsidianMemoryBlock + vaultContext + MEMORY_EXTRACTION_INSTRUCTION;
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

  // Enable RuFlo flow-mode hooks when ruflo is enabled
  if (msg.rufloEnabled) {
    procEnv.CLAUDE_FLOW_MODE = 'v3';
    procEnv.CLAUDE_FLOW_HOOKS_ENABLED = 'true';
  }

  // Send initial heartbeat and start periodic heartbeats for agent tracking
  if (agentId) {
    await sendAgentHeartbeat(agentId, { status: 'working', current_task: message.slice(0, 200) }, authToken);
    startAgentHeartbeat(agentId, authToken);
    logActivity({
      activity_type: 'agent',
      title: 'Agent spawned',
      severity: 'info',
      description: `Agent ${agentId} started working: ${message.slice(0, 100)}`,
      actor_type: 'system',
      actor_name: 'Bridge',
      agent_id: agentId,
      metadata: { conversation_id: conversationId },
    }, authToken);
    console.log(`[AgentStatus] Agent ${agentId} marked as working for conversation ${conversationId}`);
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
  let usageData: { input_tokens: number; output_tokens: number; cache_read_tokens?: number; cache_creation_tokens?: number } | null = null;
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
          wsSend(JSON.stringify({ type: 'content_delta', text: data.delta.text }));
        }

        // assistant message — may contain text blocks
        if (data.type === 'assistant' && data.message?.content) {
          for (const block of data.message.content) {
            if (block.type === 'text' && block.text) {
              fullText += block.text;
              wsSend(JSON.stringify({ type: 'content_delta', text: block.text }));
            }
          }
        }

        // result — response complete
        if (data.type === 'result') {
          // Capture session ID from result too
          if (data.session_id) {
            sessionMap.set(conversationId, data.session_id);
          }

          // Capture token usage from result event
          if (data.usage) {
            usageData = {
              input_tokens: data.usage.input_tokens || 0,
              output_tokens: data.usage.output_tokens || 0,
              cache_read_tokens: data.usage.cache_read_tokens || 0,
              cache_creation_tokens: data.usage.cache_creation_tokens || 0,
            };
          }

          // Extract text from result if we didn't get content_block_deltas
          if (data.result && typeof data.result === 'string' && !fullText) {
            fullText = data.result;
            wsSend(JSON.stringify({ type: 'content_delta', text: data.result }));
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
      if (data.type === 'result') {
        if (data.session_id) {
          sessionMap.set(conversationId, data.session_id);
        }
        if (data.usage && !usageData) {
          usageData = {
            input_tokens: data.usage.input_tokens || 0,
            output_tokens: data.usage.output_tokens || 0,
            cache_read_tokens: data.usage.cache_read_tokens || 0,
            cache_creation_tokens: data.usage.cache_creation_tokens || 0,
          };
        }
        if (data.result && typeof data.result === 'string' && !fullText) {
          fullText = data.result;
          wsSend(JSON.stringify({ type: 'content_delta', text: data.result }));
        }
      }
    } catch {}
  }

  // Extract memory tags before signalling completion
  if (fullText) {
    const rawFullText = fullText; // preserve original for Obsidian extraction
    const { cleanText, memories: extracted } = extractMemoryTags(fullText);
    if (extracted.length > 0) {
      console.log(`[Memory] Extracted ${extracted.length} memories from response`);
      // Send content_replace so frontend shows clean text (without memory tags)
      fullText = cleanText;
      wsSend(JSON.stringify({ type: 'content_replace', text: cleanText }));
      // Notify frontend about saved memories
      for (const mem of extracted) {
        wsSend(JSON.stringify({ type: 'memory_saved', key: mem.key }));
      }
      // Save to Worker API (agent memories) if agentId is present
      if (agentId) {
        for (const mem of extracted) {
          saveAgentMemory(agentId, mem.key, mem.content, authToken);
        }
      }
      // Save to Obsidian Vault Knowledge/ files
      try {
        extractAndSaveMemories(rawFullText);
        console.log(`[Memory] Saved ${extracted.length} memories to Obsidian vault`);
      } catch (err) {
        console.error('[Memory] Failed to save memories to Obsidian vault:', err);
      }
      // Log memory save activity
      logActivity({
        activity_type: 'agent',
        title: 'Memory saved',
        severity: 'info',
        description: `Saved ${extracted.length} memory entries: ${extracted.map(m => m.key).join(', ')}`,
        actor_type: agentId ? 'agent' : 'system',
        actor_name: agentId || 'Bridge',
        agent_id: agentId,
        metadata: { memory_keys: extracted.map(m => m.key), conversation_id: conversationId },
      }, authToken);
    }
  }

  // POST token usage to worker API
  if (usageData) {
    try {
      const usageHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) usageHeaders['Authorization'] = `Bearer ${authToken}`;
      await fetch(`${WORKER_API_BASE}/usage`, {
        method: 'POST',
        headers: usageHeaders,
        body: JSON.stringify({
          agent_id: agentId || 'default',
          conversation_id: conversationId,
          input_tokens: usageData.input_tokens,
          output_tokens: usageData.output_tokens,
          cache_read_tokens: usageData.cache_read_tokens || 0,
          cache_creation_tokens: usageData.cache_creation_tokens || 0,
        }),
      });
      console.log(`[bridge] Posted usage for ${conversationId}: ${usageData.input_tokens}in/${usageData.output_tokens}out`);
    } catch (err) {
      console.error(`[bridge] Failed to post usage for ${conversationId}:`, err);
    }
  }

  // Signal completion
  wsSend(JSON.stringify({ type: 'message_stop', conversationId }));

  // Persist assistant response (clean text, without memory tags)
  if (fullText) {
    persistMessage(conversationId, 'assistant', fullText, authToken);

    // Save exchange to Obsidian Vault Conversations/
    try {
      saveExchange(conversationId, message, fullText);
      console.log(`[Memory] Saved conversation exchange to Obsidian vault for ${conversationId}`);
    } catch (err) {
      console.error(`[Memory] Failed to save exchange to Obsidian vault:`, err);
    }

    // Send memory context to frontend for "JARVIS remembers..." display
    try {
      const memoryContext = getRelevantMemories(message, 3);
      if (memoryContext) {
        wsSend(JSON.stringify({ type: 'memory_context', context: memoryContext }));
      }
    } catch {}
  }

  // Read stderr for debugging and error detection
  let stderrText = '';
  try {
    stderrText = await new Response(proc.stderr).text();
    if (stderrText.trim()) {
      console.log(`[bridge] claude stderr for ${conversationId}:`, stderrText.slice(0, 200));
    }
  } catch {}

  // Stop periodic heartbeat and update agent final status
  if (agentId) {
    stopAgentHeartbeat(agentId);

    // Determine if the process errored
    const exitCode = await proc.exited;
    if (exitCode !== 0 || (!fullText && stderrText.trim())) {
      // Process errored — update agent status to "error"
      const errorMsg = stderrText.trim().slice(0, 200) || `Claude process exited with code ${exitCode}`;
      await updateAgentStatus(agentId, 'error', { current_task: errorMsg }, authToken);
      logActivity({
        activity_type: 'agent',
        title: 'Agent error',
        severity: 'error',
        description: `Agent ${agentId} encountered an error: ${errorMsg.slice(0, 150)}`,
        actor_type: 'agent',
        actor_name: agentId,
        agent_id: agentId,
        metadata: { conversation_id: conversationId, exit_code: exitCode },
      }, authToken);
      console.log(`[AgentStatus] Agent ${agentId} marked as error: ${errorMsg.slice(0, 80)}`);
    } else {
      // Process completed successfully — update agent status to "complete"
      await updateAgentStatus(agentId, 'complete', {}, authToken);
      await sendAgentHeartbeat(agentId, { status: 'complete' }, authToken);
      logActivity({
        activity_type: 'agent',
        title: 'Agent completed',
        severity: 'success',
        description: `Agent ${agentId} completed task successfully (${fullText.length} chars output)`,
        actor_type: 'agent',
        actor_name: agentId,
        agent_id: agentId,
        metadata: { conversation_id: conversationId, output_length: fullText.length },
      }, authToken);
      console.log(`[AgentStatus] Agent ${agentId} marked as complete`);
    }
  }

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
      activeWs = ws;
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

      if (msg.type === 'swarm.status') {
        try {
          await handleSwarmStatus(msg.authToken);
        } catch (err) {
          wsSend(JSON.stringify({ type: 'error', message: String(err) }));
        }
      } else if (msg.type === 'swarm.init') {
        try {
          const topology = msg.topology || 'hierarchical-mesh';
          const maxAgents = msg.maxAgents || 8;
          const task = (msg as any).task || undefined;
          await handleSwarmInit(topology, maxAgents, task, msg.authToken);
        } catch (err) {
          wsSend(JSON.stringify({ type: 'error', message: String(err) }));
        }
      } else if (msg.type === 'swarm.stop') {
        try {
          await handleSwarmStop(msg.authToken);
        } catch (err) {
          wsSend(JSON.stringify({ type: 'error', message: String(err) }));
        }
      } else if (msg.type === 'swarm.init.all') {
        try {
          const projects = (msg as any).projects || [];
          await handleSwarmInitAll(projects, msg.authToken);
        } catch (err) {
          wsSend(JSON.stringify({ type: 'error', message: String(err) }));
        }
      } else if (msg.type === 'deploy') {
        try {
          await handleDeploy();
        } catch (err) {
          wsSend(JSON.stringify({ type: 'deploy.done', success: false, error: String(err) }));
        }
      } else if (msg.type === 'chat.send' || msg.type === 'chat.resume') {
        if (!msg.conversationId || !msg.message) {
          wsSend(JSON.stringify({ type: 'error', message: 'Missing conversationId or message' }));
          return;
        }
        try {
          await handleChatMessage(msg);
        } catch (err) {
          console.error(`[bridge] Error:`, err);
          wsSend(JSON.stringify({ type: 'error', message: String(err) }));
        }
      } else {
        wsSend(JSON.stringify({ type: 'error', message: `Unknown type: ${(msg as any).type}` }));
      }
    },
    close(ws) {
      console.log('[bridge] Client disconnected');
      if (activeWs === ws) activeWs = null;
    },
  },
});

// ─── Obsidian Sync ──────────────────────────────────────────────────

let obsidianSync: ObsidianSync | null = null;

async function initObsidianSync() {
  // Try existing token first, then auto-login with passphrase
  let token = process.env.JARVIS_AUTH_TOKEN;

  if (!token && process.env.JARVIS_PASSPHRASE) {
    try {
      const res = await fetch(`${WORKER_API_BASE}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passphrase: process.env.JARVIS_PASSPHRASE }),
      });
      if (res.ok) {
        const data = await res.json() as { token: string };
        token = data.token;
        console.log('[bridge] Auto-logged in for Obsidian sync');
      } else {
        console.error('[bridge] Auto-login failed:', res.status);
      }
    } catch (err) {
      console.error('[bridge] Auto-login error:', err);
    }
  }

  if (token) {
    obsidianSync = new ObsidianSync(token, process.env.JARVIS_PASSPHRASE || null);
    try {
      obsidianSync.start();
      console.log('[bridge] Obsidian sync started');
    } catch (err) {
      console.error('[bridge] Obsidian sync failed to start:', err);
    }
  } else {
    console.log('[bridge] Obsidian sync disabled — set JARVIS_PASSPHRASE or JARVIS_AUTH_TOKEN');
  }
}

initObsidianSync();

// ─── Memory System ──────────────────────────────────────────────────

console.log('[Memory] ConversationMemory and MemoryRetrieval modules initialized');
console.log('[Memory] Conversation exchanges will be saved to Obsidian Vault');
console.log('[Memory] Relevant memories will be injected into prompts via <obsidian_memory> blocks');

// Cleanup
function shutdown() {
  console.log('\n[bridge] Shutting down...');
  obsidianSync?.stop();

  // Stop all agent heartbeat intervals
  for (const agentId of heartbeatIntervals.keys()) {
    stopAgentHeartbeat(agentId);
  }
  console.log(`[AgentStatus] All heartbeat intervals cleared`);

  // Stop RuFlow polling
  stopRufloStatusPolling();

  for (const [id, proc] of activeProcs) {
    try { proc.kill(); } catch {}
    activeProcs.delete(id);
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
