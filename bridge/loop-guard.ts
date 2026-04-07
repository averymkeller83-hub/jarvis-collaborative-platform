/**
 * LoopGuard — prevents degenerate agent behavior.
 * Adapted from OpenJarvis loop_guard.py with 4 detection strategies:
 *
 * 1. Hash tracking — SHA-256 of tool+args, blocks after N identical calls
 * 2. Ping-pong detection — catches A-B-A-B cycling patterns
 * 3. Turn budget — hard limit on inference iterations
 * 4. Token budget — hard limit on cumulative token spend
 */

import { bus } from './event-bus';

export interface LoopGuardConfig {
  /** Max identical tool calls before blocking (default: 3) */
  maxIdenticalCalls: number;
  /** Max turns (inference iterations) per conversation (default: 25) */
  maxTurns: number;
  /** Max cumulative tokens before kill (default: 500_000) */
  maxTokens: number;
  /** Ping-pong pattern length to detect (default: 3) */
  pingPongWindow: number;
  /** Warn N calls before blocking (default: 1) */
  warnBeforeBlock: number;
}

const DEFAULT_CONFIG: LoopGuardConfig = {
  maxIdenticalCalls: 3,
  maxTurns: 25,
  maxTokens: 500_000,
  pingPongWindow: 3,
  warnBeforeBlock: 1,
};

interface CallRecord {
  hash: string;
  toolName: string;
  timestamp: number;
}

export interface GuardCheckResult {
  allowed: boolean;
  reason?: string;
  warning?: string;
}

/** Per-conversation guard state */
class ConversationGuard {
  readonly conversationId: string;
  private callHashes = new Map<string, number>(); // hash → count
  private callSequence: string[] = [];             // ordered tool call names
  private turnCount = 0;
  private totalTokens = 0;
  private config: LoopGuardConfig;

  constructor(conversationId: string, config: LoopGuardConfig) {
    this.conversationId = conversationId;
    this.config = config;
  }

  /** Record a new turn (inference iteration) */
  recordTurn(): GuardCheckResult {
    this.turnCount++;

    if (this.turnCount > this.config.maxTurns) {
      const reason = `Turn budget exceeded: ${this.turnCount}/${this.config.maxTurns}`;
      bus.emit('guard.budget.exceeded', {
        conversationId: this.conversationId,
        budgetType: 'turns',
        current: this.turnCount,
        limit: this.config.maxTurns,
        reason,
      });
      return { allowed: false, reason };
    }

    if (this.turnCount === this.config.maxTurns - this.config.warnBeforeBlock) {
      const warning = `Approaching turn limit: ${this.turnCount}/${this.config.maxTurns}`;
      bus.emit('guard.warning', {
        conversationId: this.conversationId,
        warningType: 'turns',
        warning,
      });
      return { allowed: true, warning };
    }

    return { allowed: true };
  }

  /** Record token usage */
  recordTokens(tokens: number): GuardCheckResult {
    this.totalTokens += tokens;

    if (this.totalTokens > this.config.maxTokens) {
      const reason = `Token budget exceeded: ${this.totalTokens.toLocaleString()}/${this.config.maxTokens.toLocaleString()}`;
      bus.emit('guard.budget.exceeded', {
        conversationId: this.conversationId,
        budgetType: 'tokens',
        current: this.totalTokens,
        limit: this.config.maxTokens,
        reason,
      });
      return { allowed: false, reason };
    }

    return { allowed: true };
  }

  /** Check a tool call for degenerate patterns */
  async checkToolCall(toolName: string, args: string): Promise<GuardCheckResult> {
    // 1. Hash tracking
    const hash = await this.computeHash(`${toolName}:${args}`);
    const count = (this.callHashes.get(hash) ?? 0) + 1;
    this.callHashes.set(hash, count);

    if (count > this.config.maxIdenticalCalls) {
      const reason = `Identical call repeated ${count} times: ${toolName}`;
      bus.emit('guard.blocked', {
        conversationId: this.conversationId,
        strategy: 'hash',
        toolName,
        count,
        reason,
      });
      return { allowed: false, reason };
    }

    if (count === this.config.maxIdenticalCalls - this.config.warnBeforeBlock + 1) {
      bus.emit('guard.warning', {
        conversationId: this.conversationId,
        warningType: 'identical_calls',
        toolName,
        count,
      });
    }

    // 2. Ping-pong detection
    this.callSequence.push(toolName);
    const pingPongResult = this.detectPingPong();
    if (pingPongResult) {
      bus.emit('guard.blocked', {
        conversationId: this.conversationId,
        strategy: 'ping_pong',
        pattern: pingPongResult,
        reason: `Ping-pong pattern detected: ${pingPongResult}`,
      });
      return { allowed: false, reason: `Ping-pong loop detected: ${pingPongResult}` };
    }

    return { allowed: true };
  }

  /** Detect A-B-A-B or A-B-C-A-B-C cycling */
  private detectPingPong(): string | null {
    const seq = this.callSequence;
    const window = this.config.pingPongWindow;

    // Need at least 2 full cycles to detect
    if (seq.length < window * 2) return null;

    // Check if the last N calls repeat the pattern before them
    const recent = seq.slice(-window);
    const prior = seq.slice(-window * 2, -window);

    if (recent.every((v, i) => v === prior[i])) {
      return recent.join(' → ');
    }

    return null;
  }

  private async computeHash(input: string): Promise<string> {
    const encoder = new TextEncoder();
    const data = encoder.encode(input);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  /** Get current stats */
  getStats() {
    return {
      conversationId: this.conversationId,
      turns: this.turnCount,
      totalTokens: this.totalTokens,
      uniqueToolCalls: this.callHashes.size,
      totalToolCalls: this.callSequence.length,
    };
  }
}

export class LoopGuard {
  private guards = new Map<string, ConversationGuard>();
  private config: LoopGuardConfig;

  constructor(config?: Partial<LoopGuardConfig>) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /** Get or create guard for a conversation */
  private getGuard(conversationId: string): ConversationGuard {
    if (!this.guards.has(conversationId)) {
      this.guards.set(conversationId, new ConversationGuard(conversationId, this.config));
    }
    return this.guards.get(conversationId)!;
  }

  /** Record a new turn for a conversation */
  recordTurn(conversationId: string): GuardCheckResult {
    return this.getGuard(conversationId).recordTurn();
  }

  /** Record token usage for a conversation */
  recordTokens(conversationId: string, tokens: number): GuardCheckResult {
    return this.getGuard(conversationId).recordTokens(tokens);
  }

  /** Check a tool call for degenerate patterns */
  checkToolCall(conversationId: string, toolName: string, args: string): Promise<GuardCheckResult> {
    return this.getGuard(conversationId).checkToolCall(toolName, args);
  }

  /** Get stats for a conversation */
  getStats(conversationId: string) {
    return this.guards.get(conversationId)?.getStats() ?? null;
  }

  /** Clean up guard state for a completed conversation */
  cleanup(conversationId: string): void {
    this.guards.delete(conversationId);
  }

  /** Update config at runtime */
  updateConfig(config: Partial<LoopGuardConfig>): void {
    this.config = { ...this.config, ...config };
  }
}

/** Singleton instance for the bridge */
export const loopGuard = new LoopGuard();
