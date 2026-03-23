import type {
  TelegramDialog,
  TelegramChatMessage,
  TelegramNewMessageUpdate,
  ConnectionStatus,
  DialogType,
} from '@/types/telegram';

const API_ID = 30451265;
const API_HASH = 'a6f3a7b45a7cafe32674cb5b4c5abac2';
const STORAGE_KEY = 'jarvis_telegram_session';

// ─── Lazy Imports (avoid crashing at module load) ───────────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let TelegramClient: any = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let StringSession: any = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let NewMessage: any = null;

async function loadGramJS() {
  if (!TelegramClient) {
    const [telegramMod, sessionMod, eventsMod] = await Promise.all([
      import('telegram'),
      import('telegram/sessions/index.js'),
      import('telegram/events/index.js'),
    ]);
    TelegramClient = telegramMod.TelegramClient;
    StringSession = sessionMod.StringSession;
    NewMessage = eventsMod.NewMessage;
  }
}

// ─── Singleton Client ───────────────────────────────────────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let client: any = null;
let meId: string = '';

// ─── Session Storage ────────────────────────────────────────────────

export function hasStoredSession(): boolean {
  return !!localStorage.getItem(STORAGE_KEY);
}

function getStoredSession(): string {
  return localStorage.getItem(STORAGE_KEY) || '';
}

function saveSession(session: string) {
  localStorage.setItem(STORAGE_KEY, session);
}

function clearSession() {
  localStorage.removeItem(STORAGE_KEY);
}

// ─── Auth Flow ──────────────────────────────────────────────────────

export type AuthStep = 'idle' | 'connecting' | 'phone' | 'code' | 'password' | 'done' | 'error';

type AuthListener = (step: AuthStep, error?: string) => void;
const authListeners = new Set<AuthListener>();
let currentAuthStep: AuthStep = 'idle';
let currentAuthError: string | undefined;
let pendingResolve: ((value: string) => void) | null = null;

function setAuthStep(step: AuthStep, err?: string) {
  currentAuthStep = step;
  currentAuthError = err;
  authListeners.forEach((fn) => fn(step, err));
}

export function getAuthStep(): AuthStep {
  return currentAuthStep;
}

export function onAuthStepChange(listener: AuthListener): () => void {
  authListeners.add(listener);
  listener(currentAuthStep, currentAuthError);
  return () => { authListeners.delete(listener); };
}

/** User submits phone / code / password from the UI */
export function submitAuthInput(value: string) {
  if (pendingResolve) {
    const resolve = pendingResolve;
    pendingResolve = null;
    resolve(value);
  }
}

/** Start the interactive login flow. UI subscribes to auth step changes. */
export async function startLogin(): Promise<void> {
  await loadGramJS();
  setAuthStep('connecting');

  const authClient = new TelegramClient(
    new StringSession(''),
    API_ID,
    API_HASH,
    { connectionRetries: 5, useWSS: true }
  );

  try {
    await authClient.connect();

    await authClient.start({
      phoneNumber: () =>
        new Promise<string>((resolve) => {
          pendingResolve = resolve;
          setAuthStep('phone');
        }),
      phoneCode: () =>
        new Promise<string>((resolve) => {
          pendingResolve = resolve;
          setAuthStep('code');
        }),
      password: () =>
        new Promise<string>((resolve) => {
          pendingResolve = resolve;
          setAuthStep('password');
        }),
      onError: (err: Error) => {
        console.error('[Telegram Auth]', err);
        // Show error but stay on current step so user can retry
        setAuthStep(currentAuthStep, err.message);
        // GramJS: return true = STOP, return false = RETRY
        return false;
      },
    });

    // Success — save session
    const sessionStr = authClient.session.save() as unknown as string;
    saveSession(sessionStr);

    // Set as active client
    client = authClient;
    const me = await authClient.getMe();
    meId = me.id.toString();

    setAuthStep('done');
    setConnectionStatus('connected');
  } catch (err) {
    console.error('[Telegram Auth] failed:', err);
    setAuthStep('error', err instanceof Error ? err.message : 'Login failed');
  }
}

