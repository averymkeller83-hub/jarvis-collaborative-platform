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
import { getJarvisSystemPrompt } from './jarvis-identity';
import type { JarvisPromptContext } from './jarvis-identity';
import {
  executeAction,
  getPendingConfirmations,
  approveConfirmation,
  denyConfirmation,
  isDangerousCommand,
  type AutomationFunctionName,
  type AutomationResult,
  type PendingConfirmation,
} from './desktop-automation';
import {
  parseToolCalls,
  detectIntent,
  executeActions,
  formatResults,
  getAutomationSystemPrompt,
  type ActionExecutionResult,
} from './automation-parser';
import {
  getMaestroSessions,
  getMaestroSettings,
  getMaestroSessionHistory,
  getMaestroStats,
  discoverMaestroWebServer,
  proxyToMaestro,
} from './maestro-connector';
import { existsSync, appendFileSync, mkdirSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { bus } from './event-bus';
import { loopGuard } from './loop-guard';
import { TraceCollector } from './trace-collector';
import { OpenClawGateway } from './openclaw-gateway';

const PORT = 18790;
const CLAUDE_BIN = process.env.CLAUDE_BIN || `${process.env.HOME}/.local/bin/claude`;

// Worker API for persisting messages
const WORKER_API_BASE = 'https://avery-keller.net/api';

// Clean env for subprocess — remove nesting guards
const cleanEnv = { ...process.env };
delete cleanEnv.CLAUDECODE;
delete cleanEnv.CLAUDE_CODE_ENTRYPOINT;

// ─── OpenJarvis-inspired components ──────────────────────────────────

/** TraceCollector — subscribes to EventBus, records every interaction step */
const traceCollector = new TraceCollector({ workerApiBase: WORKER_API_BASE });

/** Wire EventBus → WebSocket: broadcast select events to the frontend */
bus.on('guard.warning', (e) => {
  wsSend(JSON.stringify({ type: 'guard_warning', ...e }));
});
bus.on('guard.blocked', (e) => {
  wsSend(JSON.stringify({ type: 'guard_blocked', ...e }));
});
bus.on('guard.budget.exceeded', (e) => {
  wsSend(JSON.stringify({ type: 'guard_budget_exceeded', ...e }));
});
bus.on('trace.complete', (e) => {
  wsSend(JSON.stringify({ type: 'trace_complete', ...e }));
});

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
  type: 'chat.send' | 'chat.resume' | 'swarm.status' | 'swarm.init' | 'swarm.init.all' | 'swarm.stop' | 'deploy' | 'research.deploy' | 'team.command' | 'desktop_action' | 'confirmation_response';
  conversationId: string;
  message: string;
  authToken?: string;
  systemPrompt?: string;
  /** Communication channel — determines JARVIS persona adjustments */
  channel?: 'voice' | 'chat' | 'telegram';
  teamsEnabled?: boolean;
  agentId?: string;
  rufloEnabled?: boolean;
  topology?: string;
  maxAgents?: number;
  researchId?: string;
  researchContent?: string;
  researchTitle?: string;
  projectId?: string;
  command?: string;
  agentIds?: string[];
  /** Desktop automation fields */
  action?: string;
  params?: Record<string, unknown>;
  /** Confirmation response fields */
  confirmationId?: string;
  approved?: boolean;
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

// ─── Handle Research Deploy (Research → Project → Agent Team) ────────

interface TeamRole {
  name: string;
  system_prompt: string;
  initial_task: string;
}

async function handleResearchDeploy(
  researchId?: string,
  researchContent?: string,
  researchTitle?: string,
  authToken?: string,
) {
  console.log(`[ResearchDeploy] Starting deploy for research=${researchId || 'inline'}`);
  const token = authToken || process.env.JARVIS_AUTH_TOKEN || await getAutoLoginToken();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  // ── Step 1: Fetch research session ──
  wsSend(JSON.stringify({ type: 'deploy_started', step: 1, message: 'Fetching research session...' }));

  let title = researchTitle || 'Untitled Project';
  let content = researchContent || '';
  let summary = '';
  const fetchedResearchId = researchId;

  if (researchId) {
    try {
      const res = await fetch(`${WORKER_API_BASE}/research/${researchId}`, { headers });
      if (!res.ok) {
        wsSend(JSON.stringify({ type: 'deploy_error', step: 1, message: `Failed to fetch research: ${res.status}` }));
        return;
      }
      const data = await res.json() as { title?: string; content?: string; summary?: string };
      title = data.title || title;
      content = data.content || content;
      summary = data.summary || '';
    } catch (err) {
      wsSend(JSON.stringify({ type: 'deploy_error', step: 1, message: `Error fetching research: ${err}` }));
      return;
    }
  }

  if (!content && !summary) {
    wsSend(JSON.stringify({ type: 'deploy_error', step: 1, message: 'No research content to deploy' }));
    return;
  }

  await logActivity({
    activity_type: 'deploy',
    title: `Deploy started: ${title}`,
    severity: 'info',
    description: `Research deploy initiated for "${title}"`,
    actor_type: 'system',
    actor_name: 'Bridge',
    metadata: { research_id: fetchedResearchId },
  }, token || undefined);

  wsSend(JSON.stringify({ type: 'deploy_started', step: 1, message: `Research fetched: "${title}"`, done: true }));

  // ── Step 2: Create project ──
  wsSend(JSON.stringify({ type: 'deploy_started', step: 2, message: 'Creating project...' }));

  let projectId: string;
  try {
    const res = await fetch(`${WORKER_API_BASE}/projects`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: title,
        path: `~/projects/${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}`,
        description: summary || content.slice(0, 500),
        teams_enabled: 1,
      }),
    });
    if (!res.ok) {
      const errText = await res.text();
      wsSend(JSON.stringify({ type: 'deploy_error', step: 2, message: `Failed to create project: ${errText}` }));
      return;
    }
    const project = await res.json() as { id: string };
    projectId = project.id;
  } catch (err) {
    wsSend(JSON.stringify({ type: 'deploy_error', step: 2, message: `Error creating project: ${err}` }));
    return;
  }

  await logActivity({
    activity_type: 'deploy',
    title: `Project created: ${title}`,
    severity: 'info',
    description: `Project ${projectId} created from research`,
    actor_type: 'system',
    actor_name: 'Bridge',
    project_id: projectId,
    metadata: { research_id: fetchedResearchId },
  }, token || undefined);

  wsSend(JSON.stringify({ type: 'deploy_team_planned', step: 2, message: `Project created: ${projectId}`, done: true, projectId }));

  // ── Step 3: Generate team plan via Claude CLI ──
  wsSend(JSON.stringify({ type: 'deploy_team_planned', step: 3, message: 'Planning agent team...' }));

  let teamRoles: TeamRole[] = [];
  const researchSnippet = content.slice(0, 4000) || summary;
  const teamPrompt = `Based on this research, define 3-5 agent roles needed to build this project. For each role, provide: name, system_prompt, and initial_task. Respond ONLY with valid JSON — no markdown, no explanation.

Research title: ${title}
Research content:
${researchSnippet}

Respond as a JSON array:
[{"name": "...", "system_prompt": "...", "initial_task": "..."}]`;

  try {
    const proc = Bun.spawn([CLAUDE_BIN, '-p', teamPrompt, '--output-format', 'text'], {
      stdout: 'pipe',
      stderr: 'pipe',
      env: cleanEnv,
    });
    const stdout = await new Response(proc.stdout).text();
    await new Response(proc.stderr).text();
    const exitCode = await proc.exited;

    if (exitCode !== 0) {
      console.error('[ResearchDeploy] Claude CLI failed, using fallback team plan');
    }

    // Try to parse JSON from output — handle possible markdown wrapping
    const jsonMatch = stdout.match(/\[[\s\S]*\]/);
    if (jsonMatch) {
      teamRoles = JSON.parse(jsonMatch[0]) as TeamRole[];
    }
  } catch (err) {
    console.error('[ResearchDeploy] Claude CLI error, using fallback:', err);
  }

  // Fallback: if Claude didn't produce valid roles, use defaults
  if (!teamRoles.length) {
    teamRoles = [
      { name: 'Architect', system_prompt: `You are the project architect for "${title}". Design the system architecture and make key technical decisions.`, initial_task: `Review the research and design the system architecture for: ${title}` },
      { name: 'Lead Developer', system_prompt: `You are the lead developer for "${title}". Implement the core functionality.`, initial_task: `Start implementing the core features based on the architecture plan for: ${title}` },
      { name: 'Tester', system_prompt: `You are the QA engineer for "${title}". Write and run tests to ensure quality.`, initial_task: `Plan the testing strategy and write initial test cases for: ${title}` },
    ];
  }

  await logActivity({
    activity_type: 'deploy',
    title: `Team planned: ${teamRoles.length} roles`,
    severity: 'info',
    description: `Roles: ${teamRoles.map(r => r.name).join(', ')}`,
    actor_type: 'system',
    actor_name: 'Bridge',
    project_id: projectId,
    metadata: { roles: teamRoles.map(r => r.name), research_id: fetchedResearchId },
  }, token || undefined);

  wsSend(JSON.stringify({
    type: 'deploy_team_planned',
    step: 3,
    message: `Team planned: ${teamRoles.map(r => r.name).join(', ')}`,
    done: true,
    roles: teamRoles.map(r => r.name),
  }));

  // ── Step 4: Spawn agents ──
  wsSend(JSON.stringify({ type: 'deploy_agents_spawned', step: 4, message: 'Spawning agents...' }));

  const spawnedAgentIds: string[] = [];
  for (const role of teamRoles) {
    try {
      const res = await fetch(`${WORKER_API_BASE}/agents`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          project_id: projectId,
          name: role.name,
          task: role.initial_task,
          system_prompt: role.system_prompt,
          skills: ['deploy-team', role.name.toLowerCase().replace(/\s+/g, '-')],
        }),
      });
      if (res.ok) {
        const agent = await res.json() as { id: string };
        spawnedAgentIds.push(agent.id);
        wsSend(JSON.stringify({ type: 'deploy_agents_spawned', step: 4, message: `Spawned: ${role.name} (${agent.id})` }));
      } else {
        console.error(`[ResearchDeploy] Failed to spawn agent ${role.name}: ${res.status}`);
      }
    } catch (err) {
      console.error(`[ResearchDeploy] Error spawning agent ${role.name}:`, err);
    }
  }

  await logActivity({
    activity_type: 'deploy',
    title: `Agents spawned: ${spawnedAgentIds.length}/${teamRoles.length}`,
    severity: spawnedAgentIds.length === teamRoles.length ? 'success' : 'warning',
    description: `Spawned ${spawnedAgentIds.length} of ${teamRoles.length} agents for project ${projectId}`,
    actor_type: 'system',
    actor_name: 'Bridge',
    project_id: projectId,
    metadata: { agent_ids: spawnedAgentIds, research_id: fetchedResearchId },
  }, token || undefined);

  wsSend(JSON.stringify({
    type: 'deploy_agents_spawned',
    step: 4,
    message: `${spawnedAgentIds.length} agents spawned`,
    done: true,
    agentIds: spawnedAgentIds,
  }));

  // ── Step 5: Initialize RuFlow swarm (or fallback) ──
  wsSend(JSON.stringify({ type: 'deploy_swarm_started', step: 5, message: 'Initializing swarm...' }));

  let swarmSessionId: string | null = null;
  const topology = 'star';
  const maxAgents = teamRoles.length;

  try {
    swarmSessionId = await createSwarmSession(topology, maxAgents, token || undefined);
    const taskDescription = `Deploy project: ${title}\n\nResearch summary: ${summary || content.slice(0, 500)}`;

    const proc = Bun.spawn([
      RUFLO_BIN, 'swarm', 'init',
      '--topology', topology,
      '--max-agents', String(maxAgents),
      '--v3-mode',
      '--task', taskDescription,
    ], {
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
            wsSend(JSON.stringify({ type: 'deploy_swarm_started', step: 5, message: line, stream: true }));
          }
        }
      }
    } catch {}
    if (buffer.trim()) {
      wsSend(JSON.stringify({ type: 'deploy_swarm_started', step: 5, message: buffer, stream: true }));
    }

    const exitCode = await proc.exited;
    if (exitCode !== 0) {
      console.warn(`[ResearchDeploy] RuFlow swarm exited with code ${exitCode}, continuing with direct agents`);
    }
  } catch (err) {
    console.warn('[ResearchDeploy] RuFlow swarm init failed, continuing with direct agents:', err);
  }

  await logActivity({
    activity_type: 'deploy',
    title: 'Swarm initialized',
    severity: 'info',
    description: `Swarm session ${swarmSessionId || 'fallback'} for project ${projectId}`,
    actor_type: 'system',
    actor_name: 'Bridge',
    project_id: projectId,
    metadata: { swarm_session_id: swarmSessionId, research_id: fetchedResearchId },
  }, token || undefined);

  wsSend(JSON.stringify({ type: 'deploy_swarm_started', step: 5, message: 'Swarm initialized', done: true, swarmSessionId }));

  // ── Step 6: Update statuses ──
  try {
    // Update project status to "active"
    await fetch(`${WORKER_API_BASE}/projects/${projectId}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ status: 'active' }),
    });

    // Update research session to "deployed" with project reference
    if (fetchedResearchId) {
      await fetch(`${WORKER_API_BASE}/research/${fetchedResearchId}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ status: 'deployed', deployed_project_id: projectId }),
      });
    }
  } catch (err) {
    console.error('[ResearchDeploy] Failed to update statuses:', err);
  }

  // ── Step 7: Final activity log ──
  await logActivity({
    activity_type: 'deploy',
    title: `Deploy complete: ${title}`,
    severity: 'success',
    description: `Project ${projectId} deployed with ${spawnedAgentIds.length} agents from research ${fetchedResearchId || 'inline'}`,
    actor_type: 'system',
    actor_name: 'Bridge',
    project_id: projectId,
    metadata: {
      research_id: fetchedResearchId,
      agent_ids: spawnedAgentIds,
      swarm_session_id: swarmSessionId,
      agent_count: spawnedAgentIds.length,
    },
  }, token || undefined);

  wsSend(JSON.stringify({
    type: 'deploy_complete',
    step: 6,
    message: 'Deploy complete!',
    done: true,
    projectId,
    agentIds: spawnedAgentIds,
    swarmSessionId,
    researchId: fetchedResearchId,
  }));

  console.log(`[ResearchDeploy] Complete — project=${projectId}, agents=${spawnedAgentIds.length}`);
}

