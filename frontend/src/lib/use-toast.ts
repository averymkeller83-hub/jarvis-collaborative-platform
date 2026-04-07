import { useSyncExternalStore } from 'react';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ToastVariant = 'success' | 'error' | 'warning' | 'info';

export interface Toast {
  id: string;
  title: string;
  description?: string;
  variant: ToastVariant;
  duration: number;
}

type ToastInput = {
  title: string;
  description?: string;
  variant?: ToastVariant;
  duration?: number;
};

// ---------------------------------------------------------------------------
// Module-level store
// ---------------------------------------------------------------------------

const MAX_VISIBLE = 5;
const DEFAULT_DURATION = 4000;

let toasts: Toast[] = [];
let listeners: Array<() => void> = [];
const timers = new Map<string, ReturnType<typeof setTimeout>>();

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

function getSnapshot(): Toast[] {
  return toasts;
}

function subscribe(listener: () => void): () => void {
  listeners = [...listeners, listener];
  return () => {
    listeners = listeners.filter((l) => l !== listener);
  };
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

function dismiss(id: string) {
  const timer = timers.get(id);
  if (timer) {
    clearTimeout(timer);
    timers.delete(id);
  }
  toasts = toasts.filter((t) => t.id !== id);
  emitChange();
}

function dismissAll() {
  for (const [, timer] of timers) {
    clearTimeout(timer);
  }
  timers.clear();
  toasts = [];
  emitChange();
}

function addToast(input: ToastInput): string {
  const id = crypto.randomUUID();
  const duration = input.duration ?? DEFAULT_DURATION;

  const newToast: Toast = {
    id,
    title: input.title,
    description: input.description,
    variant: input.variant ?? 'info',
    duration,
  };

  // Prepend so newest appears at top; cap at MAX_VISIBLE
  toasts = [newToast, ...toasts].slice(0, MAX_VISIBLE);
  emitChange();

  // Auto-dismiss
  const timer = setTimeout(() => {
    dismiss(id);
  }, duration);
  timers.set(id, timer);

  return id;
}

// ---------------------------------------------------------------------------
// toast() function with shorthand helpers
// ---------------------------------------------------------------------------

type ToastFn = {
  (input: ToastInput): string;
  success: (title: string, description?: string) => string;
  error: (title: string, description?: string) => string;
  warning: (title: string, description?: string) => string;
  info: (title: string, description?: string) => string;
};

const toast: ToastFn = Object.assign(
  (input: ToastInput) => addToast(input),
  {
    success: (title: string, description?: string) =>
      addToast({ title, description, variant: 'success' }),
    error: (title: string, description?: string) =>
      addToast({ title, description, variant: 'error' }),
    warning: (title: string, description?: string) =>
      addToast({ title, description, variant: 'warning' }),
    info: (title: string, description?: string) =>
      addToast({ title, description, variant: 'info' }),
  },
);

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

export function useToast() {
  const currentToasts = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  return {
    toasts: currentToasts,
    toast,
    dismiss,
    dismissAll,
  } as const;
}

// Also export toast directly for use outside components
export { toast };
