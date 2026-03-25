import { motion } from 'framer-motion';
import { Layers, Zap, Clock, Play } from 'lucide-react';
import { GlassCard } from '@/components/common';
import type { MaestroStats, MaestroSession } from '@/types/maestro';

// ─── Animation ──────────────────────────────────────────────────────

const item = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0, transition: { duration: 0.25, ease: [0.16, 1, 0.3, 1] } },
};

// ─── Helpers ────────────────────────────────────────────────────────

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  if (ms < 3600000) return `${(ms / 60000).toFixed(1)}m`;
  return `${(ms / 3600000).toFixed(1)}h`;
}

function formatHours(ms: number): string {
  return `${(ms / 3600000).toFixed(1)}h`;
}

// ─── Types ──────────────────────────────────────────────────────────

export interface StatsCardsProps {
  stats: MaestroStats | undefined;
  sessions: MaestroSession[] | undefined;
  isLoading: boolean;
}

// ─── Component ──────────────────────────────────────────────────────

export function StatsCards({ stats, sessions, isLoading }: StatsCardsProps) {
  const sessionList = Array.isArray(sessions) ? sessions : [];
  const activeSessions = sessionList.filter((s) => s.state !== 'idle');

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      <motion.div variants={item}>
        <GlassCard className="!p-5">
          <div className="flex items-start justify-between">
            <div className="flex-1">
              <p className="text-sm text-white/50 mb-1">Sessions</p>
              <p className={`text-3xl font-bold text-white ${isLoading ? 'animate-pulse' : ''}`}>
                {sessionList.length}
              </p>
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
              <p className={`text-3xl font-bold text-white ${isLoading ? 'animate-pulse' : ''}`}>
                {stats?.queryEvents.total ?? 0}
              </p>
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
              <p className={`text-3xl font-bold text-white ${isLoading ? 'animate-pulse' : ''}`}>
                {stats?.autoRun.total ?? 0}
              </p>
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
              <p className={`text-3xl font-bold text-white ${isLoading ? 'animate-pulse' : ''}`}>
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
  );
}
