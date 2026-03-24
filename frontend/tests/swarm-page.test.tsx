import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { Swarm } from '../src/pages/swarm/index';

// Mock the Claude bridge hook
const mockSendSwarmCommand = vi.fn();
vi.mock('../src/lib/use-claude-bridge', () => ({
  useClaudeBridge: () => ({
    isAvailable: true,
    status: 'connected',
    swarmStatus: null,
    swarmLogs: [],
    sendSwarmCommand: mockSendSwarmCommand,
    clearSwarmLogs: vi.fn(),
    swarmInitializing: false,
    swarmStopping: false,
    // New swarm monitoring protocol fields
    swarmInitResult: null,
    swarmStatusUpdate: null,
    swarmAgentUpdates: [],
    swarmOutputLog: [],
    swarmStopped: false,
    clearSwarmOutputLog: vi.fn(),
  }),
}));

// Mock the API module
vi.mock('../src/lib/api', () => ({
  getSettings: vi.fn().mockResolvedValue({
    ruflo_enabled: true,
    ruflo_topology: 'hierarchical-mesh',
    ruflo_max_agents: 5,
  }),
  updateSetting: vi.fn().mockResolvedValue(undefined),
  getSwarmSessions: vi.fn().mockResolvedValue([]),
}));

// Mock common components
vi.mock('../src/components/common', () => ({
  GlassPanel: ({ children, ...props }: any) => <div data-testid="glass-panel" {...props}>{children}</div>,
  GlassCard: ({ children, ...props }: any) => <div data-testid="glass-card" {...props}>{children}</div>,
  GlassButton: ({ children, onClick, disabled, ...props }: any) => (
    <button onClick={onClick} disabled={disabled} {...props}>{children}</button>
  ),
  StatusIndicator: ({ status }: any) => <span data-testid="status-indicator" data-status={status} />,
}));

vi.mock('../src/components/layout', () => ({
  Header: () => <header data-testid="header" />,
}));

function renderSwarm() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <Swarm />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Swarm Page', () => {
  beforeEach(() => {
    mockSendSwarmCommand.mockClear();
  });

  it('renders the page title', () => {
    renderSwarm();
    expect(screen.getByText('Swarm Control')).toBeDefined();
  });

  it('renders the topology selector with all 5 topologies', () => {
    renderSwarm();
    const select = screen.getByDisplayValue('hierarchical-mesh') as HTMLSelectElement;
    expect(select).toBeDefined();
    const options = select.querySelectorAll('option');
    const values = Array.from(options).map((o) => o.value);
    expect(values).toEqual(['star', 'mesh', 'hierarchical', 'hierarchical-mesh', 'ring']);
  });

  it('renders the max agents input with max=15', () => {
    renderSwarm();
    const input = screen.getByDisplayValue('5') as HTMLInputElement;
    expect(input.type).toBe('number');
    expect(input.max).toBe('15');
    expect(input.min).toBe('1');
  });

  it('renders the task description textarea', () => {
    renderSwarm();
    const textarea = screen.getByPlaceholderText('Describe what the swarm should work on...');
    expect(textarea).toBeDefined();
    expect(textarea.tagName.toLowerCase()).toBe('textarea');
  });

  it('sends swarm.init with topology, maxAgents, and task on Initialize click', () => {
    renderSwarm();
    // Fill in task description
    const textarea = screen.getByPlaceholderText('Describe what the swarm should work on...');
    fireEvent.change(textarea, { target: { value: 'Test task' } });
    // Click initialize
    const initBtn = screen.getByText('Initialize Swarm');
    fireEvent.click(initBtn);
    expect(mockSendSwarmCommand).toHaveBeenCalledWith('swarm.init', {
      topology: 'hierarchical-mesh',
      maxAgents: 5,
      task: 'Test task',
    });
  });

  it('sends swarm.init with undefined task when textarea is empty', () => {
    renderSwarm();
    const initBtn = screen.getByText('Initialize Swarm');
    fireEvent.click(initBtn);
    expect(mockSendSwarmCommand).toHaveBeenCalledWith('swarm.init', {
      topology: 'hierarchical-mesh',
      maxAgents: 5,
      task: undefined,
    });
  });

  it('sends swarm.stop on Stop Swarm click', () => {
    renderSwarm();
    const stopBtn = screen.getByText('Stop Swarm');
    fireEvent.click(stopBtn);
    expect(mockSendSwarmCommand).toHaveBeenCalledWith('swarm.stop');
  });

  it('shows empty state when no agents', () => {
    renderSwarm();
    expect(screen.getByText('No active swarm agents')).toBeDefined();
  });

  it('shows empty state when no sessions', () => {
    renderSwarm();
    expect(screen.getByText('No swarm sessions yet')).toBeDefined();
  });

  it('shows empty state when no output', () => {
    renderSwarm();
    expect(screen.getByText(/No output yet/)).toBeDefined();
  });
});
