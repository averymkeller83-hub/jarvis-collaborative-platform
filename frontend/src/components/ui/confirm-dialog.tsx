import { motion, AnimatePresence } from 'framer-motion';
import { AlertTriangle } from 'lucide-react';
import { GlassButton } from '@/components/common';

interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  confirmLabel?: string;
  confirmVariant?: 'primary' | 'destructive';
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

/**
 * Confirmation dialog with glass-morphism styling and Framer Motion
 * enter/exit animations. Supports primary and destructive variants.
 */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirm',
  confirmVariant = 'primary',
}: ConfirmDialogProps) {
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
            className="relative bg-[#1a1a2e] border border-white/[0.12] rounded-2xl w-full max-w-sm mx-4 shadow-2xl"
            variants={panelVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-dialog-title"
            aria-describedby="confirm-dialog-description"
          >
            <div className="px-6 pt-6 pb-2 flex flex-col items-center text-center">
              {confirmVariant === 'destructive' && (
                <div className="p-3 rounded-full bg-red-500/15 mb-4">
                  <AlertTriangle className="w-6 h-6 text-red-400" />
                </div>
              )}
              <h2
                id="confirm-dialog-title"
                className="text-lg font-semibold text-white"
              >
                {title}
              </h2>
              <p
                id="confirm-dialog-description"
                className="text-sm text-white/60 mt-2 leading-relaxed"
              >
                {description}
              </p>
            </div>

            <div className="flex justify-end gap-2 px-6 py-4">
              <GlassButton variant="ghost" onClick={onClose}>
                Cancel
              </GlassButton>
              <GlassButton variant={confirmVariant} onClick={onConfirm}>
                {confirmLabel}
              </GlassButton>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
