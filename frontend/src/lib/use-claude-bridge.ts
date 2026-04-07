import { useCallback, useEffect, useRef, useState } from 'react';
import { CLAUDE_BRIDGE_WS_URL } from './constants';

type Status = 'disconnected' | 'connecting' | 'connected';

export interface SwarmAgent {
  id?: string;
  name: string;
  role: string;
  type?: string;
  status: string;
  current_task?: string;
  progress?: number;
}

export interface SwarmInitResult {
  success: boolean;
  session_id?: string;
  topology?: string;
  max_agents?: number;
  agent_count?: number;
  agents?: SwarmAgent[];
  task?: string | null;
  error?: string;
  timestamp: string;
}

export interface SwarmStatusUpdate {
  session_id: string | null;
  active: boolean;
  agents: SwarmAgent[];
  topology?: string | null;
  timestamp: string;
}

export interface SwarmAgentUpdate {
  agent: SwarmAgent;
  previous_status: string | null;
  timestamp: string;
}

export interface SwarmOutput {
  stream: 'stdout' | 'stderr';
  data: string;
  session_id?: string | null;
  timestamp: string;
}

export interface DeployPipelineStep {
  step: number;
  label: string;
  status: 'pending' | 'active' | 'done' | 'error';
  message?: string;
}

export interface DeployPipelineState {
  active: boolean;
  steps: DeployPipelineStep[];
  currentStep: number;
  error: string | null;
  errorStep: number | null;
  projectId: string | null;
  agentIds: string[];
  swarmSessionId: string | null;
  researchId: string | null;
  roles: string[];
  complete: boolean;
}

const DEPLOY_STEP_LABELS = [
  'Fetching research...',
  'Creating project...',
  'Planning agent team...',
  'Spawning agents...',
  'Initializing swarm...',
  'Deploy complete!',
];

function initialDeployState(): DeployPipelineState {
  return {
    active: false,
    steps: DEPLOY_STEP_LABELS.map((label, i) => ({
      step: i + 1,
      label,
      status: 'pending' as const,
    })),
    currentStep: 0,
    error: null,
    errorStep: null,
    projectId: null,
    agentIds: [],
    swarmSessionId: null,
    researchId: null,
    roles: [],
    complete: false,
  };
}

export interface TeamCommandResult {
  success: boolean;
  projectId?: string;
  agentCount?: number;
  command?: string;
  message?: string;
}

export interface TelegramNotification {
  from?: string;
  text: string;
  chat_id: string;
  timestamp: string;
}

// ─── Desktop Automation Types ─────────────────────────────────────────

export type AutomationActionStatus = 'pending' | 'executing' | 'done' | 'failed' | 'confirmation_required';

export interface AutomationEvent {
  id: string;
  action: string;
  params: Record<string, unknown>;
  status: AutomationActionStatus;
  result?: { success: boolean; result?: unknown; error?: string };
  confirmationId?: string;
  command?: string;
  timestamp: string;
}

export interface AutomationConfirmation {
  confirmationId: string;
  action: string;
  command: string;
  params: Record<string, unknown>;
  timestamp: string;
}

