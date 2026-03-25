import { useState, useMemo } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Wand2,
  Layers,
  Zap,
  Clock,
  Play,
  RefreshCw,
  Filter,
  ChevronDown,
} from 'lucide-react';
import { GlassPanel, GlassCard } from '@/components/common';
import { Header } from '@/components/layout';
import {
  useMaestroStatus,
  useMaestroSessions,
  useMaestroStats,
} from '@/hooks/use-maestro';
import type { MaestroSession } from '@/types/maestro';
import { cn } from '@/lib/utils';
import { SessionCard, getToolTypeLabel } from './components/session-card';
import { SessionDetail } from './components/session-detail';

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


function getStateSortOrder(state: string): number {
  switch (state) {
    case 'thinking': return 0;
    case 'connecting': return 1;
    case 'error': return 2;
    case 'idle': return 3;
    default: return 4;
  }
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
                    <SessionDetail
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
