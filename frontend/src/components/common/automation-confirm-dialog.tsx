import { motion, AnimatePresence } from 'framer-motion';
import { ShieldAlert, Terminal } from 'lucide-react';
import { GlassButton } from './glass-button';
import type { AutomationConfirmation } from '@/lib/use-claude-bridge';

interface AutomationConfirmDialogProps {
  confirmation: AutomationConfirmation | null;
  onApprove: (confirmationId: string) => void;
  onDeny: (confirmationId: string) => void;
}

const overlayVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1 },
};

const panelVariants = {
  hidden: { opacity: 0, scale: 0.95 },
  visible: {
    opacity: 1,
    scale: 1,
    transition: { duration: 0.2, ease: [0.25, 0.46, 0.45, 0.94] },
  },
  exit: {
    opacity: 0,
    scale: 0.95,
    transition: { duration: 0.15, ease: 'easeIn' },
  },
};

export function AutomationConfirmDialog({ confirmation, onApprove, onDeny }: AutomationConfirmDialogProps) {
  return (
    <AnimatePresence>
      {confirmation && (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center"
          variants={overlayVariants}
          initial="hidden"
          animate="visible"
          exit="hidden"
        >
          <motion.div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => onDeny(confirmation.confirmationId)}
          />
          <motion.div
            className="relative bg-[#1a1a2e] border border-amber-500/20 rounded-2xl w-full max-w-md mx-4 shadow-2xl"
            variants={panelVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onClick={(e) => e.stopPropagation()}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="automation-confirm-title"
          >
            <div className="px-6 pt-6 pb-2 flex flex-col items-center text-center">
              <div className="p-3 rounded-full bg-amber-500/15 mb-4">
                <ShieldAlert className="w-6 h-6 text-amber-400" />
              </div>
              <h2
                id="automation-confirm-title"
                className="text-lg font-semibold text-white"
              >
                JARVIS wants to execute a command
              </h2>
              <p className="text-sm text-white/60 mt-2 leading-relaxed">
                This action has been flagged as potentially dangerous and requires your approval.
              </p>
            </div>

            <div className="mx-6 mt-3 p-3 rounded-lg bg-white/[0.04] border border-white/[0.08]">
              <div className="flex items-center gap-2 mb-1.5">
                <Terminal className="w-3.5 h-3.5 text-amber-400/70" />
                <span className="text-xs font-medium text-amber-400/80">{confirmation.action}</span>
              </div>
              <code className="text-sm text-white/80 font-mono break-all leading-relaxed">
                {confirmation.command || JSON.stringify(confirmation.params, null, 2)}
              </code>
            </div>

            <div className="flex justify-end gap-2 px-6 py-4 mt-2">
              <GlassButton
                variant="ghost"
                onClick={() => onDeny(confirmation.confirmationId)}
              >
                Deny
              </GlassButton>
              <GlassButton
                variant="primary"
                onClick={() => onApprove(confirmation.confirmationId)}
              >
                Approve
              </GlassButton>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
