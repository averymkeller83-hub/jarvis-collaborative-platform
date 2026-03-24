import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { Dashboard } from '../src/pages/dashboard/index';

// Default bridge mock values
const defaultBridge = {
  isAvailable: true,
  status: 'connected' as const,
  sendMessage: vi.fn(),
  sendSwarmCommand: vi.fn(),
  streamingText: '',
  isStreaming: false,
  error: null,
  retry: vi.fn(),
  swarmStatus: null,
  swarmLogs: [],
  clearSwarmLogs: vi.fn(),
  swarmInitializing: false,
  swarmStopping: false,
  deploying: false,
  deployLogs: [],
  startDeploy: vi.fn(),
  clearDeployLogs: vi.fn(),
  memoryContext: null,
  memorySaved: null,
  swarmInitResult: null,
  swarmStatusUpdate: null,
  swarmAgentUpdates: [],
  swarmOutputLog: [],
  swarmStopped: false,
  clearSwarmOutputLog: vi.fn(),
};

let mockBridge = { ...defaultBridge };

vi.mock('../src/lib/use-claude-bridge', () => ({
  useClaudeBridge: () => mockBridge,
}));

vi.mock('../src/lib/api', () => ({
  getToken: vi.fn().mockReturnValue('test-token'),
  setToken: vi.fn(),
  clearToken: vi.fn(),
  getNotifications: vi.fn().mockResolvedValue([]),
  getUnreadNotificationCount: vi.fn().mockResolvedValue({ count: 0 }),
  markNotificationRead: vi.fn().mockResolvedValue(undefined),
  markAllNotificationsRead: vi.fn().mockResolvedValue(undefined),
  deleteNotification: vi.fn().mockResolvedValue(undefined),
  getProjects: vi.fn().mockResolvedValue([]),
  getAgents: vi.fn().mockResolvedValue([
    {
      id: 'agent-1',
      name: 'Queen Agent',
      display_name: 'Queen Agent',
      project_id: '',
      status: 'working',
      current_task: 'Coordinating swarm',
      session_key: 'sess-1',
      spawned_at: new Date().toISOString(),
      last_heartbeat_at: new Date().toISOString(),
      spawned_by: 'system',
      completed_tasks: 2,
      total_tasks: 5,
      avatar_seed: '',
      tags: [],
      memory_usage: 0,
      cpu_usage: 0,
      system_prompt: '',
      skills: ['swarm', 'queen'],
      is_stale: false,
      effective_status: 'working',
    },
    {
      id: 'agent-2',
      name: 'Regular Agent',
      display_name: 'Regular Agent',
      project_id: '',
      status: 'idle',
      current_task: '',
      session_key: 'sess-2',
      spawned_at: new Date().toISOString(),
      last_heartbeat_at: new Date().toISOString(),
      spawned_by: 'user',
      completed_tasks: 0,
      total_tasks: 0,
      avatar_seed: '',
      tags: [],
      memory_usage: 0,
      cpu_usage: 0,
      system_prompt: '',
      skills: ['coder'],
      is_stale: false,
      effective_status: 'idle',
    },
  ]),
  getAgentsSummary: vi.fn().mockResolvedValue({ total: 2, working: 1, idle: 1, stale: 0, error: 0 }),
  getRecentActivities: vi.fn().mockResolvedValue([]),
  getSystemStatus: vi.fn().mockResolvedValue(null),
  getTelegramMessages: vi.fn().mockResolvedValue([]),
  getUsageTotals: vi.fn().mockResolvedValue(null),
  getUsageByAgent: vi.fn().mockResolvedValue([]),
  getKimiBalance: vi.fn().mockResolvedValue(null),
}));

function renderDashboard() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mockBridge = { ...defaultBridge };
});

describe('Dashboard — Swarm Wiring', () => {
  it('shows "Swarm Active" banner when swarm is active', async () => {
    mockBridge.swarmStatusUpdate = {
      session_id: 'swarm-123',
      active: true,
      agents: [
        { name: 'Queen', role: 'queen', status: 'working' },
        { name: 'Worker-1', role: 'worker', status: 'working' },
      ],
      topology: 'hierarchical',
      timestamp: new Date().toISOString(),
    };

    renderDashboard();
    expect(await screen.findByText('Swarm Active')).toBeTruthy();
    expect(screen.getByText(/hierarchical topology/)).toBeTruthy();
    expect(screen.getByText(/2 agents running/)).toBeTruthy();
  });

  it('does not show swarm banner when swarm is inactive', () => {
    mockBridge.swarmStatusUpdate = null;
    renderDashboard();
    expect(screen.queryByText('Swarm Active')).toBeNull();
  });

  it('shows swarm role badge on swarm agents in agent list', async () => {
    renderDashboard();
    expect(await screen.findByText('Queen Agent')).toBeTruthy();
    // Swarm agent should show the role badge
    expect(screen.getByText('queen')).toBeTruthy();
    // Regular agent should NOT have a swarm badge
    expect(screen.queryByText('coder')).toBeNull(); // coder skill is not shown as swarm badge
  });

  it('includes swarm agents in active agent count', async () => {
    renderDashboard();
    // The stat card shows "1/2" (1 working, 2 total) — swarm agent counts in
    expect(await screen.findByText('1/2')).toBeTruthy();
  });
});
