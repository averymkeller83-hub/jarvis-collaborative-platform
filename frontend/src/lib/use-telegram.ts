import { useState, useEffect, useCallback, useRef } from 'react';
import type {
  TelegramDialog,
  TelegramChatMessage,
  ConnectionStatus,
} from '@/types/telegram';

// Lazy-loaded to avoid GramJS crashing on import
async function loadTelegramLib() {
  return import('@/lib/telegram');
}

export type AuthStep = 'idle' | 'connecting' | 'phone' | 'code' | 'password' | 'done' | 'error';

export interface UseTelegramReturn {
  // Auth
  isAuthenticated: boolean;
  authStep: AuthStep;
  authError: string | undefined;
  startLogin: () => Promise<void>;
  submitAuthInput: (value: string) => void;
  logout: () => void;
  // Chat
  connectionStatus: ConnectionStatus;
  dialogs: TelegramDialog[];
  activeDialog: TelegramDialog | null;
  messages: TelegramChatMessage[];
  isLoadingDialogs: boolean;
  isLoadingMessages: boolean;
  isLoadingMore: boolean;
  error: string | null;
  selectDialog: (dialog: TelegramDialog) => void;
  sendMessage: (text: string) => Promise<void>;
  loadMoreMessages: () => Promise<void>;
  refreshDialogs: () => Promise<void>;
  searchFilter: string;
  setSearchFilter: (q: string) => void;
  filteredDialogs: TelegramDialog[];
  hasMoreMessages: boolean;
}

