export interface MaestroSession {
  id: string;
  name: string;
  toolType: string; // 'claude-code' | 'codex' | 'opencode' | 'factory-droid' | 'terminal'
  state: string; // 'idle' | 'thinking' | 'error' | 'connecting'
  inputMode: string; // 'ai' | 'terminal'
  cwd: string;
  groupId: string | null;
  groupName: string | null;
  groupEmoji: string | null;
  usageStats: MaestroUsageStats | null;
  activeTabId: string | null;
  aiTabs: MaestroTab[];
  bookmarked: boolean;
  parentSessionId: string | null;
  worktreeBranch: string | null;
}

export interface MaestroTab {
  id: string;
  name: string | null;
  starred: boolean;
  state: string;
  usageStats: MaestroUsageStats | null;
  createdAt?: number;
}

export interface MaestroUsageStats {
  totalTokens?: number;
  totalCost?: number;
  inputTokens?: number;
  outputTokens?: number;
}

export interface MaestroSessionDetail {
  id: string;
  name: string;
  toolType: string;
  state: string;
  inputMode: string;
  cwd: string;
  aiLogs: MaestroLog[];
  shellLogs: MaestroLog[];
  usageStats: MaestroUsageStats | null;
  agentSessionId: string | null;
  isGitRepo: boolean;
  activeTabId: string | null;
}

export interface MaestroLog {
  text: string;
  source: string; // 'stdout' | 'stderr' | 'stdin'
  timestamp: number;
}

export interface MaestroHistoryEntry {
  summary: string;
  timestamp: number;
  type: string; // 'AUTO' | 'USER'
  success: boolean;
  elapsedTimeMs: number;
  contextUsage?: number;
}

export interface MaestroSettings {
  activeThemeId: string;
  webAuthEnabled: boolean;
  persistentWebLink: boolean;
  defaultShell: string;
  llmProvider: string;
  llmModel: string;
}

export interface MaestroStats {
  queryEvents: { total: number; totalDuration: number };
  byAgentType: Array<{ agentType: string; count: number; duration: number }>;
  autoRun: { total: number; completed: number; totalTasks: number };
  sessionLifecycle: { total: number; avgDuration: number };
}

export interface MaestroStatus {
  running: boolean;
  webServerUrl: string | null;
  sessionCount: number;
  settings: MaestroSettings | null;
}