export interface UseClaudeBridgeReturn {
  isAvailable: boolean;
  status: Status;
  sendMessage: (conversationId: string, message: string, systemPrompt?: string, teamsEnabled?: boolean, agentId?: string, rufloEnabled?: boolean) => void;
  sendSwarmCommand: (type: string, params?: Record<string, unknown>) => void;
  streamingText: string;
  isStreaming: boolean;
  error: string | null;
  retry: () => void;
  swarmStatus: Record<string, unknown> | null;
  swarmLogs: string[];
  clearSwarmLogs: () => void;
  swarmInitializing: boolean;
  swarmStopping: boolean;
  deploying: boolean;
  deployLogs: string[];
  startDeploy: () => void;
  clearDeployLogs: () => void;
  memoryContext: string | null;
  memorySaved: { key: string; value: string } | null;
  /** New protocol: latest swarm init result */
  swarmInitResult: SwarmInitResult | null;
  /** New protocol: latest swarm_status_update (fires every 10s) */
  swarmStatusUpdate: SwarmStatusUpdate | null;
  /** New protocol: per-agent status change events */
  swarmAgentUpdates: SwarmAgentUpdate[];
  /** New protocol: live stdout/stderr output from ruflo process */
  swarmOutputLog: SwarmOutput[];
  /** New protocol: swarm stopped event */
  swarmStopped: boolean;
  clearSwarmOutputLog: () => void;
  /** Deploy pipeline state */
  deployPipeline: DeployPipelineState;
  sendResearchDeploy: (researchId: string) => void;
  resetDeployPipeline: () => void;
  /** Team command */
  sendTeamCommand: (projectId: string, command: string, agentIds?: string[]) => void;
  teamCommandResult: TeamCommandResult | null;
  teamCommandSending: boolean;
  /** OpenClaw gateway connection status */
  openClawConnected: boolean;
  /** Latest Telegram notification from OpenClaw bridge */
  telegramNotifications: TelegramNotification[];
  clearTelegramNotifications: () => void;
  /** Desktop automation events */
  automationEvents: AutomationEvent[];
  automationPendingConfirmation: AutomationConfirmation | null;
  sendDesktopAction: (action: string, params: Record<string, unknown>) => void;
  sendConfirmationResponse: (confirmationId: string, approved: boolean) => void;
  clearAutomationEvents: () => void;
}

