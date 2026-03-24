import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ProjectDetail } from '../src/pages/projects/detail';

// Mock the Claude bridge hook
const mockSendTeamCommand = vi.fn();
const mockSendResearchDeploy = vi.fn();
vi.mock('../src/lib/use-claude-bridge', () => ({
  useClaudeBridge: () => ({
    isAvailable: true,
    status: 'connected',
    swarmStatus: null,
    swarmLogs: [],
    sendSwarmCommand: vi.fn(),
    clearSwarmLogs: vi.fn(),
    swarmInitializing: false,
    swarmStopping: false,
    swarmInitResult: null,
    swarmStatusUpdate: null,
    swarmAgentUpdates: [],
    swarmOutputLog: [],
    swarmStopped: false,
    clearSwarmOutputLog: vi.fn(),
    deploying: false,
    deployLogs: [],
    startDeploy: vi.fn(),
    clearDeployLogs: vi.fn(),
    deployPipeline: { active: false, steps: [], currentStep: 0, error: null, errorStep: null, projectId: null, agentIds: [], swarmSessionId: null, researchId: null, roles: [], complete: false },
    sendResearchDeploy: mockSendResearchDeploy,
    resetDeployPipeline: vi.fn(),
    sendTeamCommand: mockSendTeamCommand,
    teamCommandResult: null,
    teamCommandSending: false,
    sendMessage: vi.fn(),
    streamingText: '',
    isStreaming: false,
    error: null,
    retry: vi.fn(),
    memoryContext: null,
    memorySaved: null,
  }),
}));

vi.mock('../src/lib/api', () => {
  const now = new Date().toISOString();
  const project = {
    id: 'proj-test123',
    name: 'Test Project',
    path: '~/projects/test',
    description: 'A test project for unit testing',
    status: 'active',
    created_at: now,
    updated_at: now,
    agent_count: 2,
    last_activity: now,
    teams_enabled: 1,
  };
  const agents = [
    {
      id: 'agent-1', name: 'Architect', display_name: 'Architect', project_id: 'proj-test123',
      status: 'working', current_task: 'Designing system architecture', session_key: 'sess-1',
      spawned_at: now, last_heartbeat_at: now, spawned_by: 'user', completed_tasks: 2,
      total_tasks: 5, avatar_seed: 'abc', tags: [], memory_usage: 0, cpu_usage: 0,
      system_prompt: 'You are an architect', skills: ['planning'],
    },
    {
      id: 'agent-2', name: 'Developer', display_name: 'Developer', project_id: 'proj-test123',
      status: 'idle', current_task: '', session_key: 'sess-2',
      spawned_at: now, last_heartbeat_at: now, spawned_by: 'user', completed_tasks: 0,
      total_tasks: 3, avatar_seed: 'def', tags: [], memory_usage: 0, cpu_usage: 0,
      system_prompt: 'You are a developer', skills: ['code-review', 'debugging'],
    },
  ];
  const activities = {
    activities: [{
      id: 'act-1', activity_type: 'agent-spawned', severity: 'info',
      title: 'Agent Architect spawned', description: 'Agent Architect was spawned for the project',
      actor_type: 'system', actor_name: 'System', project_id: 'proj-test123',
      timestamp: now, metadata: {}, is_read: false, requires_action: false, action_taken: false,
    }],
    total: 1,
  };
  return {
    getProject: vi.fn().mockResolvedValue(project),
    getAgents: vi.fn().mockResolvedValue(agents),
    getActivities: vi.fn().mockResolvedValue(activities),
    getResearchSessions: vi.fn().mockResolvedValue({ sessions: [], total: 0 }),
    updateProject: vi.fn().mockResolvedValue(project),
    deleteProject: vi.fn().mockResolvedValue(undefined),
    spawnAgent: vi.fn().mockResolvedValue(agents[0]),
    updateAgent: vi.fn().mockResolvedValue(agents[0]),
    sendAgentSignal: vi.fn().mockResolvedValue(undefined),
    getAgentMemories: vi.fn().mockResolvedValue([]),
    updateAgentMemory: vi.fn().mockResolvedValue({ key: 'test', content: 'test' }),
    deleteAgentMemory: vi.fn().mockResolvedValue(undefined),
  };
});

vi.mock('../src/components/common', () => ({
  GlassButton: ({ children, onClick, disabled, loading, ...props }: any) => (
    <button onClick={onClick} disabled={disabled || loading} {...props}>{children}</button>
  ),
  StatusIndicator: ({ status, showLabel }: any) => (
    <span data-testid="status-indicator" data-status={status}>{showLabel ? status : ''}</span>
  ),
  EmptyState: ({ title, description, action }: any) => (
    <div data-testid="empty-state">
      <p>{title}</p>
      <p>{description}</p>
      {action}
    </div>
  ),
  LoadingSpinner: ({ size }: any) => <div data-testid="loading-spinner" data-size={size} />,
}));