// ─── Handle Deploy (Infrastructure) ─────────────────────────────────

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

// ─── JARVIS Channel Context Helpers ──────────────────────────────────

/** Summarize active agent statuses for voice channel context */
function getActiveAgentSummary(): string | undefined {
  if (activeProcs.size === 0) return undefined;
  const entries = Array.from(activeProcs.keys()).map((id) => `- Agent ${id}: active`);
  return entries.join('\n');
}

/** Summarize current project context for chat channel */
function getProjectContextSummary(): string | undefined {
  const sessions = Array.from(sessionMap.entries());
  if (sessions.length === 0) return undefined;
  const entries = sessions.map(([convId, sessionId]) => `- Conversation ${convId} (session: ${sessionId})`);
  return `Active sessions:\n${entries.join('\n')}`;
}

/** Summarize recent activity for Telegram channel */
function getRecentActivitySummary(): string | undefined {
  const sessions = Array.from(sessionMap.entries());
  const agents = Array.from(activeProcs.keys());
  const parts: string[] = [];
  if (sessions.length > 0) {
    parts.push(`${sessions.length} active conversation(s)`);
  }
  if (agents.length > 0) {
    parts.push(`${agents.length} running agent process(es)`);
  }
  return parts.length > 0 ? `Recent activity: ${parts.join(', ')}` : undefined;
}

