/**
 * TraceCollector — records every step of agent execution.
 * Adapted from OpenJarvis TraceCollector + TraceStore.
 *
 * Subscribes to EventBus events and builds structured traces.
 * Persists completed traces to the Worker API.
 */

import { bus, type EventPayload } from './event-bus';

export type StepType =
  | 'route'       // model/agent selection
  | 'retrieve'    // memory/context retrieval
  | 'generate'    // LLM inference call
  | 'tool_call'   // tool execution
  | 'respond'     // final response delivery
  | 'memory'      // memory extraction/save
  | 'guard';      // loop guard check

export interface TraceStep {
  step_type: StepType;
  timestamp: string;
  duration_ms?: number;
  input?: string;
  output?: string;
  metadata?: Record<string, unknown>;
}

export interface Trace {
  id: string;
  agent_id?: string;
  conversation_id: string;
  query: string;
  steps: TraceStep[];
  total_turns: number;
  total_tokens: number;
  tool_calls_count: number;
  memories_extracted: number;
  success: boolean;
  error?: string;
  started_at: string;
  completed_at?: string;
  duration_ms?: number;
  feedback_score?: number;
}

/** Active trace being built for a conversation */
class ActiveTrace {
  trace: Trace;
  private stepStartTimes = new Map<string, number>();

