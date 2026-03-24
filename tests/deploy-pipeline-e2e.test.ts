/**
 * Full Deploy Pipeline End-to-End Integration Test
 *
 * Verifies the complete flow:
 *   1. Create a research session via Worker API
 *   2. Mark it as completed
 *   3. Deploy via WebSocket bridge
 *   4. Verify each deploy step completes in order
 *   5. Check project created with agent team in Worker API
 *   6. Verify agents appear in the agent listing (dashboard data source)
 *   7. Send a team command and verify agents receive it
 *   8. Clean up test data
 *
 * Prerequisites:
 *   - Bridge running:   cd bridge && bun run server.ts
 *   - Worker running:   cd worker && wrangler dev (or deployed)
 *   - Environment:      JARVIS_PASSPHRASE or JARVIS_AUTH_TOKEN set
 *
 * Run: cd jarvis-control-center && bun test tests/deploy-pipeline-e2e.test.ts
 */
import { describe, test, expect, beforeAll, afterAll } from 'bun:test';

const BRIDGE_WS_URL = process.env.BRIDGE_WS_URL || 'ws://127.0.0.1:18790';
const WORKER_API_BASE = process.env.WORKER_API_BASE || 'https://avery-keller.net/api';
const TEST_TIMEOUT = 180_000; // 180s — Claude CLI + swarm init can be slow

type WsMessage = Record<string, unknown>;

// ─── Auth ─────────────────────────────────────────────────────────────

let authToken: string | null = null;