// ─── Handle Chat Message ─────────────────────────────────────────────

async function handleChatMessage(msg: IncomingMessage) {
  const { conversationId, message, authToken, systemPrompt, channel, teamsEnabled, agentId } = msg;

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

  // ── EventBus: signal message received (starts trace) ──
  bus.emit('chat.message.received', { conversationId, message, agentId, authToken });

  // ── LoopGuard: record new turn ──
  const turnCheck = loopGuard.recordTurn(conversationId);
  if (!turnCheck.allowed) {
    wsSend(JSON.stringify({ type: 'error', message: `LoopGuard: ${turnCheck.reason}` }));
    bus.emit('agent.error', { conversationId, agentId, error: turnCheck.reason, authToken });
    loopGuard.cleanup(conversationId);
    return;
  }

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
      obsidianMemoryBlock = relevantMemories;
      console.log(`[Memory] Injected Obsidian memory context for ${conversationId}`);
      bus.emit('memory.context.injected', { conversationId, source: 'obsidian', count: relevantMemories.split('\n').length });
    }
  } catch (err) {
    console.error(`[Memory] Failed to retrieve memories for ${conversationId}:`, err);
  }

  // Build JARVIS identity prompt with channel-specific context
  const resolvedChannel = channel || 'chat';
  const combinedMemories = [obsidianMemoryBlock, memoriesBlock].filter(Boolean).join('\n') || undefined;
  const jarvisContext: JarvisPromptContext = {
    channel: resolvedChannel,
    memories: combinedMemories,
  };

  // Inject channel-appropriate context
  if (resolvedChannel === 'voice') {
    jarvisContext.agents = getActiveAgentSummary();
  } else if (resolvedChannel === 'chat') {
    jarvisContext.projects = getProjectContextSummary();
  } else if (resolvedChannel === 'telegram') {
    jarvisContext.projects = getRecentActivitySummary();
  }

  const jarvisBasePrompt = getJarvisSystemPrompt(jarvisContext);

  // Layer on any client-provided system prompt override (for custom agents) and vault knowledge
  const clientOverride = systemPromptMap.get(conversationId) || '';
  const vaultContext = obsidianSync?.getCachedKnowledge() || '';
  const automationPrompt = getAutomationSystemPrompt();
  const enhancedSystemPrompt = jarvisBasePrompt
    + `\n\n${automationPrompt}`
    + (clientOverride ? `\n\n## Additional Instructions\n${clientOverride}` : '')
    + vaultContext
    + MEMORY_EXTRACTION_INSTRUCTION;

  // Build claude args
  const args = [CLAUDE_BIN, '-p', message, '--output-format', 'stream-json', '--verbose'];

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

  // ── EventBus: agent turn start ──
  bus.emit('agent.turn.start', { conversationId, agentId });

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

  // ── EventBus: agent turn end + LoopGuard token check ──
  if (usageData) {
    bus.emit('agent.turn.end', {
      conversationId,
      agentId,
      input_tokens: usageData.input_tokens,
      output_tokens: usageData.output_tokens,
      cache_read_tokens: usageData.cache_read_tokens,
    });
    const tokenCheck = loopGuard.recordTokens(
      conversationId,
      usageData.input_tokens + usageData.output_tokens,
    );
    if (!tokenCheck.allowed) {
      console.warn(`[LoopGuard] Token budget exceeded for ${conversationId}: ${tokenCheck.reason}`);
    }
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
      // ── EventBus: memory extracted ──
      bus.emit('memory.extracted', {
        conversationId,
        agentId,
        keys: extracted.map(m => m.key),
        count: extracted.length,
      });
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

  // ── Automation: detect and execute tool calls from Claude's response ──
  if (fullText) {
    try {
      const automationResult = await processAutomationFromResponse(fullText, authToken);
      if (automationResult.hadActions) {
        console.log(`[Automation] Executed actions from Claude response: ${automationResult.summary.slice(0, 100)}`);
        // Send the automation summary as a follow-up message
        wsSend(JSON.stringify({
          type: 'automation_summary',
          summary: automationResult.summary,
          timestamp: new Date().toISOString(),
        }));
      }
    } catch (err) {
      console.error('[Automation] Error processing tool calls from response:', err);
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
      saveExchange(conversationId, message, fullText, resolvedChannel);
      console.log(`[Memory] Saved conversation exchange to Obsidian vault for ${conversationId} (channel: ${resolvedChannel})`);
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
      bus.emit('agent.error', { conversationId, agentId, error: errorMsg, authToken });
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
      // Process completed successfully — emit completion event (triggers trace finalization)
      bus.emit('chat.response.complete', {
        conversationId, agentId,
        responseLength: fullText.length,
        sessionId: sessionMap.get(conversationId),
        authToken,
      });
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
  } else {
    // No agentId — still emit completion for trace
    bus.emit('chat.response.complete', {
      conversationId,
      responseLength: fullText.length,
      sessionId: sessionMap.get(conversationId),
      authToken,
    });
  }

  // ── LoopGuard: cleanup conversation state ──
  loopGuard.cleanup(conversationId);

  activeProcs.delete(conversationId);
  console.log(`[bridge] Response complete for ${conversationId} (${fullText.length} chars)`);
}

// ─── Maestro HTTP Routes ─────────────────────────────────────────────

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
  });
}

