import { motion } from 'framer-motion';
import {
  Bot,
  Terminal,
  Code,
  Cpu,
  FolderOpen,
  GitBranch,
  Bookmark,
} from 'lucide-react';
import type { MaestroSession } from '@/types/maestro';
import { cn } from '@/lib/utils';

// ─── Helpers ──────────────────────────────────────────────────────────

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

export function getToolTypeLabel(toolType: string): string {
  switch (toolType) {
    case 'claude-code': return 'Claude Code';
    case 'codex': return 'Codex';
    case 'opencode': return 'OpenCode';
    case 'factory-droid': return 'Factory Droid';
    case 'terminal': return 'Terminal';
    default: return toolType;
  }
}

export const toolTypeColors: Record<string, string> = {
  'claude-code': 'text-blue-400 bg-blue-500/15',
  codex: 'text-emerald-400 bg-emerald-500/15',
  opencode: 'text-purple-400 bg-purple-500/15',
  'factory-droid': 'text-orange-400 bg-orange-500/15',
  terminal: 'text-white/60 bg-white/10',
};

export const stateConfig: Record<string, { color: string; label: string; pulse?: boolean }> = {
  idle: { color: 'bg-emerald-500', label: 'Idle' },
  thinking: { color: 'bg-yellow-500', label: 'Thinking', pulse: true },
  error: { color: 'bg-red-500', label: 'Error' },
  connecting: { color: 'bg-blue-500', label: 'Connecting', pulse: true },
};

// ─── Props ────────────────────────────────────────────────────────────

interface SessionCardProps {
  session: MaestroSession;
  isSelected: boolean;
  onClick: () => void;
}

// ─── Component ────────────────────────────────────────────────────────

export function SessionCard({ session, isSelected, onClick }: SessionCardProps) {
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