export function useTelegram(enabled = true): UseTelegramReturn {
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('disconnected');
  const [dialogs, setDialogs] = useState<TelegramDialog[]>([]);
  const [activeDialog, setActiveDialog] = useState<TelegramDialog | null>(null);
  const [messageCache, setMessageCache] = useState<Map<string, TelegramChatMessage[]>>(new Map());
  const [isLoadingDialogs, setIsLoadingDialogs] = useState(false);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [searchFilter, setSearchFilter] = useState('');
  const [hasMoreMessages, setHasMoreMessages] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Auth state
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authStep, setAuthStep] = useState<AuthStep>('idle');
  const [authError, setAuthError] = useState<string | undefined>();
  // Trigger to re-run init after login completes
  const [initTrigger, setInitTrigger] = useState(0);

  const activeDialogRef = useRef(activeDialog);
  activeDialogRef.current = activeDialog;
  const messageCacheRef = useRef(messageCache);
  messageCacheRef.current = messageCache;

  // ─── Check stored session on mount ────────────────────────────

  useEffect(() => {
    if (!enabled) return;
    loadTelegramLib().then((lib) => {
      setIsAuthenticated(lib.hasStoredSession());
    });
  }, [enabled]);

  // ─── Subscribe to auth step changes ───────────────────────────

  useEffect(() => {
    if (!enabled) return;
    let active = true;

    loadTelegramLib().then((lib) => {
      if (!active) return;
      const unsub = lib.onAuthStepChange((step, err) => {
        if (!active) return;
        setAuthStep(step);
        setAuthError(err);
        if (step === 'done') {
          setIsAuthenticated(true);
          setInitTrigger((n) => n + 1); // trigger dialog fetch
        }
      });
      // Store unsub for cleanup — uses closure
      cleanupAuthRef.current = unsub;
    });

    const cleanupAuthRef = { current: () => {} };
    return () => {
      active = false;
      cleanupAuthRef.current();
    };
  }, [enabled]);

  // ─── Connect & Fetch Dialogs (only when authenticated) ────────

  useEffect(() => {
    if (!enabled || !isAuthenticated) return;

    let cancelled = false;
    let unsub: (() => void) | null = null;

    async function init() {
      try {
        setConnectionStatus('connecting');
        setIsLoadingDialogs(true);
        setError(null);

        const lib = await loadTelegramLib();
        if (cancelled) return;

        await lib.getTelegramClient();
        if (cancelled) return;
        setConnectionStatus('connected');

        const fetched = await lib.fetchDialogs(60);
        if (cancelled) return;
        setDialogs(fetched);
        setIsLoadingDialogs(false);

        unsub = await lib.subscribeToUpdates((update) => {
          if (cancelled) return;

          setMessageCache((prev) => {
            const existing = prev.get(update.peerId);
            if (existing) {
              if (existing.some((m) => m.id === update.message.id)) return prev;
              const next = new Map(prev);
              next.set(update.peerId, [...existing, update.message]);
              return next;
            }
            return prev;
          });

          setDialogs((prev) => {
            const idx = prev.findIndex((d) => d.id === update.peerId);
            if (idx === -1) return prev;

            const updated = [...prev];
            const dialog = { ...updated[idx] };
            dialog.lastMessage = update.message.text;
            dialog.lastMessageDate = update.message.date;

            const isActive = activeDialogRef.current?.id === update.peerId;
            if (!isActive && !update.message.isOutgoing) {
              dialog.unreadCount = (dialog.unreadCount || 0) + 1;
            }

            updated.splice(idx, 1);
            updated.unshift(dialog);
            return updated;
          });
        });
      } catch (err) {
        console.error('[useTelegram] init failed:', err);
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : 'Failed to connect';
          if (msg === 'NOT_AUTHENTICATED') {
            setIsAuthenticated(false);
            setConnectionStatus('disconnected');
            setIsLoadingDialogs(false);
          } else {
            setConnectionStatus('disconnected');
            setIsLoadingDialogs(false);
            setError(msg);
          }
        }
      }
    }

    init();
    return () => {
      cancelled = true;
      unsub?.();
    };
  }, [enabled, isAuthenticated, initTrigger]);

  // ─── Auth Actions ─────────────────────────────────────────────

  const startLogin = useCallback(async () => {
    const lib = await loadTelegramLib();
    await lib.startLogin();
  }, []);

  const submitAuthInput = useCallback((value: string) => {
    loadTelegramLib().then((lib) => lib.submitAuthInput(value));
  }, []);

  const logout = useCallback(() => {
    loadTelegramLib().then((lib) => {
      lib.logout();
      setIsAuthenticated(false);
      setDialogs([]);
      setActiveDialog(null);
      setMessageCache(new Map());
      setConnectionStatus('disconnected');
    });
  }, []);

  // ─── Select Dialog ────────────────────────────────────────────

  const selectDialog = useCallback(async (dialog: TelegramDialog) => {
    setActiveDialog(dialog);
    setHasMoreMessages(true);

    loadTelegramLib().then((lib) => lib.markAsRead(dialog.entity));

    setDialogs((prev) =>
      prev.map((d) => (d.id === dialog.id ? { ...d, unreadCount: 0 } : d))
    );

    const cached = messageCacheRef.current.get(dialog.id);
    if (cached && cached.length > 0) return;

    setIsLoadingMessages(true);
    try {
      const lib = await loadTelegramLib();
      const msgs = await lib.fetchMessages(dialog.entity, 50);
      setMessageCache((prev) => {
        const next = new Map(prev);
        next.set(dialog.id, msgs);
        return next;
      });
      if (msgs.length < 50) setHasMoreMessages(false);
    } catch (err) {
      console.error('[useTelegram] fetchMessages failed:', err);
    } finally {
      setIsLoadingMessages(false);
    }
  }, []);

  // ─── Send Message ─────────────────────────────────────────────

  const sendMessage = useCallback(async (text: string) => {
    if (!activeDialog) return;
    const dialogId = activeDialog.id;

    const optimistic: TelegramChatMessage = {
      id: -Date.now(),
      senderId: '',
      senderName: 'You',
      isOutgoing: true,
      text,
      date: Math.floor(Date.now() / 1000),
      isService: false,
    };

    setMessageCache((prev) => {
      const next = new Map(prev);
      const existing = next.get(dialogId) || [];
      next.set(dialogId, [...existing, optimistic]);
      return next;
    });

    setDialogs((prev) =>
      prev.map((d) =>
        d.id === dialogId
          ? { ...d, lastMessage: text, lastMessageDate: optimistic.date, isOutgoing: true }
          : d
      )
    );

    try {
      const lib = await loadTelegramLib();
      const sent = await lib.sendMessageToPeer(activeDialog.entity, text);
      setMessageCache((prev) => {
        const next = new Map(prev);
        const existing = next.get(dialogId) || [];
        next.set(dialogId, existing.map((m) => (m.id === optimistic.id ? sent : m)));
        return next;
      });
    } catch (err) {
      console.error('[useTelegram] send failed:', err);
      setMessageCache((prev) => {
        const next = new Map(prev);
        const existing = next.get(dialogId) || [];
        next.set(dialogId, existing.map((m) =>
          m.id === optimistic.id ? { ...m, text: `[Failed] ${m.text}` } : m
        ));
        return next;
      });
    }
  }, [activeDialog]);

  // ─── Load More Messages ───────────────────────────────────────

  const loadMoreMessages = useCallback(async () => {
    if (!activeDialog || isLoadingMore || !hasMoreMessages) return;
    const dialogId = activeDialog.id;
    const cached = messageCacheRef.current.get(dialogId) || [];
    if (cached.length === 0) return;

    const oldestId = cached[0].id;
    if (oldestId < 0) return;

    setIsLoadingMore(true);
    try {
      const lib = await loadTelegramLib();
      const older = await lib.fetchMessages(activeDialog.entity, 50, oldestId);
      if (older.length < 50) setHasMoreMessages(false);
      if (older.length === 0) { setIsLoadingMore(false); return; }

      setMessageCache((prev) => {
        const next = new Map(prev);
        const existing = next.get(dialogId) || [];
        const existingIds = new Set(existing.map((m) => m.id));
        const newMsgs = older.filter((m) => !existingIds.has(m.id));
        next.set(dialogId, [...newMsgs, ...existing]);
        return next;
      });
    } catch (err) {
      console.error('[useTelegram] loadMore failed:', err);
    } finally {
      setIsLoadingMore(false);
    }
  }, [activeDialog, isLoadingMore, hasMoreMessages]);

  // ─── Refresh Dialogs ──────────────────────────────────────────

  const refreshDialogs = useCallback(async () => {
    try {
      const lib = await loadTelegramLib();
      const fetched = await lib.fetchDialogs(60);
      setDialogs(fetched);
    } catch (err) {
      console.error('[useTelegram] refreshDialogs failed:', err);
    }
  }, []);

  // ─── Derived ──────────────────────────────────────────────────

  const filteredDialogs = searchFilter
    ? dialogs.filter((d) => d.name.toLowerCase().includes(searchFilter.toLowerCase()))
    : dialogs;

  const messages = activeDialog ? (messageCache.get(activeDialog.id) || []) : [];

  return {
    isAuthenticated,
    authStep,
    authError,
    startLogin,
    submitAuthInput,
    logout,
    connectionStatus,
    dialogs,
    activeDialog,
    messages,
    isLoadingDialogs,
    isLoadingMessages,
    isLoadingMore,
    error,
    selectDialog,
    sendMessage,
    loadMoreMessages,
    refreshDialogs,
    searchFilter,
    setSearchFilter,
    filteredDialogs,
    hasMoreMessages,
  };
}