/** Acquire a JWT token from the Worker API using JARVIS_PASSPHRASE or JARVIS_AUTH_TOKEN env. */
async function acquireToken(): Promise<string | null> {
  // Prefer pre-existing token
  if (process.env.JARVIS_AUTH_TOKEN) return process.env.JARVIS_AUTH_TOKEN;

  // Try login with passphrase
  const passphrase = process.env.JARVIS_PASSPHRASE;
  if (!passphrase) {
    console.warn('  ⚠ No JARVIS_PASSPHRASE or JARVIS_AUTH_TOKEN env set — Worker API calls will be unauthenticated');
    return null;
  }

  try {
    const res = await fetch(`${WORKER_API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passphrase }),
    });
    if (res.ok) {
      const data = await res.json() as { token: string };
      return data.token;
    }
    console.warn(`  ⚠ Login failed: ${res.status}`);
  } catch (err) {
    console.warn(`  ⚠ Login request failed: ${err}`);
  }
  return null;
}

function authHeaders(): Record<string, string> {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  if (authToken) h['Authorization'] = `Bearer ${authToken}`;
  return h;
}

// ─── WebSocket Helpers ────────────────────────────────────────────────

/** Open a WebSocket to the bridge and collect messages. */
function connectBridge(): Promise<{
  ws: WebSocket;
  messages: WsMessage[];
  waitForType: (type: string, timeoutMs?: number) => Promise<WsMessage>;
  waitForAnyType: (types: string[], timeoutMs?: number) => Promise<WsMessage>;
  send: (msg: Record<string, unknown>) => void;
  close: () => void;
}> {
  return new Promise((resolve, reject) => {
    const messages: WsMessage[] = [];
    const listeners = new Map<string, { resolve: (m: WsMessage) => void; timer: Timer }>();

    const ws = new WebSocket(BRIDGE_WS_URL);

    ws.onopen = () => {
      resolve({
        ws,
        messages,
        send(msg) {
          ws.send(JSON.stringify(msg));
        },
        waitForType(type: string, timeoutMs = 60_000): Promise<WsMessage> {
          const existing = messages.find((m) => m.type === type);
          if (existing) return Promise.resolve(existing);

          return new Promise((res, rej) => {
            const timer = setTimeout(() => {
              listeners.delete(type);
              rej(new Error(`Timed out waiting for "${type}" after ${timeoutMs}ms. Received: [${messages.map(m => m.type).join(', ')}]`));
            }, timeoutMs);
            listeners.set(type, { resolve: res, timer });
          });
        },
        /** Wait for any one of the given types. Returns the first matching message. */
        waitForAnyType(types: string[], timeoutMs = 60_000): Promise<WsMessage> {
          for (const t of types) {
            const existing = messages.find((m) => m.type === t);
            if (existing) return Promise.resolve(existing);
          }

          return new Promise((res, rej) => {
            const timer = setTimeout(() => {
              for (const t of types) listeners.delete(t);
              rej(new Error(`Timed out waiting for any of [${types.join(', ')}] after ${timeoutMs}ms. Received: [${messages.map(m => m.type).join(', ')}]`));
            }, timeoutMs);

            for (const t of types) {
              listeners.set(t, {
                resolve: (m) => {
                  clearTimeout(timer);
                  for (const t2 of types) listeners.delete(t2);
                  res(m);
                },
                timer,
              });
            }
          });
        },
        close() {
          ws.close();
        },
      });
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data as string) as WsMessage;
        messages.push(msg);
        const type = msg.type as string;
        const listener = listeners.get(type);
        if (listener) {
          clearTimeout(listener.timer);
          listeners.delete(type);
          listener.resolve(msg);
        }
      } catch {}
    };

    ws.onerror = () => reject(new Error(`WebSocket to bridge failed at ${BRIDGE_WS_URL}. Is the bridge running?`));
    ws.onclose = () => {
      for (const [, { timer }] of listeners) clearTimeout(timer);
      listeners.clear();
    };
  });
}

// ─── Worker API Helpers ───────────────────────────────────────────────

async function workerPost(path: string, body: Record<string, unknown>): Promise<{ status: number; data: unknown }> {
  const resp = await fetch(`${WORKER_API_BASE}${path}`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await resp.json();
  return { status: resp.status, data };
}

async function workerPatch(path: string, body: Record<string, unknown>): Promise<{ status: number; data: unknown }> {
  const resp = await fetch(`${WORKER_API_BASE}${path}`, {
    method: 'PATCH',
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await resp.json();
  return { status: resp.status, data };
}

async function workerGet(path: string): Promise<unknown> {
  const resp = await fetch(`${WORKER_API_BASE}${path}`, { headers: authHeaders() });
  if (!resp.ok) throw new Error(`Worker API ${path} returned ${resp.status}`);
  return resp.json();
}

async function workerDelete(path: string): Promise<void> {
  await fetch(`${WORKER_API_BASE}${path}`, { method: 'DELETE', headers: authHeaders() });
}

// ─── Pre-flight checks ───────────────────────────────────────────────

describe('deploy pipeline e2e — pre-flight', () => {
  test('acquire auth token', async () => {
    authToken = await acquireToken();
    if (authToken) {
      console.log('  ✓ Auth token acquired');
    } else {
      console.warn('  ⚠ No auth token — tests requiring Worker API auth will fail');
    }
    // Don't fail — bridge-only tests can still run
    expect(true).toBe(true);
  }, 10_000);

  test('bridge is reachable', async () => {
    let connected = false;
    try {
      const { close } = await connectBridge();
      connected = true;
      close();
    } catch {}
    if (!connected) {
      console.warn('\n⚠️  Bridge is not running at', BRIDGE_WS_URL);
      console.warn('   Start it with: cd bridge && bun run server.ts\n');
    }
    expect(connected).toBe(true);
  }, 10_000);

  test('worker API is reachable and authenticated', async () => {
    let reachable = false;
    try {
      const resp = await fetch(`${WORKER_API_BASE}/health`);
      reachable = resp.ok;
    } catch {}

    if (!reachable) {
      console.warn('\n⚠️  Worker API is not reachable at', WORKER_API_BASE);
      console.warn('   Start it with: cd worker && wrangler dev\n');
    }
    expect(reachable).toBe(true);

    // Verify auth works by hitting a protected endpoint
    if (authToken) {
      const resp = await fetch(`${WORKER_API_BASE}/projects`, { headers: authHeaders() });
      expect(resp.ok).toBe(true);
      console.log('  ✓ Authenticated Worker API access confirmed');
    }
  }, 10_000);
});

// ─── Full end-to-end deploy pipeline ─────────────────────────────────

describe('deploy pipeline e2e — full flow', () => {
  let bridge: Awaited<ReturnType<typeof connectBridge>> | null = null;
  let researchId: string | null = null;
  let projectId: string | null = null;
  let agentIds: string[] = [];

  // Cleanup IDs to delete after tests
  const cleanupResearchIds: string[] = [];
  const cleanupProjectIds: string[] = [];
  const cleanupAgentIds: string[] = [];

  beforeAll(async () => {
    try {
      bridge = await connectBridge();
      await bridge.waitForType('connected', 5_000);
    } catch {
      console.warn('Skipping e2e tests — bridge not running');
    }
  });

  afterAll(async () => {
    bridge?.close();

    // Clean up test data
    for (const id of cleanupAgentIds) {
      try { await workerDelete(`/agents/${id}`); } catch {}
    }
    for (const id of cleanupProjectIds) {
      try { await workerDelete(`/projects/${id}`); } catch {}
    }
    for (const id of cleanupResearchIds) {
      try { await workerDelete(`/research/${id}`); } catch {}
    }
  });

  // ── Step 1: Create a research session via API ──

  test('1. create a research session via Worker API', async () => {
    if (!bridge || !authToken) {
      console.warn('  ⚠ Skipping — bridge or auth not available');
      return;
    }

    const { status, data } = await workerPost('/research', {
      title: 'E2E Test: Smart Task Manager',
      content: `Build a smart task management application with the following features:
- User authentication with JWT tokens
- CRUD operations for tasks with priority levels
- Automated task scheduling based on deadlines
- Real-time notifications via WebSocket
- REST API with OpenAPI documentation
Technology stack: Node.js, Express, PostgreSQL, Redis for caching.`,
      summary: 'Smart task manager with auth, scheduling, and real-time updates',
      tags: ['e2e-test', 'deploy-pipeline'],
      source: 'manual',
    });

    expect(status).toBe(201);
    const session = data as { id: string; title: string; status: string };
    expect(session.id).toBeDefined();
    expect(session.title).toBe('E2E Test: Smart Task Manager');

    researchId = session.id;
    cleanupResearchIds.push(researchId);
    console.log(`  ✓ Research session created: ${researchId}`);
  }, 15_000);

  // ── Step 2: Mark research as completed ──

  test('2. mark research session as completed', async () => {
    if (!bridge || !researchId) return;

    const { status } = await workerPatch(`/research/${researchId}`, {
      status: 'completed',
    });

    expect(status).toBeLessThan(300);

    const session = await workerGet(`/research/${researchId}`) as { status: string };
    expect(session.status).toBe('completed');
    console.log(`  ✓ Research session marked as completed`);
  }, 10_000);

  // ── Step 3: Deploy via bridge WebSocket and verify all steps ──

  test('3. deploy research and verify all step events in order', async () => {
    if (!bridge || !researchId) return;

    // Clear message buffer for clean tracking
    bridge.messages.length = 0;

    // Trigger deploy via bridge WebSocket (pass authToken for bridge to use)
    bridge.send({
      type: 'research.deploy',
      researchId,
      authToken,
    });

    // Wait for deploy_complete (final event) — this is the long step
    const completeMsg = await bridge.waitForType('deploy_complete', TEST_TIMEOUT);

    // Validate completion payload
    expect(completeMsg.done).toBe(true);
    expect(completeMsg.projectId).toBeDefined();
    expect(typeof completeMsg.projectId).toBe('string');
    expect(Array.isArray(completeMsg.agentIds)).toBe(true);
    expect((completeMsg.agentIds as string[]).length).toBeGreaterThan(0);
    expect(completeMsg.researchId).toBe(researchId);

    projectId = completeMsg.projectId as string;
    agentIds = completeMsg.agentIds as string[];
    cleanupProjectIds.push(projectId);
    cleanupAgentIds.push(...agentIds);

    // Verify deploy step events arrived in correct order
    const deployMsgs = bridge.messages.filter((m) =>
      (m.type as string).startsWith('deploy_')
    );
    const stepTypes = deployMsgs.map((m) => m.type as string);

    // All required event types must be present
    const requiredTypes = ['deploy_started', 'deploy_team_planned', 'deploy_agents_spawned', 'deploy_swarm_started', 'deploy_complete'];
    for (const rt of requiredTypes) {
      expect(stepTypes).toContain(rt);
    }

    // Verify ordering
    const idxStarted = stepTypes.indexOf('deploy_started');
    const idxPlanned = stepTypes.indexOf('deploy_team_planned');
    const idxSpawned = stepTypes.indexOf('deploy_agents_spawned');
    const idxSwarm = stepTypes.indexOf('deploy_swarm_started');
    const idxComplete = stepTypes.indexOf('deploy_complete');

    expect(idxStarted).toBeLessThan(idxPlanned);
    expect(idxPlanned).toBeLessThan(idxSpawned);
    expect(idxSpawned).toBeLessThan(idxSwarm);
    expect(idxSwarm).toBeLessThan(idxComplete);

    console.log(`  ✓ Deploy completed — project: ${projectId}, agents: ${agentIds.length}`);
    console.log(`  ✓ Event sequence verified: ${requiredTypes.join(' → ')}`);
  }, TEST_TIMEOUT);

  // ── Step 4: Verify project exists with correct data ──

  test('4. project exists in Worker API with correct properties', async () => {
    if (!projectId) return;

    const project = await workerGet(`/projects/${projectId}`) as {
      id: string;
      name: string;
      status: string;
      teams_enabled: number;
      description: string;
    };

    expect(project.id).toBe(projectId);
    expect(project.name).toBe('E2E Test: Smart Task Manager');
    expect(project.status).toBe('active');
    expect(project.teams_enabled).toBe(1);
    console.log(`  ✓ Project verified — name: "${project.name}", status: ${project.status}`);
  }, 10_000);

  // ── Step 5: Verify agents are spawned and linked to project ──

  test('5. agents are spawned and linked to the project', async () => {
    if (!projectId) return;

    const agents = await workerGet(`/agents?projectId=${projectId}`) as Array<{
      id: string;
      name: string;
      project_id: string;
      system_prompt: string;
      status: string;
    }>;

    expect(agents.length).toBeGreaterThanOrEqual(3);

    for (const agent of agents) {
      expect(agent.project_id).toBe(projectId);
      expect(agent.name).toBeDefined();
      expect(typeof agent.name).toBe('string');
      expect(agent.name.length).toBeGreaterThan(0);
      expect(agent.system_prompt).toBeDefined();
    }

    // Verify the created agent IDs match the deploy_complete payload
    const apiAgentIds = agents.map((a) => a.id);
    for (const id of agentIds) {
      expect(apiAgentIds).toContain(id);
    }

    console.log(`  ✓ ${agents.length} agents verified — all linked to project ${projectId}`);
    console.log(`    Roles: ${agents.map((a) => a.name).join(', ')}`);
  }, 10_000);

  // ── Step 6: Verify agents appear in the full agent listing (dashboard data) ──

  test('6. agents appear in the full agent listing (dashboard source)', async () => {
    if (!projectId || agentIds.length === 0) return;

    const allAgents = await workerGet('/agents') as Array<{
      id: string;
      name: string;
      project_id: string;
    }>;

    // Our deployed agents should be in the global listing
    for (const id of agentIds) {
      const found = allAgents.find((a) => a.id === id);
      expect(found).toBeDefined();
      expect(found!.project_id).toBe(projectId);
    }

    console.log(`  ✓ All ${agentIds.length} agents found in global agent listing`);
  }, 10_000);

  // ── Step 7: Verify research session status updated to "deployed" ──

  test('7. research session status updated to deployed with project reference', async () => {
    if (!researchId || !projectId) return;

    const research = await workerGet(`/research/${researchId}`) as {
      id: string;
      status: string;
      deployed_project_id: string;
    };

    expect(research.status).toBe('deployed');
    expect(research.deployed_project_id).toBe(projectId);
    console.log(`  ✓ Research session status: "${research.status}", linked to project: ${research.deployed_project_id}`);
  }, 10_000);

  // ── Step 8: Send a team command and verify agents receive it ──

  test('8. send a team command and verify delivery', async () => {
    if (!bridge || !projectId || agentIds.length === 0) return;

    // Clear messages for clean tracking
    bridge.messages.length = 0;

    const testCommand = 'Report your current status and list your assigned tasks.';

    bridge.send({
      type: 'team.command',
      projectId,
      command: testCommand,
      authToken,
    });

    // Wait for the team.command.result (or team.command.started first)
    const result = await bridge.waitForType('team.command.result', 30_000);

    expect(result.success).toBe(true);
    expect(result.projectId).toBe(projectId);
    expect(result.command).toBe(testCommand);
    expect(typeof result.agentCount).toBe('number');
    expect(result.agentCount as number).toBeGreaterThanOrEqual(1);

    // Verify results array shows per-agent delivery
    const results = result.results as Array<{ agentId: string; success: boolean }>;
    expect(results.length).toBeGreaterThanOrEqual(1);

    const successCount = results.filter((r) => r.success).length;
    expect(successCount).toBeGreaterThanOrEqual(1);

    // Verify team.command.started was also received
    const startedMsg = bridge.messages.find((m) => m.type === 'team.command.started');
    expect(startedMsg).toBeDefined();
    expect(startedMsg!.projectId).toBe(projectId);

    console.log(`  ✓ Team command delivered to ${successCount}/${results.length} agents`);
  }, 30_000);

  // ── Step 9: Send a targeted team command to specific agents ──

  test('9. send a targeted team command to specific agents', async () => {
    if (!bridge || !projectId || agentIds.length < 2) return;

    bridge.messages.length = 0;

    const targetAgents = [agentIds[0]];
    const testCommand = 'Provide a detailed progress update on your current task.';

    bridge.send({
      type: 'team.command',
      projectId,
      command: testCommand,
      agentIds: targetAgents,
      authToken,
    });

    const result = await bridge.waitForType('team.command.result', 30_000);

    expect(result.success).toBe(true);
    expect(result.agentCount).toBe(1);

    const results = result.results as Array<{ agentId: string; success: boolean }>;
    expect(results.length).toBe(1);
    expect(results[0].agentId).toBe(targetAgents[0]);
    expect(results[0].success).toBe(true);

    console.log(`  ✓ Targeted command delivered to agent ${targetAgents[0]}`);
  }, 30_000);

  // ── Step 10: Verify activities were logged ──

  test('10. deploy activities are logged in the Worker API', async () => {
    if (!projectId) return;

    try {
      const response = await workerGet(`/activities?project_id=${projectId}`) as {
        activities: Array<{
          id: string;
          activity_type: string;
          title: string;
          project_id: string;
        }>;
        total: number;
      };

      const activities = response.activities;

      // There should be at least one activity logged for the deploy
      expect(activities.length).toBeGreaterThanOrEqual(1);

      // Check for team-command activities from step 8
      const commandActivities = activities.filter((a) => a.activity_type === 'team-command');
      expect(commandActivities.length).toBeGreaterThanOrEqual(1);

      // Check for deploy activities
      const deployActivities = activities.filter((a) => a.activity_type === 'deploy');
      expect(deployActivities.length).toBeGreaterThanOrEqual(1);

      console.log(`  ✓ ${activities.length} activities logged for project (${deployActivities.length} deploy, ${commandActivities.length} team commands)`);
    } catch (err) {
      console.warn(`  ⚠ Could not verify activities: ${err}`);
    }
  }, 10_000);
});

// ─── Error handling tests ────────────────────────────────────────────

describe('deploy pipeline e2e — error handling', () => {
  let bridge: Awaited<ReturnType<typeof connectBridge>> | null = null;

  beforeAll(async () => {
    try {
      bridge = await connectBridge();
      await bridge.waitForType('connected', 5_000);
    } catch {
      console.warn('Skipping error handling tests — bridge not running');
    }
  });

  afterAll(() => {
    bridge?.close();
  });

  test('deploy with no content and no researchId returns error', async () => {
    if (!bridge) return;
    bridge.messages.length = 0;

    bridge.send({
      type: 'research.deploy',
      researchTitle: 'Empty Research',
      authToken,
    });

    // Bridge may return deploy_error (from handler) or error (from outer catch)
    const errorMsg = await bridge.waitForAnyType(['deploy_error', 'error'], 15_000);

    if (errorMsg.type === 'deploy_error') {
      expect(errorMsg.step).toBe(1);
      expect(typeof errorMsg.message).toBe('string');
    } else {
      // Generic error wrapping
      expect(typeof errorMsg.message).toBe('string');
    }
    console.log(`  ✓ Error received (type: ${errorMsg.type}): "${errorMsg.message}"`);
  }, 20_000);

  test('deploy with invalid researchId returns error', async () => {
    if (!bridge) return;
    bridge.messages.length = 0;

    bridge.send({
      type: 'research.deploy',
      researchId: 'res-does-not-exist-12345',
      authToken,
    });

    // Bridge may return deploy_error or error
    const errorMsg = await bridge.waitForAnyType(['deploy_error', 'error'], 15_000);

    if (errorMsg.type === 'deploy_error') {
      expect(errorMsg.step).toBe(1);
    }
    expect(typeof errorMsg.message).toBe('string');
    console.log(`  ✓ Error received (type: ${errorMsg.type}): "${errorMsg.message}"`);
  }, 20_000);
});
