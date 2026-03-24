/**
 * Research Deploy Pipeline Integration Test
 *
 * Verifies the research → project → agent team deploy flow:
 *   1. Connect to bridge via WebSocket
 *   2. Send a research.deploy message with inline content
 *   3. Verify deploy_started, deploy_team_planned, deploy_agents_spawned,
 *      deploy_swarm_started, deploy_complete events arrive in order
 *   4. Check Worker API: project created, agents spawned, research status updated
 *
 * Prerequisites:
 *   - Bridge running:   cd bridge && bun run server.ts
 *   - Worker running:   cd worker && wrangler dev (or deployed)
 *
 * Run: cd jarvis-control-center && bun test tests/research-deploy.test.ts
 */
import { describe, test, expect, beforeAll, afterAll } from 'bun:test';

const BRIDGE_WS_URL = process.env.BRIDGE_WS_URL || 'ws://127.0.0.1:18790';
const WORKER_API_BASE = process.env.WORKER_API_BASE || 'https://avery-keller.net/api';
const TEST_TIMEOUT = 120_000; // 120s — Claude CLI + swarm init can be slow

type WsMessage = Record<string, unknown>;

/** Open a WebSocket to the bridge and collect messages. */
function connectBridge(): Promise<{
  ws: WebSocket;
  messages: WsMessage[];
  waitForType: (type: string, timeoutMs?: number) => Promise<WsMessage>;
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
          // Check already-received messages
          const existing = messages.find((m) => m.type === type);
          if (existing) return Promise.resolve(existing);

          return new Promise((res, rej) => {
            const timer = setTimeout(() => {
              listeners.delete(type);
              rej(new Error(`Timed out waiting for message type "${type}" after ${timeoutMs}ms`));
            }, timeoutMs);
            listeners.set(type, { resolve: res, timer });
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

    ws.onerror = (err) => reject(err);
    ws.onclose = () => {};
  });
}

describe('Research Deploy Pipeline', () => {
  let bridge: Awaited<ReturnType<typeof connectBridge>>;
  let createdProjectId: string | null = null;
  let createdResearchId: string | null = null;

  beforeAll(async () => {
    bridge = await connectBridge();
    // Wait for connected message
    await bridge.waitForType('connected', 5_000);
  });

  afterAll(() => {
    bridge?.close();
  });

  test('should deploy inline research content and receive all step events', async () => {
    // Send research.deploy with inline content (no pre-existing research session)
    bridge.send({
      type: 'research.deploy',
      researchTitle: 'Test Deploy Pipeline Project',
      researchContent: 'Build a simple REST API with user authentication, CRUD operations for posts, and a health check endpoint. Use Node.js with Express and SQLite.',
    });

    // Wait for deploy_complete (final event)
    const completeMsg = await bridge.waitForType('deploy_complete', TEST_TIMEOUT);

    expect(completeMsg.done).toBe(true);
    expect(completeMsg.projectId).toBeDefined();
    expect(typeof completeMsg.projectId).toBe('string');
    expect(Array.isArray(completeMsg.agentIds)).toBe(true);
    expect((completeMsg.agentIds as string[]).length).toBeGreaterThan(0);

    createdProjectId = completeMsg.projectId as string;

    // Verify deploy step events arrived in order
    const stepTypes = bridge.messages
      .map((m) => m.type as string)
      .filter((t) => t.startsWith('deploy_'));

    expect(stepTypes).toContain('deploy_started');
    expect(stepTypes).toContain('deploy_team_planned');
    expect(stepTypes).toContain('deploy_agents_spawned');
    expect(stepTypes).toContain('deploy_swarm_started');
    expect(stepTypes).toContain('deploy_complete');

    // Verify ordering: started before team_planned before agents_spawned before complete
    const firstStarted = stepTypes.indexOf('deploy_started');
    const firstPlanned = stepTypes.indexOf('deploy_team_planned');
    const firstSpawned = stepTypes.indexOf('deploy_agents_spawned');
    const firstComplete = stepTypes.indexOf('deploy_complete');
    expect(firstStarted).toBeLessThan(firstPlanned);
    expect(firstPlanned).toBeLessThan(firstSpawned);
    expect(firstSpawned).toBeLessThan(firstComplete);
  }, TEST_TIMEOUT);

  test('should create the project in Worker API', async () => {
    if (!createdProjectId) return;

    const res = await fetch(`${WORKER_API_BASE}/projects/${createdProjectId}`);
    expect(res.ok).toBe(true);
    const project = await res.json() as Record<string, unknown>;
    expect(project.name).toBe('Test Deploy Pipeline Project');
    expect(project.status).toBe('active');
    expect(project.teams_enabled).toBe(1);
  }, 10_000);

  test('should spawn agents linked to the project', async () => {
    if (!createdProjectId) return;

    const res = await fetch(`${WORKER_API_BASE}/agents?projectId=${createdProjectId}`);
    expect(res.ok).toBe(true);
    const agents = await res.json() as Array<Record<string, unknown>>;
    expect(agents.length).toBeGreaterThanOrEqual(3);

    // Each agent should have a name and system_prompt
    for (const agent of agents) {
      expect(agent.name).toBeDefined();
      expect(typeof agent.name).toBe('string');
      expect(agent.system_prompt).toBeDefined();
    }
  }, 10_000);

  test('should deploy from a research session ID', async () => {
    // Create a test research session first
    const createRes = await fetch(`${WORKER_API_BASE}/research`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Test Research Session Deploy',
        content: 'Research on building a CLI tool for file organization with tagging and search.',
        summary: 'CLI file organizer with tags',
        tags: ['test', 'deploy'],
        source: 'manual',
      }),
    });
    expect(createRes.status).toBe(201);
    const session = await createRes.json() as { id: string };
    createdResearchId = session.id;

    // Clear previous messages
    bridge.messages.length = 0;

    // Deploy using research ID
    bridge.send({
      type: 'research.deploy',
      researchId: createdResearchId,
    });

    const completeMsg = await bridge.waitForType('deploy_complete', TEST_TIMEOUT);
    expect(completeMsg.done).toBe(true);
    expect(completeMsg.projectId).toBeDefined();
    expect(completeMsg.researchId).toBe(createdResearchId);

    // Check research status updated to "deployed"
    const researchRes = await fetch(`${WORKER_API_BASE}/research/${createdResearchId}`);
    const research = await researchRes.json() as Record<string, unknown>;
    expect(research.status).toBe('deployed');
    expect(research.deployed_project_id).toBe(completeMsg.projectId);
  }, TEST_TIMEOUT);

  test('should handle deploy_error for missing content', async () => {
    bridge.messages.length = 0;

    bridge.send({
      type: 'research.deploy',
      researchTitle: 'Empty Research',
      // No content or researchId
    });

    const errorMsg = await bridge.waitForType('deploy_error', 10_000);
    expect(errorMsg.step).toBe(1);
    expect(errorMsg.message).toContain('No research content');
  }, 15_000);

  test('should handle deploy_error for invalid research ID', async () => {
    bridge.messages.length = 0;

    bridge.send({
      type: 'research.deploy',
      researchId: 'res-nonexistent',
    });

    const errorMsg = await bridge.waitForType('deploy_error', 10_000);
    expect(errorMsg.step).toBe(1);
  }, 15_000);
});
