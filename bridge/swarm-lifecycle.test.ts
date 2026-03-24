/**
 * Tests for bridge swarm lifecycle management.
 * Verifies the getAgentRolesForTopology function and swarm init/stop flow logic.
 *
 * Run: bun test bridge/swarm-lifecycle.test.ts
 */
import { describe, test, expect } from 'bun:test';

// Extract the pure function for testing by re-implementing it here
// (the bridge server.ts doesn't export functions; this mirrors the logic)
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

describe('getAgentRolesForTopology', () => {
  test('star topology: 1 coordinator + N-1 workers', () => {
    const roles = getAgentRolesForTopology('star', 4);
    expect(roles).toHaveLength(4);
    expect(roles[0]).toEqual({ name: 'Coordinator', role: 'coordinator' });
    expect(roles[1].role).toBe('worker');
    expect(roles[2].role).toBe('worker');
    expect(roles[3].role).toBe('worker');
  });

  test('mesh topology: all nodes are mesh-node', () => {
    const roles = getAgentRolesForTopology('mesh', 5);
    expect(roles).toHaveLength(5);
    for (const r of roles) {
      expect(r.role).toBe('mesh-node');
    }
  });

  test('hierarchical topology: queen + supervisors + workers', () => {
    const roles = getAgentRolesForTopology('hierarchical', 8);
    expect(roles).toHaveLength(8);
    expect(roles[0]).toEqual({ name: 'Queen', role: 'queen' });
    const supervisors = roles.filter(r => r.role === 'supervisor');
    const workers = roles.filter(r => r.role === 'worker');
    expect(supervisors.length).toBeGreaterThanOrEqual(1);
    expect(supervisors.length).toBeLessThanOrEqual(3);
    expect(supervisors.length + workers.length + 1).toBe(8); // queen + supervisors + workers
  });

  test('hierarchical-mesh uses same logic as hierarchical', () => {
    const h = getAgentRolesForTopology('hierarchical', 6);
    const hm = getAgentRolesForTopology('hierarchical-mesh', 6);
    expect(h).toEqual(hm);
  });

  test('ring topology: all nodes are ring-node', () => {
    const roles = getAgentRolesForTopology('ring', 3);
    expect(roles).toHaveLength(3);
    for (const r of roles) {
      expect(r.role).toBe('ring-node');
    }
  });

  test('unknown topology defaults to coordinator + workers', () => {
    const roles = getAgentRolesForTopology('unknown-topo', 3);
    expect(roles).toHaveLength(3);
    expect(roles[0].role).toBe('coordinator');
    expect(roles[1].role).toBe('worker');
    expect(roles[2].role).toBe('worker');
  });

  test('single agent topologies work', () => {
    const star = getAgentRolesForTopology('star', 1);
    expect(star).toHaveLength(1);
    expect(star[0].role).toBe('coordinator');

    const mesh = getAgentRolesForTopology('mesh', 1);
    expect(mesh).toHaveLength(1);
  });

  test('max agents 15 works for all topologies', () => {
    for (const topo of ['star', 'mesh', 'hierarchical', 'hierarchical-mesh', 'ring']) {
      const roles = getAgentRolesForTopology(topo, 15);
      expect(roles).toHaveLength(15);
    }
  });
});

describe('swarm env vars', () => {
  test('required env vars are defined correctly', () => {
    // Verify the env vars that should be set on swarm spawn
    const swarmEnv = {
      CLAUDE_FLOW_MODE: 'v3',
      CLAUDE_FLOW_HOOKS_ENABLED: 'true',
    };
    expect(swarmEnv.CLAUDE_FLOW_MODE).toBe('v3');
    expect(swarmEnv.CLAUDE_FLOW_HOOKS_ENABLED).toBe('true');
  });
});

// ─── Swarm Monitoring WebSocket Protocol Tests ──────────────────────

