import { useState, useMemo, useRef, useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Wand2,
  Layers,
  Zap,
  Clock,
  Play,
  RefreshCw,
  Bot,
  Terminal,
  Code,
  Cpu,
  FolderOpen,
  GitBranch,
  Bookmark,
  X,
  Send,
  Square,
  AlertCircle,
  CheckCircle2,
  XCircle,
  Loader2,
  Filter,
  ChevronDown,
} from 'lucide-react';
import { GlassPanel, GlassCard } from '@/components/common';
import { Header } from '@/components/layout';
import {
  useMaestroStatus,
  useMaestroSessions,
  useMaestroStats,
  useMaestroSessionDetail,
  useMaestroSessionHistory,
} from '@/hooks/use-maestro';
import type {
  MaestroSession,
  MaestroLog,
  MaestroHistoryEntry,
} from '@/types/maestro';
import { cn } from '@/lib/utils';

// ─── Animation Variants ─────────────────────────────────────────────

const container = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.06 } },
};

const item = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0, transition: { duration: 0.25, ease: [0.16, 1, 0.3, 1] } },
};

// ─── Helpers ─────────────────────────────────────────────────────────

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  if (ms < 3600000) return `${(ms / 60000).toFixed(1)}m`;
  return `${(ms / 3600000).toFixed(1)}h`;
}

function formatHours(ms: number): string {
  return `${(ms / 3600000).toFixed(1)}h`;
}

function getToolTypeIcon(toolType: string) {
  switch (toolType) {
    case 'claude-code': return Bot;
    case 'terminal': return Terminal;
    case 'codex': return Code;
    case 'opencode': return Code;
    case 'factory-droid': return Cpu;
    default: return Bot;
  }
}

function getToolTypeLabel(toolType: string): string {
  switch (toolType) {
    case 'claude-code': return 'Claude Code';
    case 'codex': return 'Codex';
    case 'opencode': return 'OpenCode';
    case 'factory-droid': return 'Factory Droid';
    case 'terminal': return 'Terminal';
    default: return toolType;
  }
}

const toolTypeColors: Record<string, string> = {
  'claude-code': 'text-blue-400 bg-blue-500/15',
  codex: 'text-emerald-400 bg-emerald-500/15',
  opencode: 'text-purple-400 bg-purple-500/15',
  'factory-droid': 'text-orange-400 bg-orange-500/15',
  terminal: 'text-white/60 bg-white/10',
};

const stateConfig: Record<string, { color: string; label: string; pulse?: boolean }> = {
  idle: { color: 'bg-emerald-500', label: 'Idle' },
  thinking: { color: 'bg-yellow-500', label: 'Thinking', pulse: true },
  error: { color: 'bg-red-500', label: 'Error' },
  connecting: { color: 'bg-blue-500', label: 'Connecting', pulse: true },
};

function getStateSortOrder(state: string): number {
  switch (state) {
    case 'thinking': return 0;
    case 'connecting': return 1;
    case 'error': return 2;
    case 'idle': return 3;
    default: return 4;
  }
}

// ─── Log Source Colors ───────────────────────────────────────────────

function getLogColor(source: string): string {
  switch (source) {
    case 'stdout': return 'text-white/90';
    case 'stderr': return 'text-red-400';
    case 'stdin': return 'text-blue-400';
    default: return 'text-white/50';
  }
}

// ─── Session Detail Panel ────────────────────────────────────────────