export function useClaudeBridge(): UseClaudeBridgeReturn {
  const [status, setStatus] = useState<Status>('disconnected');
  const [streamingText, setStreamingText] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [swarmStatus, setSwarmStatus] = useState<Record<string, unknown> | null>(null);
  const [swarmLogs, setSwarmLogs] = useState<string[]>([]);
  const [swarmInitializing, setSwarmInitializing] = useState(false);
  const [swarmStopping, setSwarmStopping] = useState(false);
  const [deploying, setDeploying] = useState(false);
  const [deployLogs, setDeployLogs] = useState<string[]>([]);
  const [memoryContext, setMemoryContext] = useState<string | null>(null);
  const [memorySaved, setMemorySaved] = useState<{ key: string; value: string } | null>(null);
  // New swarm monitoring protocol state
  const [swarmInitResult, setSwarmInitResult] = useState<SwarmInitResult | null>(null);
  const [swarmStatusUpdate, setSwarmStatusUpdate] = useState<SwarmStatusUpdate | null>(null);
  const [swarmAgentUpdates, setSwarmAgentUpdates] = useState<SwarmAgentUpdate[]>([]);
  const [swarmOutputLog, setSwarmOutputLog] = useState<SwarmOutput[]>([]);
  const [swarmStopped, setSwarmStopped] = useState(false);
  // Deploy pipeline state
  const [deployPipeline, setDeployPipeline] = useState<DeployPipelineState>(initialDeployState());
  // Team command state
  const [teamCommandResult, setTeamCommandResult] = useState<TeamCommandResult | null>(null);
  const [teamCommandSending, setTeamCommandSending] = useState(false);
  const [openClawConnected, setOpenClawConnected] = useState(false);
  const [telegramNotifications, setTelegramNotifications] = useState<TelegramNotification[]>([]);
  // Desktop automation state
  const [automationEvents, setAutomationEvents] = useState<AutomationEvent[]>([]);
  const [automationPendingConfirmation, setAutomationPendingConfirmation] = useState<AutomationConfirmation | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const streamingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Safety: reset streaming state if no activity for 30s
  const resetStreamingTimeout = useCallback(() => {
    if (streamingTimeoutRef.current) clearTimeout(streamingTimeoutRef.current);
    streamingTimeoutRef.current = setTimeout(() => {
      setIsStreaming(false);
    }, 30000);
  }, []);

  const clearStreamingTimeout = useCallback(() => {
    if (streamingTimeoutRef.current) {
      clearTimeout(streamingTimeoutRef.current);
      streamingTimeoutRef.current = null;
    }
  }, []);

  const cleanup = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.onopen = null;
      wsRef.current.onmessage = null;
      wsRef.current.onclose = null;
      wsRef.current.onerror = null;
      wsRef.current.close();
      wsRef.current = null;
    }
  }, []);

  const connect = useCallback(() => {
    // Bridge only works locally — skip connection in production
    if (!import.meta.env.DEV && CLAUDE_BRIDGE_WS_URL.includes('127.0.0.1')) {
      setStatus('disconnected');
      return;
    }

    cleanup();
    setStatus('connecting');
    setError(null);

    let ws: WebSocket;
    try {
      ws = new WebSocket(CLAUDE_BRIDGE_WS_URL);
    } catch {
      setStatus('disconnected');
      return;
    }
    wsRef.current = ws;

    ws.onopen = () => {
      // Wait for { type: "connected" } from bridge
    };

    ws.onmessage = (ev) => {
      let data: any;
      try {
        data = JSON.parse(ev.data);
      } catch {
        return;
      }

      if (data.type === 'connected') {
        setStatus('connected');
        return;
      }

      if (data.type === 'content_delta' && data.text) {
        setStreamingText((prev) => prev + data.text);
        resetStreamingTimeout(); // Reset safety timeout on each chunk
        return;
      }

      if (data.type === 'content_replace' && data.text !== undefined) {
        setStreamingText(data.text);
        return;
      }

      if (data.type === 'message_stop') {
        setIsStreaming(false);
        clearStreamingTimeout();
        return;
      }

      if (data.type === 'swarm.status') {
        setSwarmStatus(data);
        return;
      }

      if (data.type === 'swarm.init.done') {
        setSwarmInitializing(false);
        // Auto-request fresh status after init completes
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'swarm.status' }));
        }
        return;
      }

      if (data.type === 'swarm.stop.done') {
        setSwarmStopping(false);
        // Auto-request fresh status after stop completes
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'swarm.status' }));
        }
        return;
      }

      if (data.type === 'deploy.output') {
        if (data.data) {
          setDeployLogs((prev) => [...prev, data.data]);
        }
        return;
      }

      if (data.type === 'deploy.done') {
        setDeploying(false);
        return;
      }

      if (data.type === 'swarm.init.output' || data.type === 'swarm.stop.output' || data.type === 'swarm.log' || data.type === 'swarm.init.all.output') {
        const logLine = data.data || data.text;
        if (logLine) {
          setSwarmLogs((prev) => [...prev, logLine]);
        }
        return;
      }

      if (data.type === 'swarm.init.all.done') {
        // Multi-project swarm launch complete
        return;
      }

      // ─── New Swarm Monitoring Protocol ─────────────────────────────
      if (data.type === 'swarm_init_result') {
        setSwarmInitResult(data as SwarmInitResult);
        setSwarmStopped(false);
        // Also update legacy swarm status with agent data if available
        if (data.success && data.agents) {
          setSwarmStatus({ active: true, agents: data.agents, topology: data.topology });
        }
        return;
      }

      if (data.type === 'swarm_status_update') {
        setSwarmStatusUpdate(data as SwarmStatusUpdate);
        // Keep legacy swarmStatus in sync
        setSwarmStatus({ active: data.active, agents: data.agents, topology: data.topology });
        return;
      }

      if (data.type === 'swarm_agent_update') {
        setSwarmAgentUpdates((prev) => [...prev.slice(-99), data as SwarmAgentUpdate]);
        return;
      }

      if (data.type === 'swarm_output') {
        setSwarmOutputLog((prev) => [...prev.slice(-499), data as SwarmOutput]);
        // Also feed into legacy swarm logs for backward compat
        if (data.data) {
          setSwarmLogs((prev) => [...prev, data.data]);
        }
        return;
      }

      if (data.type === 'swarm_stopped') {
        setSwarmStopped(true);
        setSwarmStatusUpdate(null);
        setSwarmInitResult(null);
        // Clear legacy swarm status
        setSwarmStatus({ active: false, agents: [] });
        return;
      }

      // ─── Deploy Pipeline Events ──────────────────────────────────
      if (data.type === 'deploy_started') {
        setDeployPipeline((prev) => {
          const steps = prev.steps.map((s) =>
            s.step <= data.step ? { ...s, status: data.done ? 'done' as const : 'active' as const, message: data.message } : s
          );
          return { ...prev, active: true, steps, currentStep: data.step };
        });
        return;
      }

      if (data.type === 'deploy_team_planned') {
        setDeployPipeline((prev) => {
          const steps = prev.steps.map((s) => {
            if (s.step < data.step) return { ...s, status: 'done' as const };
            if (s.step === data.step) return { ...s, status: data.done ? 'done' as const : 'active' as const, message: data.message };
            return s;
          });
          return {
            ...prev,
            steps,
            currentStep: data.step,
            projectId: data.projectId || prev.projectId,
            roles: data.roles || prev.roles,
          };
        });
        return;
      }

      if (data.type === 'deploy_agents_spawned') {
        setDeployPipeline((prev) => {
          const steps = prev.steps.map((s) => {
            if (s.step < data.step) return { ...s, status: 'done' as const };
            if (s.step === data.step) return { ...s, status: data.done ? 'done' as const : 'active' as const, message: data.message };
            return s;
          });
          return {
            ...prev,
            steps,
            currentStep: data.step,
            agentIds: data.agentIds || prev.agentIds,
          };
        });
        return;
      }

      if (data.type === 'deploy_swarm_started') {
        setDeployPipeline((prev) => {
          const steps = prev.steps.map((s) => {
            if (s.step < data.step) return { ...s, status: 'done' as const };
            if (s.step === data.step) return { ...s, status: data.done ? 'done' as const : 'active' as const, message: data.message };
            return s;
          });
          return {
            ...prev,
            steps,
            currentStep: data.step,
            swarmSessionId: data.swarmSessionId || prev.swarmSessionId,
          };
        });
        return;
      }

      if (data.type === 'deploy_complete') {
        setDeployPipeline((prev) => {
          const steps = prev.steps.map((s) => ({ ...s, status: 'done' as const }));
          return {
            ...prev,
            steps,
            currentStep: data.step,
            complete: true,
            projectId: data.projectId || prev.projectId,
            agentIds: data.agentIds || prev.agentIds,
            swarmSessionId: data.swarmSessionId || prev.swarmSessionId,
            researchId: data.researchId || prev.researchId,
          };
        });
        return;
      }

      if (data.type === 'deploy_error') {
        setDeployPipeline((prev) => {
          const steps = prev.steps.map((s) => {
            if (s.step < data.step) return s; // keep done states
            if (s.step === data.step) return { ...s, status: 'error' as const, message: data.message };
            return s;
          });
          return {
            ...prev,
            steps,
            currentStep: data.step,
            error: data.message,
            errorStep: data.step,
          };
        });
        return;
      }

      // ─── Team Command Events ──────────────────────────────────────
      if (data.type === 'team.command.started') {
        setTeamCommandSending(true);
        return;
      }

      if (data.type === 'team.command.result') {
        setTeamCommandSending(false);
        setTeamCommandResult(data as TeamCommandResult);
        return;
      }

      if (data.type === 'team.command.error') {
        setTeamCommandSending(false);
        setTeamCommandResult({ success: false, message: data.message });
        return;
      }

      // ─── OpenClaw / Telegram Events ─────────────────────────────────
      if (data.type === 'openclaw_status') {
        setOpenClawConnected(!!data.connected);
        return;
      }

      if (data.type === 'telegram_message') {
        setTelegramNotifications((prev) => [
          ...prev.slice(-19),
          {
            from: data.from,
            text: data.text,
            chat_id: data.chat_id,
            timestamp: data.timestamp,
          },
        ]);
        return;
      }

      // ─── Desktop Automation Events ──────────────────────────────────
      if (data.type === 'automation_started') {
        const event: AutomationEvent = {
          id: `auto-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          action: data.action,
          params: data.params || {},
          status: 'executing',
          timestamp: data.timestamp || new Date().toISOString(),
        };
        setAutomationEvents((prev) => [...prev.slice(-49), event]);
        return;
      }

      if (data.type === 'confirmation_required') {
        const confirmation: AutomationConfirmation = {
          confirmationId: data.confirmationId,
          action: data.action,
          command: data.command,
          params: data.params || {},
          timestamp: data.timestamp || new Date().toISOString(),
        };
        setAutomationPendingConfirmation(confirmation);
        const event: AutomationEvent = {
          id: `auto-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          action: data.action,
          params: data.params || {},
          status: 'confirmation_required',
          confirmationId: data.confirmationId,
          command: data.command,
          timestamp: data.timestamp || new Date().toISOString(),
        };
        setAutomationEvents((prev) => [...prev.slice(-49), event]);
        return;
      }

      if (data.type === 'automation_result') {
        setAutomationEvents((prev) => {
          // Try to update an existing executing event for this action
          const idx = [...prev].reverse().findIndex(
            (e) => e.action === data.action && (e.status === 'executing' || e.status === 'confirmation_required'),
          );
          if (idx !== -1) {
            const realIdx = prev.length - 1 - idx;
            const updated = [...prev];
            updated[realIdx] = {
              ...updated[realIdx],
              status: data.result?.success ? 'done' : 'failed',
              result: data.result,
            };
            return updated;
          }
          // If no matching event, add a new one
          return [
            ...prev.slice(-49),
            {
              id: `auto-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              action: data.action,
              params: data.params || {},
              status: data.result?.success ? 'done' as const : 'failed' as const,
              result: data.result,
              timestamp: data.timestamp || new Date().toISOString(),
            },
          ];
        });
        // Clear pending confirmation if this was a confirmed action
        if (data.confirmed) {
          setAutomationPendingConfirmation(null);
        }
        return;
      }

      if (data.type === 'automation_summary') {
        // Summary is informational — no state update needed
        return;
      }

      if (data.type === 'memory_context') {
        setMemoryContext(data.context || null);
        return;
      }

      if (data.type === 'memory_saved') {
        setMemorySaved({ key: data.key || '', value: data.value || '' });
        return;
      }

      if (data.type === 'error') {
        setError(data.message || 'Bridge error');
        setIsStreaming(false);
        clearStreamingTimeout();
        return;
      }
    };

    ws.onclose = () => {
      setStatus('disconnected');
      wsRef.current = null;
      // Fast reconnect — 500ms instead of 5s so we don't miss events
      reconnectTimerRef.current = setTimeout(() => {
        connect();
      }, 500);
    };

    ws.onerror = () => {
      // Graceful — bridge just isn't running
      setStatus('disconnected');
      cleanup();
      // Slower retry when bridge is down
      reconnectTimerRef.current = setTimeout(() => {
        connect();
      }, 3000);
    };
  }, [cleanup, resetStreamingTimeout, clearStreamingTimeout]);

  useEffect(() => {
    connect();
    return () => {
      cleanup();
      clearStreamingTimeout();
    };
  }, [connect, cleanup, clearStreamingTimeout]);

  const sendMessage = useCallback(
    (conversationId: string, message: string, systemPrompt?: string, teamsEnabled?: boolean, agentId?: string, rufloEnabled?: boolean) => {
      if (!wsRef.current || status !== 'connected') return;
      setStreamingText('');
      setIsStreaming(true);
      setError(null);
      resetStreamingTimeout(); // Start safety timeout

      // Include auth token so bridge can persist messages
      const token = localStorage.getItem('jarvis_token');

      const payload: Record<string, unknown> = {
        type: 'chat.send',
        conversationId,
        message,
        authToken: token || undefined,
      };
      if (systemPrompt) payload.systemPrompt = systemPrompt;
      if (teamsEnabled) payload.teamsEnabled = true;
      if (agentId) payload.agentId = agentId;
      if (rufloEnabled) payload.rufloEnabled = true;
      wsRef.current.send(JSON.stringify(payload));
    },
    [status, resetStreamingTimeout],
  );

  const sendSwarmCommand = useCallback(
    (type: string, params?: Record<string, unknown>) => {
      if (!wsRef.current || status !== 'connected') return;
      if (type === 'swarm.init') {
        setSwarmInitializing(true);
        setSwarmStopped(false);
        setSwarmInitResult(null);
        setSwarmOutputLog([]);
        setSwarmAgentUpdates([]);
      }
      if (type === 'swarm.stop') setSwarmStopping(true);
      const token = localStorage.getItem('jarvis_token');
      wsRef.current.send(JSON.stringify({ type, ...params, authToken: token || undefined }));
    },
    [status],
  );

  const clearSwarmLogs = useCallback(() => {
    setSwarmLogs([]);
  }, []);

  const startDeploy = useCallback(() => {
    if (!wsRef.current || status !== 'connected') return;
    setDeploying(true);
    setDeployLogs([]);
    wsRef.current.send(JSON.stringify({ type: 'deploy' }));
  }, [status]);

  const clearDeployLogs = useCallback(() => {
    setDeployLogs([]);
  }, []);

  const clearSwarmOutputLog = useCallback(() => {
    setSwarmOutputLog([]);
    setSwarmAgentUpdates([]);
  }, []);

  const sendResearchDeploy = useCallback(
    (researchId: string) => {
      if (!wsRef.current || status !== 'connected') return;
      setDeployPipeline({ ...initialDeployState(), active: true });
      const token = localStorage.getItem('jarvis_token');
      wsRef.current.send(
        JSON.stringify({ type: 'research.deploy', researchId, authToken: token || undefined })
      );
    },
    [status],
  );

  const resetDeployPipeline = useCallback(() => {
    setDeployPipeline(initialDeployState());
  }, []);

  const sendTeamCommand = useCallback(
    (projectId: string, command: string, agentIds?: string[]) => {
      if (!wsRef.current || status !== 'connected') return;
      setTeamCommandSending(true);
      setTeamCommandResult(null);
      const token = localStorage.getItem('jarvis_token');
      wsRef.current.send(
        JSON.stringify({ type: 'team.command', projectId, command, agentIds, authToken: token || undefined })
      );
    },
    [status],
  );

  const clearTelegramNotifications = useCallback(() => {
    setTelegramNotifications([]);
  }, []);

  const sendDesktopAction = useCallback(
    (action: string, params: Record<string, unknown>) => {
      if (!wsRef.current || status !== 'connected') return;
      wsRef.current.send(JSON.stringify({ type: 'desktop_action', action, params }));
    },
    [status],
  );

  const sendConfirmationResponse = useCallback(
    (confirmationId: string, approved: boolean) => {
      if (!wsRef.current || status !== 'connected') return;
      wsRef.current.send(JSON.stringify({ type: 'confirmation_response', confirmationId, approved }));
      setAutomationPendingConfirmation(null);
      // Update the event status
      setAutomationEvents((prev) =>
        prev.map((e) =>
          e.confirmationId === confirmationId
            ? { ...e, status: approved ? 'executing' as const : 'failed' as const }
            : e,
        ),
      );
    },
    [status],
  );

  const clearAutomationEvents = useCallback(() => {
    setAutomationEvents([]);
  }, []);

  const retry = useCallback(() => {
    connect();
  }, [connect]);

  return {
    isAvailable: status === 'connected',
    status,
    sendMessage,
    sendSwarmCommand,
    streamingText,
    isStreaming,
    error,
    retry,
    swarmStatus,
    swarmLogs,
    clearSwarmLogs,
    swarmInitializing,
    swarmStopping,
    deploying,
    deployLogs,
    startDeploy,
    clearDeployLogs,
    memoryContext,
    memorySaved,
    // New swarm monitoring protocol
    swarmInitResult,
    swarmStatusUpdate,
    swarmAgentUpdates,
    swarmOutputLog,
    swarmStopped,
    clearSwarmOutputLog,
    // Deploy pipeline
    deployPipeline,
    sendResearchDeploy,
    resetDeployPipeline,
    // Team command
    sendTeamCommand,
    teamCommandResult,
    teamCommandSending,
    // OpenClaw / Telegram
    openClawConnected,
    telegramNotifications,
    clearTelegramNotifications,
    // Desktop automation
    automationEvents,
    automationPendingConfirmation,
    sendDesktopAction,
    sendConfirmationResponse,
    clearAutomationEvents,
  };
}
