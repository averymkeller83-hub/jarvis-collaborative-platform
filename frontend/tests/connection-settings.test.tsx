import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ConnectionSettings } from '../src/pages/maestro/components/connection-settings';
import type { MaestroStatus } from '../src/types/maestro';

// Mock framer-motion to avoid animation issues in tests
vi.mock('framer-motion', () => ({
  motion: {
    div: ({ children, ...props }: any) => <div {...props}>{children}</div>,
  },
  AnimatePresence: ({ children }: any) => <>{children}</>,
}));

// Mock maestro-api
const mockGetMaestroStatus = vi.fn();
vi.mock('../src/lib/maestro-api', () => ({
  getMaestroStatus: (...args: any[]) => mockGetMaestroStatus(...args),
}));

// Mock GlassPanel
vi.mock('../src/components/common', () => ({
  GlassPanel: ({ children, className }: any) => (
    <div data-testid="glass-panel" className={className}>{children}</div>
  ),
}));

const connectedStatus: MaestroStatus = {
  running: true,
  webServerUrl: 'http://localhost:18800',
  sessionCount: 3,
  settings: null,
};

const offlineStatus: MaestroStatus = {
  running: false,
  webServerUrl: null,
  sessionCount: 0,
  settings: null,
};

describe('ConnectionSettings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders collapsed by default with toggle button', () => {
    render(<ConnectionSettings status={connectedStatus} />);
    expect(screen.getByText('Connection Settings')).toBeDefined();
    // Details should not be visible initially
    expect(screen.queryByText('Bridge URL')).toBeNull();
  });

  it('expands to show connection details on click', () => {
    render(<ConnectionSettings status={connectedStatus} />);
    fireEvent.click(screen.getByText('Connection Settings'));
    expect(screen.getByText('Bridge URL')).toBeDefined();
    expect(screen.getByText('Maestro Web Server')).toBeDefined();
    expect(screen.getByText('Data Directory')).toBeDefined();
  });

  it('shows web server URL when connected', () => {
    render(<ConnectionSettings status={connectedStatus} />);
    fireEvent.click(screen.getByText('Connection Settings'));
    expect(screen.getByText('http://localhost:18800')).toBeDefined();
  });

  it('shows "Not found" when web server URL is null', () => {
    render(<ConnectionSettings status={offlineStatus} />);
    fireEvent.click(screen.getByText('Connection Settings'));
    expect(screen.getByText('Not found')).toBeDefined();
  });

  it('shows Maestro not running message when bridge is online but Maestro is off', () => {
    render(<ConnectionSettings status={offlineStatus} />);
    fireEvent.click(screen.getByText('Connection Settings'));
    expect(screen.getByText(/Maestro doesn't appear to be running/)).toBeDefined();
  });

  it('shows bridge offline message when status is undefined', () => {
    render(<ConnectionSettings status={undefined} />);
    fireEvent.click(screen.getByText('Connection Settings'));
    expect(screen.getByText('Bridge server is offline')).toBeDefined();
  });

  it('test connection button shows success result', async () => {
    mockGetMaestroStatus.mockResolvedValue({
      running: true,
      sessionCount: 2,
    });

    render(<ConnectionSettings status={connectedStatus} />);
    fireEvent.click(screen.getByText('Connection Settings'));
    fireEvent.click(screen.getByText('Test Connection'));

    await waitFor(() => {
      expect(screen.getByText(/Connected — 2 sessions active/)).toBeDefined();
    });
  });

  it('test connection button shows failure when bridge unreachable', async () => {
    mockGetMaestroStatus.mockRejectedValue(new Error('fetch failed'));

    render(<ConnectionSettings status={connectedStatus} />);
    fireEvent.click(screen.getByText('Connection Settings'));
    fireEvent.click(screen.getByText('Test Connection'));

    await waitFor(() => {
      expect(screen.getByText('Cannot reach bridge server')).toBeDefined();
    });
  });

  it('test connection shows partial failure when Maestro not running', async () => {
    mockGetMaestroStatus.mockResolvedValue({
      running: false,
      sessionCount: 0,
    });

    render(<ConnectionSettings status={connectedStatus} />);
    fireEvent.click(screen.getByText('Connection Settings'));
    fireEvent.click(screen.getByText('Test Connection'));

    await waitFor(() => {
      expect(screen.getByText('Bridge reachable but Maestro is not running')).toBeDefined();
    });
  });
});
