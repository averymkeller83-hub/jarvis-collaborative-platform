/**
 * OpenClaw Gateway Connection
 *
 * Connects to the OpenClaw gateway WebSocket at ws://127.0.0.1:18789,
 * authenticates with the token from gateway.json, and bridges Telegram
 * messages through the JARVIS Claude pipeline.
 *
 * Features:
 * - Reconnection with exponential backoff (30s base, 5min max)
 * - Graceful degradation when OpenClaw is unavailable
 * - Telegram messages processed through Claude with JARVIS identity
 * - Exchanges saved to Obsidian memory tagged with channel: telegram
 */

import { readFileSync } from 'fs';
import { join } from 'path';
import { getJarvisSystemPrompt } from './jarvis-identity';
import type { JarvisPromptContext } from './jarvis-identity';
import { getRelevantMemories } from './memory-retrieval';
import { saveExchange } from './conversation-memory';
import { bus } from './event-bus';

// ─── Config ─────────────────────────────────────────────────────────

const OPENCLAW_CONFIG_PATH = join(
  process.env.HOME || '~',
  'Documents',
  'openclaw-sandbox',
  'config',
  'gateway.json',
);

const CLAUDE_BIN = process.env.CLAUDE_BIN || `${process.env.HOME}/.local/bin/claude`;

/** Base reconnect delay in ms */
const RECONNECT_BASE_MS = 30_000;
/** Maximum reconnect delay in ms */
const RECONNECT_MAX_MS = 5 * 60 * 1000;

// Clean env for subprocess
const cleanEnv = { ...process.env };
delete cleanEnv.CLAUDECODE;
delete cleanEnv.CLAUDE_CODE_ENTRYPOINT;

// ─── Types ──────────────────────────────────────────────────────────

interface GatewayConfig {
  gateway: {
    bind: string;
    port: number;
    auth: {
      enabled: boolean;
      token: string;
    };
  };
  channels?: {
    telegram?: {
      enabled?: boolean;
    };
  };
}

interface OpenClawMessage {
  type: string;
  channel?: string;
  from?: string;
  text?: string;
  chat_id?: string | number;
  message_id?: string | number;
  reply_to?: string | number;
  [key: string]: unknown;
}

export interface OpenClawGatewayOptions {
  /** Callback to broadcast events to the dashboard WebSocket */
  onDashboardEvent?: (data: string) => void;
  /** Auth token for the Worker API (memory persistence) */
  authToken?: string;
  /** Vault knowledge context injector */
  getVaultKnowledge?: () => string;
}

// ─── Gateway Class ──────────────────────────────────────────────────

export class OpenClawGateway {
  private ws: WebSocket | null = null;
  private config: GatewayConfig | null = null;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private isShuttingDown = false;
  private connected = false;
  private onDashboardEvent: (data: string) => void;
  private authToken?: string;
  private getVaultKnowledge: () => string;
  /** Maps telegram chat_id → claude session ID for multi-turn */
  private sessionMap = new Map<string, string>();
  /** Track active processing to avoid double-send */
  private activeProcessing = new Set<string>();

  constructor(opts: OpenClawGatewayOptions = {}) {
    this.onDashboardEvent = opts.onDashboardEvent || (() => {});
    this.authToken = opts.authToken;
    this.getVaultKnowledge = opts.getVaultKnowledge || (() => '');
  }

  // ─── Lifecycle ──────────────────────────────────────────────────

  /** Start the gateway connection. Reads config and connects. */
  start(): void {
    this.isShuttingDown = false;
    this.config = this.loadConfig();

    if (!this.config) {
      console.warn('[OpenClaw] Gateway config not found — Telegram integration disabled');
      return;
    }

    if (!this.config.gateway.auth.token) {
      console.warn('[OpenClaw] No auth token in gateway config — cannot connect');
      return;
    }

    console.log(`[OpenClaw] Connecting to gateway at ws://${this.config.gateway.bind}:${this.config.gateway.port}`);
    this.connect();
  }

  /** Stop the gateway connection and prevent reconnection. */
  stop(): void {
    this.isShuttingDown = true;

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    if (this.ws) {
      try {
        this.ws.close(1000, 'Bridge shutting down');
      } catch {}
      this.ws = null;
    }

    this.connected = false;
    console.log('[OpenClaw] Gateway connection stopped');
  }

