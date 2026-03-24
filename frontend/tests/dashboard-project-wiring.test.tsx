import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { Dashboard } from '../src/pages/dashboard/index';

// Default bridge mock values
const defaultBridge = {
  isAvailable: false,
  status: 'disconnected' as const,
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

const mockGetProjects = vi.fn().mockResolvedValue([]);
const mockGetAgents = vi.fn().mockResolvedValue([]);
const mockGetRecentActivities = vi.fn().mockResolvedValue([]);

vi.mock('../src/lib/api', () => ({
  getToken: vi.fn().mockReturnValue('test-token'),
  setToken: vi.fn(),
  clearToken: vi.fn(),
  getNotifications: vi.fn().mockResolvedValue([]),
  getUnreadNotificationCount: vi.fn().mockResolvedValue({ count: 0 }),
  markNotificationRead: vi.fn().mockResolvedValue(undefined),
  markAllNotificationsRead: vi.fn().mockResolvedValue(undefined),
  deleteNotification: vi.fn().mockResolvedValue(undefined),
  getProjects: (...args: unknown[]) => mockGetProjects(...args),
  getAgents: (...args: unknown[]) => mockGetAgents(...args),
  getAgentsSummary: vi.fn().mockResolvedValue({ total: 0, working: 0, idle: 0, stale: 0, error: 0 }),
  getRecentActivities: (...args: unknown[]) => mockGetRecentActivities(...args),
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
  mockGetProjects.mockResolvedValue([]);
  mockGetAgents.mockResolvedValue([]);
  mockGetRecentActivities.mockResolvedValue([]);
});

describe('Dashboard — Active Projects Section', () => {
  it('shows active projects section when projects exist', async () => {
    mockGetProjects.mockResolvedValue([
      {
        id: 'proj-1',
        name: 'AI Research Bot',
        path: '/projects/ai-research',
        description: 'Research assistant',
        status: 'active',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        agent_count: 3,
        last_activity: new Date().toISOString(),
        teams_enabled: 1,
      },
    ]);

    renderDashboard();
    expect(await screen.findByText('Active Projects')).toBeTruthy();
    expect(screen.getByText('AI Research Bot')).toBeTruthy();
  });

  it('does not show active projects section when no active projects', async () => {
    mockGetProjects.mockResolvedValue([
      {
        id: 'proj-2',
        name: 'Old Project',
        path: '/old',
        status: 'complete',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        agent_count: 0,
        last_activity: new Date().toISOString(),
        teams_enabled: 0,
      },
    ]);

    renderDashboard();
    // Wait for queries to resolve
    await screen.findByText(/Good/);
    expect(screen.queryByText('Active Projects')).toBeNull();
  });

  it('shows agent count for each project', async () => {
    mockGetProjects.mockResolvedValue([
      {
        id: 'proj-1',
        name: 'Test Project',
        path: '/test',
        status: 'active',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        agent_count: 5,
        last_activity: new Date().toISOString(),
        teams_enabled: 0,
      },
    ]);

    renderDashboard();
    expect(await screen.findByText('5 agents')).toBeTruthy();
  });
});

describe('Dashboard — Agent Project Badge', () => {
  it('shows project badge on agents that belong to a project', async () => {
    mockGetProjects.mockResolvedValue([
      {
        id: 'proj-1',
        name: 'My Project',
        path: '/proj',
        status: 'active',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        agent_count: 1,
        last_activity: new Date().toISOString(),
        teams_enabled: 0,
      },
    ]);
    mockGetAgents.mockResolvedValue([
      {
        id: 'agent-1',
        name: 'Worker Agent',
        display_name: 'Worker Agent',
        project_id: 'proj-1',
        status: 'working',
        current_task: 'Building features',
        session_key: 'sess-1',
        spawned_at: new Date().toISOString(),
        last_heartbeat_at: new Date().toISOString(),
        spawned_by: 'system',
        completed_tasks: 1,
        total_tasks: 3,
        avatar_seed: '',
        tags: [],
        memory_usage: 0,
        cpu_usage: 0,
        system_prompt: '',
        skills: ['coder'],
        is_stale: false,
        effective_status: 'working',
      },
    ]);

    renderDashboard();
    expect(await screen.findByText('Worker Agent')).toBeTruthy();
    // "My Project" appears in both Active Projects card and agent badge
    const projectTexts = screen.getAllByText('My Project');
    expect(projectTexts.length).toBeGreaterThanOrEqual(2); // active projects card + agent badge
  });

  it('does not show project badge on agents without a project', async () => {
    mockGetAgents.mockResolvedValue([
      {
        id: 'agent-2',
        name: 'Lone Agent',
        display_name: 'Lone Agent',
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
        skills: [],
        is_stale: false,
        effective_status: 'idle',
      },
    ]);

    renderDashboard();
    expect(await screen.findByText('Lone Agent')).toBeTruthy();
    // The agent should not have any purple project badge (class contains bg-purple-500)
    const agentRow = screen.getByText('Lone Agent').closest('.flex.items-center');
    const badge = agentRow?.querySelector('[class*="bg-purple-500"]');
    expect(badge).toBeNull();
  });
});

describe('Dashboard — Recent Deploys Feed', () => {
  it('shows recent deploys when deploy activities exist', async () => {
    mockGetRecentActivities.mockResolvedValue([
      {
        id: 'act-1',
        activity_type: 'deploy_complete',
        severity: 'success',
        title: 'Deployed AI Research Bot',
        description: 'Successfully deployed',
        actor_type: 'system',
        actor_name: 'JARVIS',
        timestamp: new Date().toISOString(),
        metadata: {},
        is_read: false,
        requires_action: false,
        action_taken: false,
      },
      {
        id: 'act-2',
        activity_type: 'deploy_started',
        severity: 'info',
        title: 'Deploy started for Data Pipeline',
        description: 'Starting deploy',
        actor_type: 'system',
        actor_name: 'JARVIS',
        timestamp: new Date().toISOString(),
        metadata: {},
        is_read: false,
        requires_action: false,
        action_taken: false,
      },
    ]);

    renderDashboard();
    expect(await screen.findByText('Recent Deploys')).toBeTruthy();
    // Deploy activities appear in both Recent Deploys and Recent Activity sections
    expect(screen.getAllByText('Deployed AI Research Bot').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Deploy started for Data Pipeline').length).toBeGreaterThanOrEqual(1);
  });

  it('shows error state for failed deploys', async () => {
    mockGetRecentActivities.mockResolvedValue([
      {
        id: 'act-3',
        activity_type: 'deploy_error',
        severity: 'error',
        title: 'Deploy failed for Broken Project',
        description: 'Agent spawn failed',
        actor_type: 'system',
        actor_name: 'JARVIS',
        timestamp: new Date().toISOString(),
        metadata: {},
        is_read: false,
        requires_action: false,
        action_taken: false,
      },
    ]);

    renderDashboard();
    expect((await screen.findAllByText('Deploy failed for Broken Project')).length).toBeGreaterThanOrEqual(1);
  });
});
