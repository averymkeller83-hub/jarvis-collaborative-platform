import { useState, useMemo, useEffect, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Wand2,
  Layers,
  RefreshCw,
  Filter,
  ChevronDown,
  TerminalSquare,
} from 'lucide-react';
import { GlassPanel } from '@/components/common';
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
import { StatsCards } from './components/stats-cards';
import { QuickCommandModal } from './components/quick-command-modal';
import { ConnectionSettings } from './components/connection-settings';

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
  const [quickCommandOpen, setQuickCommandOpen] = useState(false);

  // Keyboard shortcut: Cmd/Ctrl+K to open Quick Command
  const handleGlobalKeyDown = useCallback((e: KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
      e.preventDefault();
      setQuickCommandOpen((prev) => !prev);
    }
  }, []);

  useEffect(() => {
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [handleGlobalKeyDown]);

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
                {/* Quick Command Button */}
                <button
                  onClick={() => setQuickCommandOpen(true)}
                  className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white/[0.06] border border-white/[0.08] text-white/60 hover:text-white/90 hover:bg-white/[0.1] transition-colors text-sm"
                  title="Quick Command (⌘K)"
                >
                  <TerminalSquare className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Quick Command</span>
                  <kbd className="hidden sm:inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] text-white/30 bg-white/[0.06] border border-white/[0.06] ml-1">
                    ⌘K
                  </kbd>
                </button>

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
          <StatsCards stats={stats} sessions={sessions} isLoading={false} />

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
                              webServerUrl={status?.webServerUrl}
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

          {/* ── Connection Settings ───────────────────────────────── */}
          <motion.div variants={item}>
            <ConnectionSettings status={status} />
          </motion.div>
        </motion.div>
      </div>

      {/* Quick Command Modal */}
      <QuickCommandModal
        open={quickCommandOpen}
        onClose={() => setQuickCommandOpen(false)}
        sessions={sessionList}
      />
    </div>
  );
}
