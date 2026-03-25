import { useState, useRef, useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  Send,
  StopCircle,
  AlertCircle,
  CheckCircle2,
  XCircle,
  Loader2,
  Wand2,
} from 'lucide-react';
import { GlassPanel } from '@/components/common';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import {
  useMaestroSessionDetail,
  useMaestroSessionHistory,
  useSendMaestroCommand,
  useInterruptMaestroSession,
} from '@/hooks/use-maestro';
import { toast } from '@/lib/use-toast';
import type { MaestroLog, MaestroHistoryEntry } from '@/types/maestro';
import { cn } from '@/lib/utils';
import { getToolTypeLabel, toolTypeColors } from './session-card';

// ─── Helpers ──────────────────────────────────────────────────────────

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  if (ms < 3600000) return `${(ms / 60000).toFixed(1)}m`;
  return `${(ms / 3600000).toFixed(1)}h`;
}

function getLogColor(source: string): string {
  switch (source) {
    case 'stdout': return 'text-white/90';
    case 'stderr': return 'text-red-400';
    case 'stdin': return 'text-blue-400';
    default: return 'text-white/50';
  }
}

// ─── Info Row ─────────────────────────────────────────────────────────

function InfoRow({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <span className="text-xs text-white/40 flex-shrink-0">{label}</span>
      <span className={cn('text-xs text-white/80 text-right truncate', mono && 'font-mono')}>{value}</span>
    </div>
  );
}

// ─── Props ────────────────────────────────────────────────────────────

interface SessionDetailProps {
  sessionId: string;
  onClose: () => void;
}

// ─── Component ────────────────────────────────────────────────────────

export function SessionDetail({ sessionId, onClose }: SessionDetailProps) {
  const { data: detail, isLoading: detailLoading, error: detailError } = useMaestroSessionDetail(sessionId);
  const { data: history, isLoading: historyLoading } = useMaestroSessionHistory(sessionId);
  const sendCommand = useSendMaestroCommand();
  const interruptSession = useInterruptMaestroSession();
  const [activeTab, setActiveTab] = useState<'logs' | 'history' | 'info'>('logs');
  const [commandInput, setCommandInput] = useState('');
  const [showInterruptConfirm, setShowInterruptConfirm] = useState(false);
  const logsEndRef = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();

  const isIdle = detail?.state === 'idle';
  const isThinking = detail?.state === 'thinking';

  const handleSendCommand = () => {
    const trimmed = commandInput.trim();
    if (!trimmed || !isIdle) return;
    sendCommand.mutate(
      { sessionId, command: trimmed },
      {
        onSuccess: () => {
          toast.success('Command sent', `Command sent to ${detail?.name || 'session'}`);
          setCommandInput('');
        },
        onError: (err) => {
          toast.error('Failed to send command', err instanceof Error ? err.message : 'Unknown error');
        },
      }
    );
  };

  const handleInterrupt = () => {
    setShowInterruptConfirm(false);
    interruptSession.mutate(sessionId, {
      onSuccess: () => {
        toast.success('Session interrupted', `${detail?.name || 'Session'} was interrupted`);
      },
      onError: (err) => {
        toast.error('Failed to interrupt', err instanceof Error ? err.message : 'Unknown error');
      },
    });
  };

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
          <div className="flex items-center gap-2">
            <AnimatePresence>
              {isThinking && (
                <motion.button
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.8 }}
                  onClick={() => setShowInterruptConfirm(true)}
                  disabled={interruptSession.isPending}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-red-500/20 text-red-400 border border-red-500/30 hover:bg-red-500/30 transition-colors text-xs font-medium disabled:opacity-50"
                >
                  {interruptSession.isPending ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <StopCircle className="w-3.5 h-3.5" />
                  )}
                  Interrupt
                </motion.button>
              )}
            </AnimatePresence>
            <button onClick={onClose} className="p-1.5 rounded-md hover:bg-white/[0.08] text-white/40 hover:text-white/70 transition-colors">
              <X className="w-4 h-4" />
            </button>
          </div>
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

                  {/* Action buttons */}
                  <div className="pt-3 border-t border-white/[0.06] space-y-2">
                    {isThinking && (
                      <button
                        onClick={() => setShowInterruptConfirm(true)}
                        disabled={interruptSession.isPending}
                        className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-red-500/20 text-red-400 border border-red-500/30 hover:bg-red-500/30 text-xs font-medium transition-colors disabled:opacity-50"
                      >
                        {interruptSession.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <StopCircle className="w-3.5 h-3.5" />}
                        Interrupt Session
                      </button>
                    )}
                    <button disabled className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-white/[0.06] text-white/30 text-xs cursor-not-allowed">
                      <Wand2 className="w-3.5 h-3.5" /> View in Maestro
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
        {/* Command Input Bar */}
        {detail && (
          <div className="p-3 border-t border-white/[0.06]">
            <div
              className="flex items-center gap-2"
              title={!isIdle ? `Cannot send commands while session is ${detail.state}` : undefined}
            >
              <input
                type="text"
                value={commandInput}
                onChange={(e) => setCommandInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSendCommand();
                  }
                }}
                placeholder={isIdle ? 'Send a command to this session...' : `Session is ${detail.state}...`}
                disabled={!isIdle || sendCommand.isPending}
                className={cn(
                  'flex-1 px-3 py-2 bg-white/[0.06] border border-white/[0.1] rounded-lg text-sm text-white placeholder:text-white/30',
                  'focus:outline-none focus:border-blue-500/50 focus:ring-1 focus:ring-blue-500/30 focus:bg-white/[0.1] transition-all',
                  (!isIdle || sendCommand.isPending) && 'opacity-50 cursor-not-allowed'
                )}
              />
              <button
                onClick={handleSendCommand}
                disabled={!isIdle || !commandInput.trim() || sendCommand.isPending}
                className={cn(
                  'p-2 rounded-lg transition-colors flex-shrink-0',
                  isIdle && commandInput.trim()
                    ? 'bg-blue-500/20 text-blue-400 hover:bg-blue-500/30 border border-blue-500/30'
                    : 'bg-white/[0.06] text-white/20 cursor-not-allowed'
                )}
              >
                {sendCommand.isPending ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>
        )}
      </GlassPanel>

      {/* Interrupt Confirmation Dialog */}
      <ConfirmDialog
        open={showInterruptConfirm}
        onClose={() => setShowInterruptConfirm(false)}
        onConfirm={handleInterrupt}
        title="Interrupt Session"
        description={`Are you sure you want to interrupt "${detail?.name || 'this session'}"? This will stop the current operation.`}
        confirmLabel="Interrupt"
        confirmVariant="destructive"
      />
    </motion.div>
  );
}