/** Disconnect and clear stored session */
export function logout() {
  clearSession();
  try { client?.disconnect(); } catch { /* ignore */ }
  client = null;
  meId = '';
  setConnectionStatus('disconnected');
  setAuthStep('idle');
}

// ─── Connect with Stored Session ────────────────────────────────────

export async function getTelegramClient() {
  await loadGramJS();

  if (client?.connected) return client;

  const sessionStr = getStoredSession();
  if (!sessionStr) {
    throw new Error('NOT_AUTHENTICATED');
  }

  client = new TelegramClient(
    new StringSession(sessionStr),
    API_ID,
    API_HASH,
    { connectionRetries: 5, useWSS: true }
  );
  await client.connect();

  try {
    const me = await client.getMe();
    meId = me.id.toString();
  } catch {
    // Session expired or invalid
    client = null;
    clearSession();
    throw new Error('NOT_AUTHENTICATED');
  }

  return client;
}

export function getMyId(): string {
  return meId;
}

// ─── Connection Status ──────────────────────────────────────────────

type StatusListener = (status: ConnectionStatus) => void;
const statusListeners = new Set<StatusListener>();
let currentStatus: ConnectionStatus = 'disconnected';

function setConnectionStatus(status: ConnectionStatus) {
  currentStatus = status;
  statusListeners.forEach((fn) => fn(status));
}

export function getConnectionStatus(): ConnectionStatus {
  return currentStatus;
}

export function onConnectionStatus(listener: StatusListener): () => void {
  statusListeners.add(listener);
  listener(currentStatus);
  return () => { statusListeners.delete(listener); };
}