function SessionDetailPanel({ sessionId, onClose }: { sessionId: string; onClose: () => void }) {
  const { data: detail, isLoading: detailLoading, error: detailError } = useMaestroSessionDetail(sessionId);
  const { data: history, isLoading: historyLoading } = useMaestroSessionHistory(sessionId);
  const [activeTab, setActiveTab] = useState<'logs' | 'history' | 'info'>('logs');
  const logsEndRef = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();

  useEffect(() => {
    if (activeTab === 'logs' && logsEndRef.current) {
      logsEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [detail?.aiLogs, activeTab]);

  const tabs = [
    { key: 'logs' as const, label: 'Logs' },
    { key: 'history' as const, label: 'History' },
    { key: 'info' as const, label: 'Info' },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 20 }}
      transition={{ duration: 0.2 }}
      className="flex flex-col h-full"
    >
      <GlassPanel padding="none" className="flex-1 flex flex-col min-h-0">
        {/* Panel Header */}
        <div className="p-4 border-b border-white/[0.06] flex items-center justify-between">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-white truncate">
              {detail?.name || 'Loading...'}
            </h3>
            {detail && (
              <span className={cn('text-[10px] px-1.5 py-0.5 rounded-md font-medium mt-1 inline-block', toolTypeColors[detail.toolType] || 'text-white/50 bg-white/10')}>
                {getToolTypeLabel(detail.toolType)}
              </span>
            )}
          </div>
          <button onClick={onClose} className="p-1.5 rounded-md hover:bg-white/[0.08] text-white/40 hover:text-white/70 transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-white/[0.06]">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={cn(
                'px-4 py-2.5 text-xs font-medium transition-colors relative',
                activeTab === tab.key ? 'text-blue-400' : 'text-white/40 hover:text-white/60'
              )}
            >
              {tab.label}
              {activeTab === tab.key && (
                <motion.div
                  layoutId="detail-tab-indicator"
                  className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-500"
                />
              )}
            </button>
          ))}
        </div>

        {/* Tab Content */}
        <div className="flex-1 overflow-auto min-h-0">
          {detailLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="w-5 h-5 text-white/30 animate-spin" />
            </div>
          ) : detailError ? (
            <div className="flex flex-col items-center justify-center py-12 px-4">
              <AlertCircle className="w-8 h-8 text-red-400/50 mb-2" />
              <p className="text-sm text-white/50 mb-3">Failed to load session details</p>
              <button
                onClick={() => queryClient.invalidateQueries({ queryKey: ['maestro', 'session', sessionId] })}
                className="text-xs text-blue-400 hover:text-blue-300 transition-colors"
              >
                Retry
              </button>
            </div>
          ) : (
            <>
              {/* Logs Tab */}
              {activeTab === 'logs' && detail && (
                <div className="p-3 space-y-0.5 font-mono text-xs">
                  {detail.aiLogs.length === 0 ? (
                    <p className="text-white/30 text-center py-8">No logs yet</p>
                  ) : (
                    detail.aiLogs.map((log: MaestroLog, i: number) => (
                      <div key={i} className={cn('py-0.5 whitespace-pre-wrap break-all', getLogColor(log.source))}>
                        {log.text}
                      </div>
                    ))
                  )}
                  <div ref={logsEndRef} />
                </div>
              )}

              {/* History Tab */}
              {activeTab === 'history' && (
                <div className="p-3 space-y-2">
                  {historyLoading ? (
                    <div className="flex items-center justify-center py-8">
                      <Loader2 className="w-4 h-4 text-white/30 animate-spin" />
                    </div>
                  ) : !history || history.length === 0 ? (
                    <p className="text-white/30 text-center text-xs py-8">No history entries</p>
                  ) : (
                    history.map((entry: MaestroHistoryEntry, i: number) => (
                      <div key={i} className="p-3 rounded-lg bg-white/[0.04] border border-white/[0.06]">
                        <div className="flex items-start justify-between gap-2 mb-1">
                          <p className="text-xs text-white/80 flex-1">{entry.summary}</p>
                          {entry.success ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5 text-red-400 flex-shrink-0" />
                          )}
                        </div>
                        <div className="flex items-center gap-3 text-[10px] text-white/30">
                          <span>{new Date(entry.timestamp).toLocaleTimeString()}</span>
                          <span>{formatDuration(entry.elapsedTimeMs)}</span>
                          <span className={cn('px-1.5 py-0.5 rounded', entry.type === 'AUTO' ? 'bg-purple-500/15 text-purple-400' : 'bg-blue-500/15 text-blue-400')}>
                            {entry.type}
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* Info Tab */}
              {activeTab === 'info' && detail && (
                <div className="p-4 space-y-3">
                  <InfoRow label="Name" value={detail.name} />
                  <InfoRow label="Agent Type" value={getToolTypeLabel(detail.toolType)} />
                  <InfoRow label="State" value={detail.state} />
                  <InfoRow label="Input Mode" value={detail.inputMode} />
                  <InfoRow label="Working Directory" value={detail.cwd} mono />
                  <InfoRow label="Git Repository" value={detail.isGitRepo ? 'Yes' : 'No'} />
                  {detail.usageStats && (
                    <>
                      {detail.usageStats.totalTokens != null && (
                        <InfoRow label="Tokens" value={detail.usageStats.totalTokens.toLocaleString()} />
                      )}
                      {detail.usageStats.totalCost != null && (
                        <InfoRow label="Cost" value={`$${detail.usageStats.totalCost.toFixed(4)}`} />
                      )}
                    </>
                  )}

                  {/* Placeholder action buttons for Phase 04 */}
                  <div className="pt-3 border-t border-white/[0.06] space-y-2">
                    <button disabled className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-blue-500/10 text-blue-400/50 text-xs cursor-not-allowed">
                      <Send className="w-3.5 h-3.5" /> Send Command
                    </button>
                    <button disabled className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-red-500/10 text-red-400/50 text-xs cursor-not-allowed">
                      <Square className="w-3.5 h-3.5" /> Interrupt
                    </button>
                    <button disabled className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-white/[0.06] text-white/30 text-xs cursor-not-allowed">
                      <Wand2 className="w-3.5 h-3.5" /> View in Maestro
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </GlassPanel>
    </motion.div>
  );
}

function InfoRow({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <span className="text-xs text-white/40 flex-shrink-0">{label}</span>
      <span className={cn('text-xs text-white/80 text-right truncate', mono && 'font-mono')}>{value}</span>
    </div>
  );
}

// ─── Session Card ────────────────────────────────────────────────────

function SessionCard({
  session,
  isSelected,
  onClick,
}: {
  session: MaestroSession;
  isSelected: boolean;
  onClick: () => void;
}) {
  const Icon = getToolTypeIcon(session.toolType);
  const state = stateConfig[session.state] || { color: 'bg-white/20', label: session.state };

  return (
    <motion.div
      layout
      whileHover={{ scale: 1.005 }}
      onClick={onClick}
      className={cn(
        'p-4 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] transition-colors border cursor-pointer',
        isSelected ? 'border-blue-500/30 bg-blue-500/[0.04]' : 'border-white/[0.06]'
      )}
    >
      <div className="flex items-start gap-3">
        {/* Agent Icon */}
        <div className={cn('p-2 rounded-lg flex-shrink-0', toolTypeColors[session.toolType] || 'bg-white/10 text-white/50')}>
          <Icon className="w-4 h-4" />
        </div>

        <div className="flex-1 min-w-0">
          {/* Name + Bookmark */}
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-medium text-white/95 truncate">{session.name}</h3>
            {session.bookmarked && <Bookmark className="w-3 h-3 text-yellow-400 flex-shrink-0 fill-yellow-400" />}
          </div>

          {/* CWD */}
          {session.cwd && (
            <div className="flex items-center gap-1.5 text-xs text-white/40 mt-0.5">
              <FolderOpen className="w-3 h-3 flex-shrink-0" />
              <span className="truncate">{session.cwd.replace(/^\/Users\/[^/]+/, '~')}</span>
            </div>
          )}

          {/* Badges Row */}
          <div className="flex flex-wrap items-center gap-2 mt-2">
            {/* State Badge */}
            <span className="flex items-center gap-1.5">
              <div className={cn('w-2 h-2 rounded-full', state.color, state.pulse && 'animate-pulse')} />
              <span className="text-[10px] text-white/50">{state.label}</span>
            </span>

            {/* Agent Type */}
            <span className={cn('text-[10px] px-1.5 py-0.5 rounded-md font-medium', toolTypeColors[session.toolType] || 'text-white/50 bg-white/10')}>
              {getToolTypeLabel(session.toolType)}
            </span>

            {/* Group */}
            {session.groupName && (
              <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-white/[0.06] text-white/50">
                {session.groupEmoji && `${session.groupEmoji} `}{session.groupName}
              </span>
            )}

            {/* Tab count */}
            {session.aiTabs.length > 0 && (
              <span className="text-[10px] text-white/30">
                {session.aiTabs.length} tab{session.aiTabs.length !== 1 ? 's' : ''}
              </span>
            )}

            {/* Worktree Branch */}
            {session.worktreeBranch && (
              <span className="flex items-center gap-1 text-[10px] text-white/30">
                <GitBranch className="w-3 h-3" />
                {session.worktreeBranch}
              </span>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
}

// ─── Filter Dropdown ─────────────────────────────────────────────────

function AgentTypeFilter({
  sessions,
  value,
  onChange,
}: {
  sessions: MaestroSession[];
  value: string | null;
  onChange: (v: string | null) => void;
}) {
  const agentTypes = useMemo(() => {
    const types = new Set(sessions.map((s) => s.toolType));
    return Array.from(types).sort();
  }, [sessions]);

  if (agentTypes.length <= 1) return null;

  return (
    <div className="relative inline-flex items-center">
      <Filter className="w-3 h-3 text-white/30 absolute left-2.5 pointer-events-none" />
      <select
        value={value || ''}
        onChange={(e) => onChange(e.target.value || null)}
        className="appearance-none bg-white/[0.06] border border-white/[0.08] rounded-md pl-7 pr-7 py-1.5 text-xs text-white/70 focus:outline-none focus:border-blue-500/50 cursor-pointer"
      >
        <option value="">All agents</option>
        {agentTypes.map((t) => (
          <option key={t} value={t}>{getToolTypeLabel(t)}</option>
        ))}
      </select>
      <ChevronDown className="w-3 h-3 text-white/30 absolute right-2 pointer-events-none" />
    </div>
  );
}

// ─── Main Page ───────────────────────────────────────────────────────

export function Maestro() {
  const queryClient = useQueryClient();
  const { data: status } = useMaestroStatus();
  const { data: sessions } = useMaestroSessions();
  const { data: stats } = useMaestroStats();

  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [agentTypeFilter, setAgentTypeFilter] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const isRunning = status?.running ?? false;
  const sessionList: MaestroSession[] = Array.isArray(sessions) ? sessions : [];

  const filteredSessions = useMemo(() => {
    let list = [...sessionList];

    // Filter by agent type
    if (agentTypeFilter) {
      list = list.filter((s) => s.toolType === agentTypeFilter);
    }

    // Sort: thinking first, then by state priority
    list.sort((a, b) => getStateSortOrder(a.state) - getStateSortOrder(b.state));

    return list;
  }, [sessionList, agentTypeFilter]);

  const activeSessions = sessionList.filter((s) => s.state !== 'idle');

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await queryClient.invalidateQueries({ queryKey: ['maestro'] });
    setTimeout(() => setIsRefreshing(false), 600);
  };

  // Clear selection if session no longer exists
  const selectedSession = sessionList.find((s) => s.id === selectedSessionId);
  if (selectedSessionId && !selectedSession) {
    setSelectedSessionId(null);
  }

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <Header />

      <div className="flex-1 overflow-auto p-4 md:p-6">
        <motion.div
          variants={container}
          initial="hidden"
          animate="show"
          className="max-w-7xl mx-auto space-y-4 md:space-y-6"
        >
          {/* ── Page Header ─────────────────────────────────────── */}
          <motion.div variants={item}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-purple-500/20">
                  <Wand2 className="w-5 h-5 text-purple-400" />
                </div>
                <div>
                  <h1 className="text-xl md:text-2xl font-bold text-white">Maestro</h1>
                  <p className="text-sm text-white/40 mt-0.5">Agent workspace manager</p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                {/* Status Indicator */}
                <div className="flex items-center gap-2">
                  <div className={cn(
                    'w-2.5 h-2.5 rounded-full',
                    isRunning ? 'bg-emerald-500 animate-pulse' : 'bg-red-500/60'
                  )} />
                  <span className="text-sm text-white/50">{isRunning ? 'Connected' : 'Offline'}</span>
                </div>

                {/* Session Count Badge */}
                <span className="text-xs px-2 py-1 rounded-md bg-white/[0.06] text-white/50">
                  {sessionList.length} session{sessionList.length !== 1 ? 's' : ''}
                </span>

                {/* Refresh Button */}
                <button
                  onClick={handleRefresh}
                  className="p-2 rounded-lg hover:bg-white/[0.08] text-white/40 hover:text-white/70 transition-colors"
                  title="Refresh all data"
                >
                  <RefreshCw className={cn('w-4 h-4', isRefreshing && 'animate-spin')} />
                </button>
              </div>
            </div>
          </motion.div>

          {/* ── Stats Cards ─────────────────────────────────────── */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <motion.div variants={item}>
              <GlassCard className="!p-5">
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <p className="text-sm text-white/50 mb-1">Sessions</p>
                    <p className="text-3xl font-bold text-white">{sessionList.length}</p>
                    <p className="text-xs text-white/40 mt-1">
                      <span className="text-emerald-400">{activeSessions.length}</span> active
                    </p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-blue-500/20">
                    <Layers className="w-5 h-5 text-blue-400" />
                  </div>
                </div>
              </GlassCard>
            </motion.div>

            <motion.div variants={item}>
              <GlassCard className="!p-5">
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <p className="text-sm text-white/50 mb-1">Queries</p>
                    <p className="text-3xl font-bold text-white">{stats?.queryEvents.total ?? 0}</p>
                    <p className="text-xs text-white/40 mt-1">
                      {stats ? formatHours(stats.queryEvents.totalDuration) : '0h'} total
                    </p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-emerald-500/20">
                    <Zap className="w-5 h-5 text-emerald-400" />
                  </div>
                </div>
              </GlassCard>
            </motion.div>

            <motion.div variants={item}>
              <GlassCard className="!p-5">
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <p className="text-sm text-white/50 mb-1">Auto Runs</p>
                    <p className="text-3xl font-bold text-white">{stats?.autoRun.total ?? 0}</p>
                    <p className="text-xs text-white/40 mt-1">
                      {stats?.autoRun.completed ?? 0} / {stats?.autoRun.totalTasks ?? 0} tasks
                    </p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-purple-500/20">
                    <Play className="w-5 h-5 text-purple-400" />
                  </div>
                </div>
              </GlassCard>
            </motion.div>

            <motion.div variants={item}>
              <GlassCard className="!p-5">
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <p className="text-sm text-white/50 mb-1">Avg Session</p>
                    <p className="text-3xl font-bold text-white">
                      {stats ? formatDuration(stats.sessionLifecycle.avgDuration) : '0s'}
                    </p>
                    <p className="text-xs text-white/40 mt-1">
                      {stats?.sessionLifecycle.total ?? 0} total
                    </p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-yellow-500/20">
                    <Clock className="w-5 h-5 text-yellow-400" />
                  </div>
                </div>
              </GlassCard>
            </motion.div>
          </div>

          {/* ── Sessions + Detail Panel ─────────────────────────── */}
          <motion.div variants={item}>
            <div className="flex flex-col lg:flex-row gap-4">
              {/* Sessions List */}
              <div className={cn('flex-1 min-w-0', selectedSessionId && 'lg:max-w-[55%]')}>
                <GlassPanel padding="none">
                  <div className="p-4 border-b border-white/[0.06]">
                    <div className="flex items-center justify-between">
                      <h2 className="text-lg font-semibold text-white">Sessions</h2>
                      <div className="flex items-center gap-2">
                        <AgentTypeFilter
                          sessions={sessionList}
                          value={agentTypeFilter}
                          onChange={setAgentTypeFilter}
                        />
                        <span className="text-xs text-white/30">{filteredSessions.length} shown</span>
                      </div>
                    </div>
                  </div>

                  <div className="p-4">
                    {!isRunning ? (
                      <div className="text-center py-12">
                        <Wand2 className="w-10 h-10 text-white/20 mx-auto mb-3" />
                        <p className="text-white/50 mb-1">Maestro is not running</p>
                        <p className="text-xs text-white/30">Start the Maestro app to see sessions here</p>
                      </div>
                    ) : filteredSessions.length === 0 ? (
                      <div className="text-center py-12">
                        <Layers className="w-10 h-10 text-white/20 mx-auto mb-3" />
                        <p className="text-white/50 mb-1">No Maestro sessions found</p>
                        <p className="text-xs text-white/30">
                          {agentTypeFilter
                            ? 'Try clearing the filter or open a session in Maestro'
                            : 'Open Maestro and create a session to get started'}
                        </p>
                      </div>
                    ) : (
                      <motion.div
                        variants={container}
                        initial="hidden"
                        animate="show"
                        className="space-y-2"
                      >
                        {filteredSessions.map((session) => (
                          <motion.div key={session.id} variants={item}>
                            <SessionCard
                              session={session}
                              isSelected={session.id === selectedSessionId}
                              onClick={() =>
                                setSelectedSessionId(
                                  session.id === selectedSessionId ? null : session.id
                                )
                              }
                            />
                          </motion.div>
                        ))}
                      </motion.div>
                    )}
                  </div>
                </GlassPanel>
              </div>

              {/* Detail Panel */}
              <AnimatePresence mode="wait">
                {selectedSessionId && (
                  <div className="lg:w-[45%] lg:min-h-[400px]">
                    <SessionDetailPanel
                      key={selectedSessionId}
                      sessionId={selectedSessionId}
                      onClose={() => setSelectedSessionId(null)}
                    />
                  </div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        </motion.div>
      </div>
    </div>
  );
}