async function handleMaestroRequest(req: Request): Promise<Response | null> {
  const url = new URL(req.url);
  const path = url.pathname;

  // CORS preflight
  if (req.method === 'OPTIONS' && path.startsWith('/maestro/')) {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (!path.startsWith('/maestro/')) return null;

  try {
    // GET /maestro/status
    if (path === '/maestro/status' && req.method === 'GET') {
      const [sessions, settings, webServer] = await Promise.all([
        getMaestroSessions(),
        getMaestroSettings(),
        discoverMaestroWebServer(),
      ]);
      return jsonResponse({
        running: webServer !== null,
        webServerUrl: webServer?.url || null,
        sessionCount: sessions.length,
        settings,
      });
    }

    // GET /maestro/sessions
    if (path === '/maestro/sessions' && req.method === 'GET') {
      const sessions = await getMaestroSessions();
      return jsonResponse({ sessions, count: sessions.length });
    }

    // GET /maestro/settings
    if (path === '/maestro/settings' && req.method === 'GET') {
      const settings = await getMaestroSettings();
      return jsonResponse(settings || {});
    }

    // GET /maestro/stats
    if (path === '/maestro/stats' && req.method === 'GET') {
      const stats = getMaestroStats();
      return jsonResponse(stats);
    }

    // Routes with session ID: /maestro/session/:id/*
    const sessionMatch = path.match(/^\/maestro\/session\/([^/]+)(\/.*)?$/);
    if (sessionMatch) {
      const sessionId = sessionMatch[1];
      const subPath = sessionMatch[2] || '';

      // GET /maestro/session/:id — proxy to Maestro web server for full detail
      if (!subPath && req.method === 'GET') {
        const detail = await proxyToMaestro(`/api/session/${sessionId}`);
        if (!detail) {
          return jsonResponse({ error: 'Maestro web server unavailable or session not found' }, 503);
        }
        return jsonResponse(detail);
      }

      // GET /maestro/session/:id/history
      if (subPath === '/history' && req.method === 'GET') {
        const history = await getMaestroSessionHistory(sessionId);
        return jsonResponse({ entries: history, count: history.length });
      }

      // POST /maestro/session/:id/send
      if (subPath === '/send' && req.method === 'POST') {
        const body = await req.json() as { command?: string };
        if (!body.command) {
          return jsonResponse({ error: 'command is required' }, 400);
        }
        const result = await proxyToMaestro(`/api/session/${sessionId}/send`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ command: body.command }),
        });
        if (!result) {
          return jsonResponse({ error: 'Maestro web server unavailable' }, 503);
        }
        return jsonResponse(result);
      }

      // POST /maestro/session/:id/interrupt
      if (subPath === '/interrupt' && req.method === 'POST') {
        const result = await proxyToMaestro(`/api/session/${sessionId}/interrupt`, {
          method: 'POST',
        });
        if (!result) {
          return jsonResponse({ error: 'Maestro web server unavailable' }, 503);
        }
        return jsonResponse(result);
      }
    }

    return jsonResponse({ error: 'Not found' }, 404);
  } catch (err) {
    console.error('[Maestro] Route error:', err);
    return jsonResponse({ error: String(err) }, 500);
  }
}

