import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Send, ChevronDown } from 'lucide-react';
import { GlassButton } from '@/components/common';
import { useSendMaestroCommand } from '@/hooks/use-maestro';
import { toast } from '@/lib/use-toast';
import { cn } from '@/lib/utils';
import type { MaestroSession } from '@/types/maestro';
import { getToolTypeLabel, stateConfig } from './session-card';

// ─── Animation Variants ─────────────────────────────────────────────

const overlayVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1 },
};

const panelVariants = {
  hidden: { opacity: 0, scale: 0.95, y: 10 },
  visible: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: { duration: 0.2, ease: [0.25, 0.46, 0.45, 0.94] },
  },
  exit: {
    opacity: 0,
    scale: 0.95,
    y: 10,
    transition: { duration: 0.15, ease: 'easeIn' },
  },
};

// ─── Props ───────────────────────────────────────────────────────────

interface QuickCommandModalProps {
  open: boolean;
  onClose: () => void;
  sessions: MaestroSession[];
}

// ─── Component ───────────────────────────────────────────────────────

export function QuickCommandModal({ open, onClose, sessions }: QuickCommandModalProps) {
  const [selectedSessionId, setSelectedSessionId] = useState<string>('');
  const [command, setCommand] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const sendCommand = useSendMaestroCommand();

  // Auto-select first idle session when opening
  useEffect(() => {
    if (open) {
      const idle = sessions.find((s) => s.state === 'idle');
      setSelectedSessionId(idle?.id || sessions[0]?.id || '');
      setCommand('');
      // Focus textarea after animation
      setTimeout(() => textareaRef.current?.focus(), 200);
    }
  }, [open, sessions]);

  const selectedSession = sessions.find((s) => s.id === selectedSessionId);
  const canSend = selectedSessionId && command.trim() && selectedSession?.state === 'idle';

  const handleSend = () => {
    if (!canSend) return;
    const trimmed = command.trim();

    sendCommand.mutate(
      { sessionId: selectedSessionId, command: trimmed },
      {
        onSuccess: () => {
          toast.success('Command sent', `Command sent to ${selectedSession?.name}`);
          setCommand('');
          onClose();
        },
        onError: (err) => {
          toast.error('Failed to send command', err.message);
        },
      }
    );
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    // Cmd/Ctrl + Enter to send
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      handleSend();
    }
    // Escape to close
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center"
          variants={overlayVariants}
          initial="hidden"
          animate="visible"
          exit="hidden"
        >
          {/* Backdrop */}
          <motion.div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={onClose}
            aria-label="Close dialog"
          />

          {/* Panel */}
          <motion.div
            className="relative bg-[#1a1a2e] border border-white/[0.12] rounded-2xl w-full max-w-lg mx-4 shadow-2xl"
            variants={panelVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={handleKeyDown}
            role="dialog"
            aria-modal="true"
            aria-labelledby="quick-command-title"
          >
            {/* Header */}
            <div className="px-6 pt-5 pb-3">
              <h2
                id="quick-command-title"
                className="text-lg font-semibold text-white"
              >
                Quick Command
              </h2>
              <p className="text-sm text-white/40 mt-0.5">
                Send a command to any session
              </p>
            </div>

            {/* Session Selector */}
            <div className="px-6 pb-3">
              <label className="text-xs font-medium text-white/50 mb-1.5 block">
                Session
              </label>
              <div className="relative">
                <select
                  value={selectedSessionId}
                  onChange={(e) => setSelectedSessionId(e.target.value)}
                  className="w-full appearance-none bg-white/[0.06] border border-white/[0.08] rounded-lg px-3 py-2.5 pr-8 text-sm text-white/80 focus:outline-none focus:border-blue-500/50 focus:ring-1 focus:ring-blue-500/20 cursor-pointer"
                >
                  {sessions.length === 0 && (
                    <option value="" disabled>No sessions available</option>
                  )}
                  {sessions.map((s) => {
                    const state = stateConfig[s.state] || { label: s.state };
                    return (
                      <option key={s.id} value={s.id}>
                        {s.name} — {getToolTypeLabel(s.toolType)} ({state.label})
                      </option>
                    );
                  })}
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-white/30 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
              {selectedSession && selectedSession.state !== 'idle' && (
                <p className="text-xs text-yellow-400/70 mt-1.5">
                  This session is currently {selectedSession.state} — commands can only be sent to idle sessions.
                </p>
              )}
            </div>

            {/* Command Input */}
            <div className="px-6 pb-3">
              <label className="text-xs font-medium text-white/50 mb-1.5 block">
                Command
              </label>
              <textarea
                ref={textareaRef}
                value={command}
                onChange={(e) => setCommand(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Enter a command or prompt..."
                rows={4}
                className={cn(
                  'w-full bg-white/[0.06] border border-white/[0.08] rounded-lg px-3 py-2.5 text-sm text-white/90 placeholder-white/25',
                  'focus:outline-none focus:border-blue-500/50 focus:ring-1 focus:ring-blue-500/20',
                  'resize-none'
                )}
              />
              <p className="text-[11px] text-white/25 mt-1">
                {navigator.platform?.includes('Mac') ? '⌘' : 'Ctrl'}+Enter to send
              </p>
            </div>

            {/* Actions */}
            <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-white/[0.06]">
              <GlassButton variant="ghost" onClick={onClose}>
                Cancel
              </GlassButton>
              <GlassButton
                variant="primary"
                disabled={!canSend}
                loading={sendCommand.isPending}
                onClick={handleSend}
              >
                <Send className="w-4 h-4" />
                Send
              </GlassButton>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
