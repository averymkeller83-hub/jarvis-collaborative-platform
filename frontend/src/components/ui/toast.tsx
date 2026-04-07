import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle, XCircle, AlertTriangle, Info, X } from 'lucide-react';
import { useToast, type ToastVariant } from '@/lib/use-toast';

// ---------------------------------------------------------------------------
// Variant config
// ---------------------------------------------------------------------------

const variantConfig: Record<
  ToastVariant,
  { icon: typeof CheckCircle; color: string; glowColor: string }
> = {
  success: {
    icon: CheckCircle,
    color: '#30D158',
    glowColor: 'rgba(48, 209, 88, 0.25)',
  },
  error: {
    icon: XCircle,
    color: '#FF453A',
    glowColor: 'rgba(255, 69, 58, 0.25)',
  },
  warning: {
    icon: AlertTriangle,
    color: '#FF9F0A',
    glowColor: 'rgba(255, 159, 10, 0.25)',
  },
  info: {
    icon: Info,
    color: '#007AFF',
    glowColor: 'rgba(0, 122, 255, 0.25)',
  },
};

// ---------------------------------------------------------------------------
// Single Toast
// ---------------------------------------------------------------------------

interface ToastItemProps {
  id: string;
  title: string;
  description?: string;
  variant: ToastVariant;
  onDismiss: (id: string) => void;
}

function ToastItem({ id, title, description, variant, onDismiss }: ToastItemProps) {
  const config = variantConfig[variant];
  const Icon = config.icon;

  return (
    <motion.div
      layout
      initial={{ opacity: 0, x: 80, scale: 0.95 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{ opacity: 0, x: 80, scale: 0.95 }}
      transition={{ type: 'spring', stiffness: 400, damping: 30 }}
      className="pointer-events-auto w-[360px] max-w-[calc(100vw-2rem)]"
      style={{ boxShadow: `0 0 20px ${config.glowColor}` }}
    >
      <div
        className="flex items-start gap-3 rounded-xl border border-white/[0.08] bg-black/80 px-4 py-3 backdrop-blur-[20px]"
      >
        {/* Icon */}
        <Icon
          size={20}
          className="mt-0.5 shrink-0"
          style={{ color: config.color }}
        />

        {/* Content */}
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-white/90">{title}</p>
          {description && (
            <p className="mt-0.5 text-xs text-white/50">{description}</p>
          )}
        </div>

        {/* Dismiss */}
        <button
          onClick={() => onDismiss(id)}
          className="shrink-0 rounded-md p-1 text-white/30 transition-colors hover:bg-white/[0.06] hover:text-white/60"
          aria-label="Dismiss notification"
        >
          <X size={14} />
        </button>
      </div>
    </motion.div>
  );
}

// ---------------------------------------------------------------------------
// Toast Container
// ---------------------------------------------------------------------------

export function ToastContainer() {
  const { toasts, dismiss } = useToast();

  return (
    <div className="pointer-events-none fixed inset-0 z-[9999] flex flex-col items-end gap-2 p-4 pt-4">
      <AnimatePresence mode="popLayout">
        {toasts.map((t) => (
          <ToastItem
            key={t.id}
            id={t.id}
            title={t.title}
            description={t.description}
            variant={t.variant}
            onDismiss={dismiss}
          />
        ))}
      </AnimatePresence>
    </div>
  );
}