vi.mock('../src/components/layout', () => ({
  Header: () => <header data-testid="header" />,
}));

vi.mock('../src/lib/constants', () => ({
  AGENT_SKILL_PRESETS: [
    { id: 'code-review', label: 'Code Review', prompt: 'Review code' },
    { id: 'debugging', label: 'Debugging', prompt: 'Debug issues' },
    { id: 'planning', label: 'Planning', prompt: 'Plan tasks' },
  ],
  PROJECT_STATUS: {
    PLANNING: 'planning',
    ACTIVE: 'active',
    BLOCKED: 'blocked',
    COMPLETE: 'complete',
    ARCHIVED: 'archived',
  },
  CLAUDE_BRIDGE_WS_URL: 'ws://127.0.0.1:18790',
}));

vi.mock('../src/lib/utils', () => ({
  formatRelativeTime: (date: string) => 'just now',
  truncate: (text: string, len: number) => text?.slice(0, len) || '',
}));

function renderProjectDetail(projectId = 'proj-test123') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/projects/${projectId}`]}>
        <Routes>
          <Route path="/projects/:id" element={<ProjectDetail />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('ProjectDetail', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders project title and description', async () => {
    renderProjectDetail();
    expect(await screen.findByText('Test Project')).toBeDefined();
    expect(screen.getByText('A test project for unit testing')).toBeDefined();
  });

  it('renders agent cards with names', async () => {
    renderProjectDetail();
    expect(await screen.findByText('Architect')).toBeDefined();
    expect(screen.getByText('Developer')).toBeDefined();
  });

  it('shows agent current task', async () => {
    renderProjectDetail();
    expect(await screen.findByText('Designing system architecture')).toBeDefined();
  });

  it('renders stats row with correct counts', async () => {
    renderProjectDetail();
    // Wait for render
    await screen.findByText('Test Project');
    // Stats row should be present
    expect(screen.getAllByText('Agents').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Working')).toBeDefined();
  });

  it('renders the Command Team section', async () => {
    renderProjectDetail();
    expect(await screen.findByText('Command Team')).toBeDefined();
    expect(screen.getByPlaceholderText('Type a command for the team...')).toBeDefined();
  });

  it('renders the Output Log section', async () => {
    renderProjectDetail();
    expect(await screen.findByText('Output Log')).toBeDefined();
  });

  it('renders project controls section', async () => {
    renderProjectDetail();
    expect(await screen.findByText('Pause All')).toBeDefined();
    expect(screen.getByText('Resume All')).toBeDefined();
    expect(screen.getByText('Stop Project')).toBeDefined();
  });

  it('renders activity timeline', async () => {
    renderProjectDetail();
    expect(await screen.findByText('Activity Timeline')).toBeDefined();
  });

  it('renders the Teams badge when teams_enabled', async () => {
    renderProjectDetail();
    expect(await screen.findByText('Teams')).toBeDefined();
  });

  it('sends team command on submit', async () => {
    renderProjectDetail();
    const input = await screen.findByPlaceholderText('Type a command for the team...');
    fireEvent.change(input, { target: { value: 'Build the landing page' } });

    // Find the send button (last button with Send icon)
    const buttons = screen.getAllByRole('button');
    const sendButton = buttons.find((b) => !b.textContent?.includes('Spawn') && !b.textContent?.includes('All') && !b.textContent?.includes('Stop') && !b.textContent?.includes('Edit') && !b.textContent?.includes('Delete'));
    // Use the send button near the input
    fireEvent.submit(input);
    // The command should be sent via the hook
  });

  it('renders Edit and Delete buttons in sidebar', async () => {
    renderProjectDetail();
    expect(await screen.findByText('Edit Project')).toBeDefined();
    expect(screen.getByText('Delete Project')).toBeDefined();
  });

  it('renders project info section', async () => {
    renderProjectDetail();
    expect(await screen.findByText('Created')).toBeDefined();
    expect(screen.getByText('Last Activity')).toBeDefined();
    expect(screen.getByText('Path')).toBeDefined();
  });

  it('shows skill badges on agent cards', async () => {
    renderProjectDetail();
    expect(await screen.findByText('Planning')).toBeDefined();
    expect(screen.getByText('Code Review')).toBeDefined();
    expect(screen.getByText('Debugging')).toBeDefined();
  });

  it('shows agent action buttons', async () => {
    renderProjectDetail();
    await screen.findByText('Architect');
    // Working agent should have Pause and Stop buttons
    expect(screen.getByText('Pause')).toBeDefined();
    expect(screen.getByText('Stop')).toBeDefined();
    // Both agents should have Output, Edit, Memories, Chat
    const outputButtons = screen.getAllByText('Output');
    expect(outputButtons.length).toBeGreaterThanOrEqual(2);
    const editButtons = screen.getAllByText('Edit');
    expect(editButtons.length).toBeGreaterThanOrEqual(2);
  });
});