// ─── Bun WebSocket Server ────────────────────────────────────────────

// ─── Team Command Handler ────────────────────────────────────────────
async function handleTeamCommand(projectId: string, command: string, agentIds?: string[], authToken?: string) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (authToken) headers['Authorization'] = `Bearer ${authToken}`;

  // Fetch agents for this project if no specific IDs given
  let targetIds = agentIds;
  if (!targetIds || targetIds.length === 0) {
    const res = await fetch(`${WORKER_API_BASE}/agents?projectId=${projectId}`, { headers });
    if (res.ok) {
      const agents = await res.json() as { id: string; status: string }[];
      targetIds = agents
        .filter((a) => a.status === 'working' || a.status === 'idle')
        .map((a) => a.id);
    }
  }

  if (!targetIds || targetIds.length === 0) {
    wsSend(JSON.stringify({ type: 'team.command.result', success: false, message: 'No active agents found' }));
    return;
  }

  wsSend(JSON.stringify({ type: 'team.command.started', projectId, agentCount: targetIds.length, command }));

  const results: { agentId: string; success: boolean; error?: string }[] = [];

  for (const agentId of targetIds) {
    try {
      // Post the command as an activity so agents pick it up
      await fetch(`${WORKER_API_BASE}/activities`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          activity_type: 'team-command',
          title: `Team command: ${command.slice(0, 80)}`,
          description: command,
          actor_type: 'user',
          actor_name: 'JARVIS',
          project_id: projectId,
          agent_id: agentId,
          metadata: { command, source: 'team-command' },
        }),
      });
      results.push({ agentId, success: true });
    } catch (err) {
      results.push({ agentId, success: false, error: String(err) });
    }
  }

  wsSend(JSON.stringify({
    type: 'team.command.result',
    success: true,
    projectId,
    agentCount: targetIds.length,
    results,
    command,
  }));
}

