/**
 * Typed EventBus — decoupled pub/sub for bridge internals.
 * Inspired by OpenJarvis EventBus (50+ event types, thread-safe dispatch).
 *
 * All bridge components subscribe here instead of calling wsSend() directly.
 */

export type EventType =
  // Agent lifecycle
  | 'agent.turn.start'
  | 'agent.turn.end'
  | 'agent.spawn'
  | 'agent.complete'
  | 'agent.error'
  | 'agent.heartbeat'
  // Tool / action tracking
  | 'tool.call.start'
  | 'tool.call.end'
  // Chat flow
  | 'chat.message.received'
  | 'chat.response.delta'
  | 'chat.response.complete'
  | 'chat.session.created'
  // Memory
  | 'memory.extracted'
  | 'memory.saved'
  | 'memory.context.injected'
  // Trace
  | 'trace.step'
  | 'trace.complete'
  // Loop guard
  | 'guard.warning'
  | 'guard.blocked'
  | 'guard.budget.exceeded'
  // Swarm
  | 'swarm.init'
  | 'swarm.status'
  | 'swarm.agent.update'
  | 'swarm.stopped'
  // Learning (future)
  | 'learning.triggered'
  | 'learning.config.evolved'
  // System
  | 'system.error'
  | 'ws.broadcast';

export interface EventPayload {
  type: EventType;
  timestamp: string;
  [key: string]: unknown;
}

type EventHandler = (payload: EventPayload) => void;

export class EventBus {
  private listeners = new Map<EventType, Set<EventHandler>>();
  private wildcardListeners = new Set<EventHandler>();
  private eventLog: EventPayload[] = [];
  private maxLogSize: number;

  constructor(opts?: { maxLogSize?: number }) {
    this.maxLogSize = opts?.maxLogSize ?? 1000;
  }

  /** Subscribe to a specific event type */
  on(event: EventType, handler: EventHandler): () => void {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(handler);

    // Return unsubscribe function
    return () => {
      this.listeners.get(event)?.delete(handler);
    };
  }

  /** Subscribe to ALL events (for logging, tracing, etc.) */
  onAny(handler: EventHandler): () => void {
    this.wildcardListeners.add(handler);
    return () => {
      this.wildcardListeners.delete(handler);
    };
  }

  /** Emit an event to all subscribers */
  emit(event: EventType, data: Record<string, unknown> = {}): void {
    const payload: EventPayload = {
      type: event,
      timestamp: new Date().toISOString(),
      ...data,
    };

    // Append to rolling log
    this.eventLog.push(payload);
    if (this.eventLog.length > this.maxLogSize) {
      this.eventLog.shift();
    }

    // Dispatch to specific listeners
    const handlers = this.listeners.get(event);
    if (handlers) {
      for (const handler of handlers) {
        try {
          handler(payload);
        } catch (err) {
          console.error(`[EventBus] Handler error for ${event}:`, err);
        }
      }
    }

    // Dispatch to wildcard listeners
    for (const handler of this.wildcardListeners) {
      try {
        handler(payload);
      } catch (err) {
        console.error(`[EventBus] Wildcard handler error for ${event}:`, err);
      }
    }
  }

  /** Get recent events (for debugging / dashboard) */
  getRecentEvents(limit = 50): EventPayload[] {
    return this.eventLog.slice(-limit);
  }

  /** Get events filtered by type */
  getEventsByType(event: EventType, limit = 50): EventPayload[] {
    return this.eventLog
      .filter((e) => e.type === event)
      .slice(-limit);
  }

  /** Count listeners for a given event */
  listenerCount(event: EventType): number {
    return (this.listeners.get(event)?.size ?? 0) + this.wildcardListeners.size;
  }

  /** Remove all listeners */
  clear(): void {
    this.listeners.clear();
    this.wildcardListeners.clear();
  }
}

/** Singleton instance for the bridge */
export const bus = new EventBus();