  /** Whether the gateway is currently connected. */
  isConnected(): boolean {
    return this.connected;
  }

  // ─── Config ─────────────────────────────────────────────────────

  private loadConfig(): GatewayConfig | null {
    try {
      const raw = readFileSync(OPENCLAW_CONFIG_PATH, 'utf-8');
      return JSON.parse(raw) as GatewayConfig;
    } catch (err) {
      console.warn(`[OpenClaw] Failed to read config from ${OPENCLAW_CONFIG_PATH}:`, err);
      return null;
    }
  }

  // ─── WebSocket Connection ───────────────────────────────────────

  private connect(): void {
    if (this.isShuttingDown || !this.config) return;

    const { bind, port, auth } = this.config.gateway;
    const url = `ws://${bind}:${port}`;

    try {
      this.ws = new WebSocket(url);

      this.ws.onopen = () => {
        console.log('[OpenClaw] WebSocket connected');

        // Authenticate
        this.ws?.send(JSON.stringify({
          type: 'auth',
          token: auth.token,
        }));

        this.connected = true;
        this.reconnectAttempts = 0;

        // Notify dashboard
        this.onDashboardEvent(JSON.stringify({
          type: 'openclaw_status',
          connected: true,
          timestamp: new Date().toISOString(),
        }));

        bus.emit('chat.session.created', {
          source: 'openclaw',
          message: 'OpenClaw gateway connected',
        });
      };

      this.ws.onmessage = (event) => {
        this.handleMessage(String(event.data));
      };

      this.ws.onclose = (event) => {
        this.connected = false;
        console.log(`[OpenClaw] WebSocket closed (code=${event.code}, reason="${event.reason || 'none'}")`);

        // Notify dashboard
        this.onDashboardEvent(JSON.stringify({
          type: 'openclaw_status',
          connected: false,
          timestamp: new Date().toISOString(),
        }));

        // Schedule reconnect unless shutting down
        if (!this.isShuttingDown) {
          this.scheduleReconnect();
        }
      };

      this.ws.onerror = (event) => {
        console.error('[OpenClaw] WebSocket error:', event);
        // onclose will fire after onerror, which handles reconnect
      };
    } catch (err) {
      console.error('[OpenClaw] Failed to create WebSocket connection:', err);
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.isShuttingDown || this.reconnectTimer) return;

    this.reconnectAttempts++;
    const delay = Math.min(
      RECONNECT_BASE_MS * Math.pow(2, this.reconnectAttempts - 1),
      RECONNECT_MAX_MS,
    );

    console.log(`[OpenClaw] Reconnecting in ${(delay / 1000).toFixed(0)}s (attempt ${this.reconnectAttempts})`);

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  // ─── Message Handling ───────────────────────────────────────────

  private handleMessage(raw: string): void {
    let msg: OpenClawMessage;
    try {
      msg = JSON.parse(raw);
    } catch {
      console.warn('[OpenClaw] Received non-JSON message:', raw.slice(0, 100));
      return;
    }

    // Handle auth responses
    if (msg.type === 'auth_ok') {
      console.log('[OpenClaw] Authenticated successfully');
      return;
    }

    if (msg.type === 'auth_error') {
      console.error('[OpenClaw] Authentication failed:', msg.text || 'unknown error');
      return;
    }

    // Handle incoming Telegram messages
    if (msg.type === 'message' && msg.channel === 'telegram' && msg.text) {
      this.handleTelegramMessage(msg);
      return;
    }

    // Log other message types for debugging
    console.log(`[OpenClaw] Received: type=${msg.type}, channel=${msg.channel || 'none'}`);
  }

  private async handleTelegramMessage(msg: OpenClawMessage): Promise<void> {
    const chatId = String(msg.chat_id || msg.from || 'unknown');
    const conversationId = `telegram-${chatId}`;
    const text = msg.text!;

    // Prevent concurrent processing for same chat
    if (this.activeProcessing.has(conversationId)) {
      console.log(`[OpenClaw] Skipping — already processing message for ${conversationId}`);
      return;
    }

    this.activeProcessing.add(conversationId);

    console.log(`[OpenClaw] Telegram message from ${chatId}: "${text.slice(0, 80)}"`);

    // Notify dashboard about incoming Telegram message
    this.onDashboardEvent(JSON.stringify({
      type: 'telegram_message',
      from: msg.from,
      text: text.slice(0, 200),
      chat_id: chatId,
      timestamp: new Date().toISOString(),
    }));

    bus.emit('chat.message.received', {
      conversationId,
      message: text,
      source: 'telegram',
      channel: 'telegram',
    });

    try {
      // Retrieve relevant memories
      let memoryContext = '';
      try {
        memoryContext = getRelevantMemories(text, 5);
      } catch (err) {
        console.error('[OpenClaw] Memory retrieval failed:', err);
      }

      // Build JARVIS system prompt for Telegram channel
      const jarvisContext: JarvisPromptContext = {
        channel: 'telegram',
        memories: memoryContext || undefined,
        projects: this.getRecentActivitySummary(),
      };

      const systemPrompt = getJarvisSystemPrompt(jarvisContext)
        + this.getVaultKnowledge();

      // Build Claude CLI args
      const args = [CLAUDE_BIN, '-p', text, '--output-format', 'text'];

      if (systemPrompt.trim()) {
        args.push('--system-prompt', systemPrompt);
      }

      // Resume existing session for multi-turn
      const existingSessionId = this.sessionMap.get(conversationId);
      if (existingSessionId) {
        args.push('--resume', existingSessionId);
      }

      console.log(`[OpenClaw] Spawning Claude for ${conversationId}${existingSessionId ? ' (resume)' : ' (new)'}`);

      const proc = Bun.spawn(args, {
        stdout: 'pipe',
        stderr: 'pipe',
        env: cleanEnv,
      });

      const response = await new Response(proc.stdout).text();
      const stderr = await new Response(proc.stderr).text();
      const exitCode = await proc.exited;

      if (exitCode !== 0 || !response.trim()) {
        const errorMsg = stderr.trim().slice(0, 200) || `Claude process exited with code ${exitCode}`;
        console.error(`[OpenClaw] Claude failed for ${conversationId}:`, errorMsg);

        // Send error response back to Telegram
        this.sendToTelegram(chatId, 'I apologize, sir — I encountered a technical difficulty. Please try again momentarily.', msg.message_id);
        return;
      }

      const cleanResponse = response.trim();

      // Send response back to Telegram via OpenClaw
      this.sendToTelegram(chatId, cleanResponse, msg.message_id);

      // Save exchange to Obsidian memory with channel: telegram tag
      try {
        saveExchange(conversationId, text, cleanResponse, 'telegram');
        console.log(`[OpenClaw] Saved telegram exchange to Obsidian vault for ${conversationId}`);
      } catch (err) {
        console.error('[OpenClaw] Failed to save exchange to Obsidian:', err);
      }

      bus.emit('chat.response.complete', {
        conversationId,
        responseLength: cleanResponse.length,
        channel: 'telegram',
      });

      console.log(`[OpenClaw] Response sent to Telegram (${cleanResponse.length} chars)`);
    } catch (err) {
      console.error(`[OpenClaw] Error processing Telegram message:`, err);
      this.sendToTelegram(chatId, 'I regret to inform you — something went wrong on my end. I shall endeavor to do better next time.', msg.message_id);
    } finally {
      this.activeProcessing.delete(conversationId);
    }
  }

  // ─── Outbound ───────────────────────────────────────────────────

  private sendToTelegram(chatId: string, text: string, replyTo?: string | number): void {
    if (!this.ws || !this.connected) {
      console.warn('[OpenClaw] Cannot send — not connected');
      return;
    }

    try {
      this.ws.send(JSON.stringify({
        type: 'send',
        channel: 'telegram',
        chat_id: chatId,
        text,
        reply_to: replyTo,
      }));
    } catch (err) {
      console.error('[OpenClaw] Failed to send response to Telegram:', err);
    }
  }

  // ─── Helpers ────────────────────────────────────────────────────

  private getRecentActivitySummary(): string | undefined {
    const sessions = Array.from(this.sessionMap.keys());
    const parts: string[] = [];
    if (sessions.length > 0) {
      parts.push(`${sessions.length} active Telegram conversation(s)`);
    }
    return parts.length > 0 ? parts.join(', ') : undefined;
  }
}