  constructor(conversationId: string, query: string, agentId?: string) {
    this.trace = {
      id: `trace-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      agent_id: agentId,
      conversation_id: conversationId,
      query,
      steps: [],
      total_turns: 0,
      total_tokens: 0,
      tool_calls_count: 0,
      memories_extracted: 0,
      success: false,
      started_at: new Date().toISOString(),
    };
  }

  addStep(step: TraceStep): void {
    this.trace.steps.push(step);
  }

  startTimedStep(key: string): void {
    this.stepStartTimes.set(key, Date.now());
  }

  endTimedStep(key: string, step: Omit<TraceStep, 'duration_ms'>): void {
    const startTime = this.stepStartTimes.get(key);
    const duration_ms = startTime ? Date.now() - startTime : undefined;
    this.stepStartTimes.delete(key);
    this.trace.steps.push({ ...step, duration_ms });
  }

  complete(success: boolean, error?: string): Trace {
    this.trace.success = success;
    this.trace.error = error;
    this.trace.completed_at = new Date().toISOString();
    this.trace.duration_ms = new Date(this.trace.completed_at).getTime() -
      new Date(this.trace.started_at).getTime();
    return this.trace;
  }
}

export class TraceCollector {
  private activeTraces = new Map<string, ActiveTrace>();
  private workerApiBase: string;
  private completedTraces: Trace[] = [];
  private maxLocalTraces: number;
  private unsubscribers: Array<() => void> = [];

  constructor(opts: { workerApiBase: string; maxLocalTraces?: number }) {
    this.workerApiBase = opts.workerApiBase;
    this.maxLocalTraces = opts.maxLocalTraces ?? 500;
    this.subscribe();
  }

  /** Wire up EventBus subscriptions */
  private subscribe(): void {
    this.unsubscribers.push(
      bus.on('chat.message.received', (e) => this.onMessageReceived(e)),
      bus.on('agent.turn.start', (e) => this.onTurnStart(e)),
      bus.on('agent.turn.end', (e) => this.onTurnEnd(e)),
      bus.on('tool.call.start', (e) => this.onToolCallStart(e)),
      bus.on('tool.call.end', (e) => this.onToolCallEnd(e)),
      bus.on('memory.context.injected', (e) => this.onMemoryInjected(e)),
      bus.on('memory.extracted', (e) => this.onMemoryExtracted(e)),
      bus.on('chat.response.complete', (e) => this.onResponseComplete(e)),
      bus.on('agent.error', (e) => this.onAgentError(e)),
      bus.on('guard.blocked', (e) => this.onGuardBlocked(e)),
      bus.on('guard.warning', (e) => this.onGuardWarning(e)),
      bus.on('guard.budget.exceeded', (e) => this.onGuardBudgetExceeded(e)),
    );
  }

  // ─── Event Handlers ────────────────────────────────────────────────

  private onMessageReceived(e: EventPayload): void {
    const convId = e.conversationId as string;
    const query = e.message as string;
    const agentId = e.agentId as string | undefined;
    const active = new ActiveTrace(convId, query, agentId);
    this.activeTraces.set(convId, active);

    active.addStep({
      step_type: 'route',
      timestamp: e.timestamp,
      metadata: { agentId, conversationId: convId },
    });
  }

  private onTurnStart(e: EventPayload): void {
    const convId = e.conversationId as string;
    const active = this.activeTraces.get(convId);
    if (!active) return;

    active.trace.total_turns++;
    active.startTimedStep(`turn-${active.trace.total_turns}`);
  }

  private onTurnEnd(e: EventPayload): void {
    const convId = e.conversationId as string;
    const active = this.activeTraces.get(convId);
    if (!active) return;

    const tokens = (e.input_tokens as number || 0) + (e.output_tokens as number || 0);
    active.trace.total_tokens += tokens;

    active.endTimedStep(`turn-${active.trace.total_turns}`, {
      step_type: 'generate',
      timestamp: e.timestamp,
      metadata: {
        input_tokens: e.input_tokens,
        output_tokens: e.output_tokens,
        cache_read_tokens: e.cache_read_tokens,
      },
    });
  }

  private onToolCallStart(e: EventPayload): void {
    const convId = e.conversationId as string;
    const active = this.activeTraces.get(convId);
    if (!active) return;

    active.trace.tool_calls_count++;
    const toolKey = `tool-${active.trace.tool_calls_count}`;
    active.startTimedStep(toolKey);
  }

  private onToolCallEnd(e: EventPayload): void {
    const convId = e.conversationId as string;
    const active = this.activeTraces.get(convId);
    if (!active) return;

    const toolKey = `tool-${active.trace.tool_calls_count}`;
    active.endTimedStep(toolKey, {
      step_type: 'tool_call',
      timestamp: e.timestamp,
      input: e.toolName as string,
      output: (e.result as string)?.slice(0, 500),
      metadata: {
        toolName: e.toolName,
        success: e.success,
      },
    });
  }

  private onMemoryInjected(e: EventPayload): void {
    const convId = e.conversationId as string;
    const active = this.activeTraces.get(convId);
    if (!active) return;

    active.addStep({
      step_type: 'retrieve',
      timestamp: e.timestamp,
      metadata: {
        source: e.source,
        memoryCount: e.count,
      },
    });
  }

  private onMemoryExtracted(e: EventPayload): void {
    const convId = e.conversationId as string;
    const active = this.activeTraces.get(convId);
    if (!active) return;

    active.trace.memories_extracted += (e.count as number) || 1;
    active.addStep({
      step_type: 'memory',
      timestamp: e.timestamp,
      metadata: {
        keys: e.keys,
        count: e.count,
      },
    });
  }

  private onResponseComplete(e: EventPayload): void {
    const convId = e.conversationId as string;
    const active = this.activeTraces.get(convId);
    if (!active) return;

    active.addStep({
      step_type: 'respond',
      timestamp: e.timestamp,
      output: (e.responseLength as number)?.toString(),
      metadata: {
        responseLength: e.responseLength,
        sessionId: e.sessionId,
      },
    });

    const trace = active.complete(true);
    this.finalizeTrace(trace, e.authToken as string | undefined);
  }

  private onAgentError(e: EventPayload): void {
    const convId = e.conversationId as string;
    const active = this.activeTraces.get(convId);
    if (!active) return;

    const trace = active.complete(false, e.error as string);
    this.finalizeTrace(trace, e.authToken as string | undefined);
  }

  private onGuardBlocked(e: EventPayload): void {
    const convId = e.conversationId as string;
    const active = this.activeTraces.get(convId);
    if (!active) return;

    active.addStep({
      step_type: 'guard',
      timestamp: e.timestamp,
      metadata: {
        action: 'blocked',
        strategy: e.strategy,
        reason: e.reason,
      },
    });
  }

  private onGuardWarning(e: EventPayload): void {
    const convId = e.conversationId as string;
    const active = this.activeTraces.get(convId);
    if (!active) return;

    active.addStep({
      step_type: 'guard',
      timestamp: e.timestamp,
      metadata: {
        action: 'warning',
        warningType: e.warningType,
        warning: e.warning,
      },
    });
  }

  private onGuardBudgetExceeded(e: EventPayload): void {
    const convId = e.conversationId as string;
    const active = this.activeTraces.get(convId);
    if (!active) return;

    active.addStep({
      step_type: 'guard',
      timestamp: e.timestamp,
      metadata: {
        action: 'budget_exceeded',
        budgetType: e.budgetType,
        current: e.current,
        limit: e.limit,
      },
    });

    const trace = active.complete(false, e.reason as string);
    this.finalizeTrace(trace, e.authToken as string | undefined);
  }

  // ─── Trace Finalization ────────────────────────────────────────────

  private async finalizeTrace(trace: Trace, authToken?: string): Promise<void> {
    this.activeTraces.delete(trace.conversation_id);

    // Keep local copy
    this.completedTraces.push(trace);
    if (this.completedTraces.length > this.maxLocalTraces) {
      this.completedTraces.shift();
    }

    // Persist to Worker API
    await this.persistTrace(trace, authToken);

    // Emit completion event
    bus.emit('trace.complete', {
      traceId: trace.id,
      conversationId: trace.conversation_id,
      agentId: trace.agent_id,
      success: trace.success,
      turns: trace.total_turns,
      tokens: trace.total_tokens,
      toolCalls: trace.tool_calls_count,
      durationMs: trace.duration_ms,
    });

    console.log(
      `[Trace] ${trace.id} complete — ` +
      `${trace.total_turns} turns, ${trace.total_tokens.toLocaleString()} tokens, ` +
      `${trace.tool_calls_count} tool calls, ${trace.duration_ms}ms` +
      (trace.success ? '' : ` [FAILED: ${trace.error}]`)
    );
  }

  private async persistTrace(trace: Trace, authToken?: string): Promise<void> {
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) headers['Authorization'] = `Bearer ${authToken}`;

      await fetch(`${this.workerApiBase}/traces`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          id: trace.id,
          agent_id: trace.agent_id,
          conversation_id: trace.conversation_id,
          query: trace.query.slice(0, 2000),
          steps: JSON.stringify(trace.steps),
          total_turns: trace.total_turns,
          total_tokens: trace.total_tokens,
          tool_calls_count: trace.tool_calls_count,
          memories_extracted: trace.memories_extracted,
          success: trace.success,
          error: trace.error,
          started_at: trace.started_at,
          completed_at: trace.completed_at,
          duration_ms: trace.duration_ms,
        }),
      });
    } catch (err) {
      console.error(`[Trace] Failed to persist trace ${trace.id}:`, err);
    }
  }

  // ─── Query API ─────────────────────────────────────────────────────

  /** Get all completed traces (local cache) */
  getTraces(limit = 50): Trace[] {
    return this.completedTraces.slice(-limit);
  }

  /** Get traces for a specific agent */
  getTracesByAgent(agentId: string, limit = 50): Trace[] {
    return this.completedTraces
      .filter((t) => t.agent_id === agentId)
      .slice(-limit);
  }

  /** Get the active trace for a conversation (in-progress) */
  getActiveTrace(conversationId: string): Trace | null {
    return this.activeTraces.get(conversationId)?.trace ?? null;
  }

  /** Compute summary stats from local traces */
  getSummaryStats(): {
    totalTraces: number;
    successRate: number;
    avgTurns: number;
    avgTokens: number;
    avgDurationMs: number;
    topTools: Array<{ name: string; count: number }>;
  } {
    const traces = this.completedTraces;
    if (traces.length === 0) {
      return { totalTraces: 0, successRate: 0, avgTurns: 0, avgTokens: 0, avgDurationMs: 0, topTools: [] };
    }

    const successful = traces.filter((t) => t.success).length;
    const totalTurns = traces.reduce((sum, t) => sum + t.total_turns, 0);
    const totalTokens = traces.reduce((sum, t) => sum + t.total_tokens, 0);
    const totalDuration = traces.reduce((sum, t) => sum + (t.duration_ms ?? 0), 0);

    // Count tool usage across all traces
    const toolCounts = new Map<string, number>();
    for (const trace of traces) {
      for (const step of trace.steps) {
        if (step.step_type === 'tool_call' && step.metadata?.toolName) {
          const name = step.metadata.toolName as string;
          toolCounts.set(name, (toolCounts.get(name) ?? 0) + 1);
        }
      }
    }

    const topTools = Array.from(toolCounts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    return {
      totalTraces: traces.length,
      successRate: successful / traces.length,
      avgTurns: totalTurns / traces.length,
      avgTokens: totalTokens / traces.length,
      avgDurationMs: totalDuration / traces.length,
      topTools,
    };
  }

  /** Clean up */
  destroy(): void {
    for (const unsub of this.unsubscribers) {
      unsub();
    }
    this.unsubscribers = [];
    this.activeTraces.clear();
  }
}