// ─── Desktop Automation ──────────────────────────────────────────────

const AUTOMATION_LOG_PATH = join(
  process.env.HOME || '~',
  'Documents',
  'Obsidian Vault',
  'Jarvis',
  'Knowledge',
  'automation-log.md',
);

/** Append an automation action to the Obsidian vault automation log */
function appendAutomationLog(action: string, params: Record<string, unknown>, result: AutomationResult): void {
  try {
    const dir = dirname(AUTOMATION_LOG_PATH);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });

    const timestamp = new Date().toISOString();
    const status = result.success ? 'success' : 'failed';
    const detail = result.success
      ? (typeof result.result === 'string' ? result.result : JSON.stringify(result.result))
      : (result.error || 'Unknown error');

    const entry = `\n| ${timestamp} | \`${action}\` | ${status} | ${detail.slice(0, 120).replace(/\|/g, '\\|')} |`;

    if (!existsSync(AUTOMATION_LOG_PATH)) {
      writeFileSync(AUTOMATION_LOG_PATH, `---
type: reference
title: JARVIS Automation Log
created: ${new Date().toISOString().split('T')[0]}
tags:
  - automation
  - log
related:
  - '[[desktop-automation]]'
---

# JARVIS Automation Log

| Timestamp | Action | Status | Detail |
|-----------|--------|--------|--------|${entry}
`, 'utf-8');
    } else {
      appendFileSync(AUTOMATION_LOG_PATH, entry + '\n', 'utf-8');
    }
  } catch (err) {
    console.error('[Automation] Failed to write automation log:', err);
  }
}