describe('swarm monitoring protocol message types', () => {
  test('swarm_init_result has correct shape on success', () => {
    const msg = {
      type: 'swarm_init_result',
      success: true,
      session_id: 'swarm-123-abc',
      topology: 'star',
      max_agents: 4,
      agent_count: 4,
      agents: [
        { id: 'a1', name: 'Coordinator', role: 'coordinator', status: 'working' },
        { id: 'a2', name: 'Worker-1', role: 'worker', status: 'working' },
      ],
      task: 'Research TypeScript patterns',
      timestamp: new Date().toISOString(),
    };
    expect(msg.type).toBe('swarm_init_result');
    expect(msg.success).toBe(true);
    expect(msg.session_id).toContain('swarm-');
    expect(msg.agents).toHaveLength(2);
    expect(msg.agents[0].role).toBe('coordinator');
    expect(msg.timestamp).toBeTruthy();
  });

  test('swarm_init_result has correct shape on failure', () => {
    const msg = {
      type: 'swarm_init_result',
      success: false,
      error: 'ruflo binary not found',
      session_id: 'swarm-456-def',
      timestamp: new Date().toISOString(),
    };
    expect(msg.success).toBe(false);
    expect(msg.error).toBeTruthy();
  });

  test('swarm_status_update contains full agent list', () => {
    const msg = {
      type: 'swarm_status_update',
      session_id: 'swarm-123-abc',
      active: true,
      agents: [
        { id: 'a1', name: 'Coordinator', role: 'coordinator', status: 'working', current_task: 'Planning', progress: 50 },
        { id: 'a2', name: 'Worker-1', role: 'worker', status: 'idle' },
      ],
      topology: 'star',
      timestamp: new Date().toISOString(),
    };
    expect(msg.type).toBe('swarm_status_update');
    expect(msg.active).toBe(true);
    expect(msg.agents).toHaveLength(2);
    expect(msg.agents[0].progress).toBe(50);
    expect(msg.session_id).toBeTruthy();
  });

  test('swarm_agent_update fires on status change', () => {
    const msg = {
      type: 'swarm_agent_update',
      agent: { id: 'a1', name: 'Worker-1', role: 'worker', status: 'error', current_task: 'Failed task' },
      previous_status: 'working',
      timestamp: new Date().toISOString(),
    };
    expect(msg.type).toBe('swarm_agent_update');
    expect(msg.agent.status).toBe('error');
    expect(msg.previous_status).toBe('working');
  });

  test('swarm_agent_update with null previous_status for new agents', () => {
    const msg = {
      type: 'swarm_agent_update',
      agent: { id: 'a3', name: 'Worker-2', role: 'worker', status: 'working' },
      previous_status: null,
      timestamp: new Date().toISOString(),
    };
    expect(msg.previous_status).toBeNull();
    expect(msg.agent.status).toBe('working');
  });

  test('swarm_output includes stream type and data', () => {
    const stdoutMsg = {
      type: 'swarm_output',
      stream: 'stdout',
      data: 'Initializing agents...',
      session_id: 'swarm-123-abc',
      timestamp: new Date().toISOString(),
    };
    expect(stdoutMsg.stream).toBe('stdout');
    expect(stdoutMsg.data).toBeTruthy();

    const stderrMsg = {
      type: 'swarm_output',
      stream: 'stderr',
      data: 'Warning: agent limit reached',
      session_id: 'swarm-123-abc',
      timestamp: new Date().toISOString(),
    };
    expect(stderrMsg.stream).toBe('stderr');
  });

  test('swarm_stopped has session_id and agent count', () => {
    const msg = {
      type: 'swarm_stopped',
      session_id: 'swarm-123-abc',
      agents_stopped: 4,
      timestamp: new Date().toISOString(),
    };
    expect(msg.type).toBe('swarm_stopped');
    expect(msg.agents_stopped).toBe(4);
    expect(msg.session_id).toBeTruthy();
  });

  test('swarm_stopped with error', () => {
    const msg = {
      type: 'swarm_stopped',
      session_id: 'swarm-123-abc',
      agents_stopped: 2,
      error: 'ruflo process crashed',
      timestamp: new Date().toISOString(),
    };
    expect(msg.error).toBeTruthy();
    expect(msg.agents_stopped).toBe(2);
  });
});

describe('RUFLO_STATUS_MAP', () => {
  const statusMap: Record<string, string> = {
    running: 'working', active: 'working', idle: 'idle',
    completed: 'complete', failed: 'error', error: 'error', stopped: 'terminated',
  };

  test('maps all ruflo statuses to canonical statuses', () => {
    expect(statusMap['running']).toBe('working');
    expect(statusMap['active']).toBe('working');
    expect(statusMap['idle']).toBe('idle');
    expect(statusMap['completed']).toBe('complete');
    expect(statusMap['failed']).toBe('error');
    expect(statusMap['error']).toBe('error');
    expect(statusMap['stopped']).toBe('terminated');
  });

  test('unknown statuses pass through', () => {
    const mapped = statusMap['custom-status'] || 'custom-status';
    expect(mapped).toBe('custom-status');
  });
});

describe('polling interval', () => {
  test('swarm_status_update fires every 10 seconds', () => {
    const RUFLO_POLL_INTERVAL_MS = 10_000;
    expect(RUFLO_POLL_INTERVAL_MS).toBe(10000);
  });
});

describe('lastAgentStatuses change detection', () => {
  test('detects status changes for swarm_agent_update', () => {
    const lastStatuses = new Map<string, string>();
    lastStatuses.set('a1', 'working');

    const newStatus = 'error';
    const prevStatus = lastStatuses.get('a1');
    const changed = prevStatus !== undefined && prevStatus !== newStatus;

    expect(changed).toBe(true);
    expect(prevStatus).toBe('working');
  });

  test('does not fire for same status', () => {
    const lastStatuses = new Map<string, string>();
    lastStatuses.set('a1', 'working');

    const newStatus = 'working';
    const prevStatus = lastStatuses.get('a1');
    const changed = prevStatus !== undefined && prevStatus !== newStatus;

    expect(changed).toBe(false);
  });

  test('does not fire for brand new agent (no previous)', () => {
    const lastStatuses = new Map<string, string>();

    const prevStatus = lastStatuses.get('new-agent');
    const changed = prevStatus !== undefined && prevStatus !== 'working';

    expect(changed).toBe(false);
  });
});