// ─── Helpers ────────────────────────────────────────────────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function getPeerId(entity: any): string {
  if (!entity) return '';
  if (entity.id) return entity.id.toString();
  return '';
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function getDialogType(entity: any): DialogType {
  if (!entity) return 'user';
  const className = entity.className;
  if (className === 'User') return entity.bot ? 'bot' : 'user';
  if (className === 'Chat') return 'group';
  if (className === 'Channel') return entity.megagroup ? 'supergroup' : 'channel';
  return 'user';
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function getEntityName(entity: any): string {
  if (!entity) return 'Unknown';
  if (entity.title) return entity.title;
  const parts = [entity.firstName, entity.lastName].filter(Boolean);
  return parts.length > 0 ? parts.join(' ') : 'Unknown';
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function getMediaLabel(msg: any): string | undefined {
  if (!msg.media) return undefined;
  const className = msg.media.className;
  if (className === 'MessageMediaPhoto') return '[Photo]';
  if (className === 'MessageMediaDocument') {
    const doc = msg.media.document;
    if (doc) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const isVideo = doc.attributes?.some((a: any) => a.className === 'DocumentAttributeVideo');
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const isSticker = doc.attributes?.some((a: any) => a.className === 'DocumentAttributeSticker');
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const isAudio = doc.attributes?.some((a: any) => a.className === 'DocumentAttributeAudio');
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const isGif = doc.attributes?.some((a: any) => a.className === 'DocumentAttributeAnimated');
      if (isSticker) return '[Sticker]';
      if (isGif) return '[GIF]';
      if (isVideo) return '[Video]';
      if (isAudio) return '[Voice Message]';
    }
    return '[File]';
  }
  if (className === 'MessageMediaGeo' || className === 'MessageMediaGeoLive') return '[Location]';
  if (className === 'MessageMediaContact') return '[Contact]';
  if (className === 'MessageMediaPoll') return '[Poll]';
  if (className === 'MessageMediaWebPage') return undefined; // has text usually
  return '[Media]';
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapMessage(msg: any, selfId: string): TelegramChatMessage {
  const senderId = msg.senderId?.toString() || msg.fromId?.userId?.toString() || '';
  const isOutgoing = msg.out ?? (senderId === selfId);
  const mediaLabel = getMediaLabel(msg);
  const text = msg.message || mediaLabel || '';

  return {
    id: msg.id,
    senderId,
    senderName: '',
    isOutgoing,
    text,
    date: msg.date,
    isService: !!msg.action,
    mediaLabel,
  };
}

// ─── Fetch Dialogs ──────────────────────────────────────────────────

export async function fetchDialogs(limit = 40): Promise<TelegramDialog[]> {
  const cl = await getTelegramClient();
  setConnectionStatus('connected');
  const dialogs = await cl.getDialogs({ limit });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return dialogs.map((d: any) => {
    const entity = d.entity;
    const lastMsg = d.message;
    const mediaLabel = lastMsg ? getMediaLabel(lastMsg) : undefined;
    const lastText = lastMsg?.message || mediaLabel || '';

    return {
      id: getPeerId(entity),
      name: getEntityName(entity),
      type: getDialogType(entity),
      lastMessage: lastText,
      lastMessageDate: lastMsg?.date || 0,
      unreadCount: d.unreadCount || 0,
      isOutgoing: lastMsg?.out ?? false,
      entity,
    } satisfies TelegramDialog;
  });
}

// ─── Fetch Messages ─────────────────────────────────────────────────

export async function fetchMessages(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  peer: any,
  limit = 50,
  offsetId?: number
): Promise<TelegramChatMessage[]> {
  const cl = await getTelegramClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const opts: any = { limit };
  if (offsetId) opts.offsetId = offsetId;

  const msgs = await cl.getMessages(peer, opts);
  const selfId = meId;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const senderNames = new Map<string, string>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  msgs.forEach((m: any) => {
    if (m.sender) {
      const sid = getPeerId(m.sender);
      if (sid && !senderNames.has(sid)) {
        senderNames.set(sid, getEntityName(m.sender));
      }
    }
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mapped = msgs.map((m: any) => {
    const cm = mapMessage(m, selfId);
    cm.senderName = senderNames.get(cm.senderId) || (cm.isOutgoing ? 'You' : '');
    return cm;
  });

  return mapped.reverse();
}

// ─── Send Message ───────────────────────────────────────────────────

export async function sendMessageToPeer(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  peer: any,
  message: string
): Promise<TelegramChatMessage> {
  const cl = await getTelegramClient();
  const result = await cl.sendMessage(peer, { message });
  const cm = mapMessage(result, meId);
  cm.senderName = 'You';
  return cm;
}

// ─── Real-Time Updates ──────────────────────────────────────────────

type UpdateCallback = (update: TelegramNewMessageUpdate) => void;

export async function subscribeToUpdates(callback: UpdateCallback): Promise<() => void> {
  const cl = await getTelegramClient();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const handler = async (event: any) => {
    const msg = event.message;
    if (!msg) return;

    let peerId: string;
    if (msg.peerId?.channelId) {
      peerId = msg.peerId.channelId.toString();
    } else if (msg.peerId?.chatId) {
      peerId = msg.peerId.chatId.toString();
    } else if (msg.peerId?.userId) {
      const userId = msg.peerId.userId.toString();
      peerId = userId === meId ? (msg.senderId?.toString() || userId) : userId;
    } else {
      peerId = '';
    }

    const cm = mapMessage(msg, meId);
    if (msg.sender) {
      cm.senderName = getEntityName(msg.sender);
    } else if (cm.isOutgoing) {
      cm.senderName = 'You';
    }

    callback({ peerId, message: cm });
  };

  const event = new NewMessage({});
  cl.addEventHandler(handler, event);

  return () => {
    try { cl.removeEventHandler(handler, event); } catch { /* ignore */ }
  };
}

// ─── Mark as Read ───────────────────────────────────────────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function markAsRead(peer: any): Promise<void> {
  const cl = await getTelegramClient();
  try {
    await cl.markAsRead(peer);
  } catch {
    // Some peers may not support this
  }
}
