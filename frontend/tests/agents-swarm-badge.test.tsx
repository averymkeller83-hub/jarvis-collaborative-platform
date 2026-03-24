import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { Agents } from '../src/pages/agents/index';

vi.mock('../src/lib/use-claude-bridge', () => ({
  useClaudeBridge: () => ({
    isAvailable: false,
    status: 'disconnected',
  }),
}));

const { mockAgents } = vi.hoisted(() => ({
  mockAgents: [
  {
    id: 'swarm-agent-1',
    name: 'Queen Agent',
    display_name: 'Queen Agent',
    project_id: '',
    status: 'working',
    current_task: 'Coordinating',
    session_key: 'sk-1',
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
    skills: ['swarm', 'queen'],
    is_stale: false,
    effective_status: 'working',
  },
  {
    id: 'swarm-agent-2',
    name: 'Worker-1',
    display_name: 'Worker-1',
    project_id: '',
    status: 'working',
    current_task: 'Coding feature',
    session_key: 'sk-2',
    spawned_at: new Date().toISOString(),
    last_heartbeat_at: new Date().toISOString(),
    spawned_by: 'system',
    completed_tasks: 0,
    total_tasks: 2,
    avatar_seed: '',
    tags: [],
    memory_usage: 0,
    cpu_usage: 0,
    system_prompt: '',
    skills: ['swarm', 'worker'],
    is_stale: false,
    effective_status: 'working',
  },
  {
    id: 'regular-agent-1',
    name: 'My Assistant',
    display_name: 'My Assistant',
    project_id: '',
    status: 'idle',
    current_task: '',
    session_key: 'sk-3',
    spawned_at: new Date().toISOString(),
    last_heartbeat_at: new Date().toISOString(),
    spawned_by: 'user',
    completed_tasks: 5,
    total_tasks: 5,
    avatar_seed: '',
    tags: [],
    memory_usage: 0,
    cpu_usage: 0,
    system_prompt: '',
    skills: ['coder', 'researcher'],
    is_stale: false,
    effective_status: 'idle',
  },
],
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
  getAgents: vi.fn().mockResolvedValue(mockAgents),
  getUsageByAgent: vi.fn().mockResolvedValue([]),
  sendAgentSignal: vi.fn(),
  spawnAgent: vi.fn(),
  updateAgent: vi.fn(),
  purgeStaleAgents: vi.fn(),
  getAgentMemories: vi.fn().mockResolvedValue([]),
  updateAgentMemory: vi.fn(),
  deleteAgentMemory: vi.fn(),
  getAgentUsage: vi.fn().mockResolvedValue([]),
}));

function renderAgents() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <Agents />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Agents Page — Swarm Badge', () => {
  it('shows "Swarm" badge with role for swarm-spawned agents', async () => {
    renderAgents();
    // Swarm agents should have swarm badges
    expect(await screen.findByText(/Swarm · queen/)).toBeTruthy();
    expect(screen.getByText(/Swarm · worker/)).toBeTruthy();
  });

  it('does not show "Swarm" badge for regular agents', async () => {
    renderAgents();
    await screen.findByText('My Assistant');
    // The regular agent card area should not contain a swarm badge
    // We check that the total number of Swarm badges is exactly 2 (for the 2 swarm agents)
    const swarmBadges = screen.getAllByText(/^Swarm/);
    expect(swarmBadges.length).toBe(2);
  });

  it('swarm agents appear in the agent grid alongside regular agents', async () => {
    renderAgents();
    expect(await screen.findByText('Queen Agent')).toBeTruthy();
    expect(screen.getByText('Worker-1')).toBeTruthy();
    expect(screen.getByText('My Assistant')).toBeTruthy();
  });
});