/** Handle a direct desktop_action WebSocket message */
async function handleDesktopAction(
  action: string,
  params: Record<string, unknown>,
  authToken?: string,
): Promise<void> {
  console.log(`[Automation] Executing desktop action: ${action}`, params);

  wsSend(JSON.stringify({
    type: 'automation_started',
    action,
    params,
    timestamp: new Date().toISOString(),
  }));

  const result = await executeAction(action as AutomationFunctionName, params);

  // Log to Worker API as an activity
  logActivity({
    activity_type: 'automation',
    title: `Desktop: ${action}`,
    severity: result.success ? 'info' : 'warning',
    description: result.success
      ? `Executed ${action}: ${typeof result.result === 'string' ? result.result : JSON.stringify(result.result)?.slice(0, 200)}`
      : `Failed ${action}: ${result.error}`,
    actor_type: 'system',
    actor_name: 'JARVIS',
    metadata: { action, params, success: result.success },
  }, authToken);

  // Save to Obsidian automation log
  appendAutomationLog(action, params, result);

  wsSend(JSON.stringify({
    type: 'automation_result',
    action,
    params,
    result,
    timestamp: new Date().toISOString(),
  }));
}

/** Handle confirmation response for dangerous actions */
async function handleConfirmationResponse(
  confirmationId: string,
  approved: boolean,
  authToken?: string,
): Promise<void> {
  if (approved) {
    const item = approveConfirmation(confirmationId);
    if (!item) {
      wsSend(JSON.stringify({ type: 'error', message: `Confirmation ${confirmationId} not found or already handled` }));
      return;
    }
    console.log(`[Automation] Confirmed: ${item.action} — ${item.command}`);

    // Execute the originally blocked action directly (bypass safety for approved command)
    let result: AutomationResult;
    if (item.action === 'runTerminalCommand') {
      // Run the command directly using Bun.spawn since it was already confirmed
      try {
        const cwd = item.params.cwd as string | undefined;
        const proc = Bun.spawn(['bash', '-c', item.command], {
          stdout: 'pipe',
          stderr: 'pipe',
          cwd,
        });
        const stdout = await new Response(proc.stdout).text();
        const stderr = await new Response(proc.stderr).text();
        const exitCode = await proc.exited;
        result = {
          success: exitCode === 0,
          result: { stdout: stdout.trim(), stderr: stderr.trim(), exitCode },
          error: exitCode !== 0 ? (stderr.trim() || `Command exited with code ${exitCode}`) : undefined,
        };
      } catch (err: unknown) {
        result = { success: false, error: (err as Error).message };
      }
    } else {
      result = await executeAction(item.action as AutomationFunctionName, item.params);
    }

    logActivity({
      activity_type: 'automation',
      title: `Desktop (confirmed): ${item.action}`,
      severity: result.success ? 'info' : 'warning',
      description: `Confirmed and executed ${item.action}: ${item.command}`,
      actor_type: 'system',
      actor_name: 'JARVIS',
      metadata: { action: item.action, command: item.command, confirmed: true },
    }, authToken);

    appendAutomationLog(item.action, item.params, result);

    wsSend(JSON.stringify({
      type: 'automation_result',
      action: item.action,
      params: item.params,
      result,
      confirmed: true,
      timestamp: new Date().toISOString(),
    }));
  } else {
    const denied = denyConfirmation(confirmationId);
    wsSend(JSON.stringify({
      type: 'automation_result',
      action: 'denied',
      result: { success: false, error: 'Action denied by user' },
      confirmationId,
      timestamp: new Date().toISOString(),
    }));
    if (denied) {
      logActivity({
        activity_type: 'automation',
        title: 'Desktop action denied',
        severity: 'info',
        description: `User denied automation action (confirmation ${confirmationId})`,
        actor_type: 'user',
        actor_name: 'User',
        metadata: { confirmationId },
      }, authToken);
    }
  }
}

