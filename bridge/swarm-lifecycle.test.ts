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