/** Process automation tool calls from Claude's response and stream results back */
async function processAutomationFromResponse(
  responseText: string,
  authToken?: string,
): Promise<{ hadActions: boolean; summary: string }> {
  const toolCalls = parseToolCalls(responseText);
  if (toolCalls.length === 0) {
    return { hadActions: false, summary: '' };
  }

  console.log(`[Automation] Detected ${toolCalls.length} tool call(s) in Claude response`);

  const allResults: ActionExecutionResult[] = [];

  for (const call of toolCalls) {
    wsSend(JSON.stringify({
      type: 'automation_started',
      action: call.action,
      params: call.params,
      timestamp: new Date().toISOString(),
    }));

    const result = await executeAction(call.action, call.params);
    allResults.push({ action: call.action, params: call.params, result });

    // Check if this returned a confirmation requirement
    if (!result.success && (result.result as any)?.confirmationRequired) {
      const confirmation = result.result as { confirmationId: string; command: string };
      wsSend(JSON.stringify({
        type: 'confirmation_required',
        confirmationId: confirmation.confirmationId,
        action: call.action,
        command: confirmation.command,
        params: call.params,
        timestamp: new Date().toISOString(),
      }));
    } else {
      wsSend(JSON.stringify({
        type: 'automation_result',
        action: call.action,
        params: call.params,
        result,
        timestamp: new Date().toISOString(),
      }));
    }

    // Log each action
    logActivity({
      activity_type: 'automation',
      title: `Desktop: ${call.action}`,
      severity: result.success ? 'info' : 'warning',
      description: result.success
        ? `Executed ${call.action}: ${typeof result.result === 'string' ? result.result : JSON.stringify(result.result)?.slice(0, 200)}`
        : `Failed ${call.action}: ${result.error}`,
      actor_type: 'system',
      actor_name: 'JARVIS',
      metadata: { action: call.action, params: call.params, success: result.success },
    }, authToken);

    appendAutomationLog(call.action, call.params, result);
  }

  const summary = formatResults(allResults);
  return { hadActions: true, summary };
}

console.log(`[bridge] Claude bridge starting on ws://127.0.0.1:${PORT}`);
console.log(`[bridge] Maestro HTTP routes available at http://127.0.0.1:${PORT}/maestro/*`);

Bun.serve({
  port: PORT,
  async fetch(req, server) {
    // Try Maestro HTTP routes first
    const maestroResponse = await handleMaestroRequest(req);
    if (maestroResponse) return maestroResponse;

    // WebSocket upgrade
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
      } else if (msg.type === 'research.deploy') {
        try {
          await handleResearchDeploy(msg.researchId, msg.researchContent, msg.researchTitle, msg.authToken);
        } catch (err) {
          wsSend(JSON.stringify({ type: 'deploy_error', step: 0, message: String(err) }));
        }
      } else if (msg.type === 'team.command') {
        try {
          await handleTeamCommand(msg.projectId!, msg.command!, msg.agentIds, msg.authToken);
        } catch (err) {
          wsSend(JSON.stringify({ type: 'team.command.error', message: String(err) }));
        }
      } else if (msg.type === 'desktop_action') {
        if (!msg.action) {
          wsSend(JSON.stringify({ type: 'error', message: 'Missing action for desktop_action' }));
          return;
        }
        try {
          await handleDesktopAction(msg.action, msg.params || {}, msg.authToken);
        } catch (err) {
          wsSend(JSON.stringify({ type: 'automation_result', action: msg.action, result: { success: false, error: String(err) } }));
        }
      } else if (msg.type === 'confirmation_response') {
        if (!msg.confirmationId) {
          wsSend(JSON.stringify({ type: 'error', message: 'Missing confirmationId for confirmation_response' }));
          return;
        }
        try {
          await handleConfirmationResponse(msg.confirmationId, msg.approved ?? false, msg.authToken);
        } catch (err) {
          wsSend(JSON.stringify({ type: 'error', message: String(err) }));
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

// ─── OpenClaw Gateway (Telegram) ────────────────────────────────────

let openclawGateway: OpenClawGateway | null = null;

function initOpenClawGateway() {
  openclawGateway = new OpenClawGateway({
    onDashboardEvent: (data: string) => wsSend(data),
    authToken: process.env.JARVIS_AUTH_TOKEN,
    getVaultKnowledge: () => obsidianSync?.getCachedKnowledge() || '',
  });

  try {
    openclawGateway.start();
  } catch (err) {
    console.warn('[OpenClaw] Gateway failed to start — Telegram integration unavailable:', err);
  }
}

initOpenClawGateway();

// ─── Memory System ──────────────────────────────────────────────────

console.log('[Memory] ConversationMemory and MemoryRetrieval modules initialized');
console.log('[Memory] Conversation exchanges will be saved to Obsidian Vault');
console.log('[Memory] Relevant memories will be injected into prompts via <obsidian_memory> blocks');

// Cleanup
function shutdown() {
  console.log('\n[bridge] Shutting down...');
  obsidianSync?.stop();
  openclawGateway?.stop();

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
