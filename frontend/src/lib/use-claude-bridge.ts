import { useCallback, useEffect, useRef, useState } from 'react';
import { CLAUDE_BRIDGE_WS_URL } from './constants';

type Status = 'disconnected' | 'connecting' | 'connected';

export interface UseClaudeBridgeReturn {
  isAvailable: boolean;
  status: Status;
  sendMessage: (conversationId: string, message: string, systemPrompt?: string, teamsEnabled?: boolean, agentId?: string) => void;
  streamingText: string;
  isStreaming: boolean;
  error: string | null;
  retry: () => void;
}

export function useClaudeBridge(): UseClaudeBridgeReturn {
  const [status, setStatus] = useState<Status>('disconnected');
  const [streamingText, setStreamingText] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cleanup = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.onopen = null;
      wsRef.current.onmessage = null;
      wsRef.current.onclose = null;
      wsRef.current.onerror = null;
      wsRef.current.close();
      wsRef.current = null;
    }
  }, []);

  const connect = useCallback(() => {
    cleanup();
    setStatus('connecting');
    setError(null);

    let ws: WebSocket;
    try {
      ws = new WebSocket(CLAUDE_BRIDGE_WS_URL);
    } catch {
      setStatus('disconnected');
      return;
    }
    wsRef.current = ws;

    ws.onopen = () => {
      // Wait for { type: "connected" } from bridge
    };

    ws.onmessage = (ev) => {
      let data: any;
      try {
        data = JSON.parse(ev.data);
      } catch {
        return;
      }

      if (data.type === 'connected') {
        setStatus('connected');
        return;
      }

      if (data.type === 'content_delta' && data.text) {
        setStreamingText((prev) => prev + data.text);
        return;
      }

      if (data.type === 'content_replace' && data.text !== undefined) {
        setStreamingText(data.text);
        return;
      }

      if (data.type === 'message_stop') {
        setIsStreaming(false);
        return;
      }

      if (data.type === 'error') {
        setError(data.message || 'Bridge error');
        setIsStreaming(false);
        return;
      }
    };

    ws.onclose = () => {
      setStatus('disconnected');
      wsRef.current = null;
      // Auto-reconnect after 5s (silent — no error shown)
      reconnectTimerRef.current = setTimeout(() => {
        connect();
      }, 5000);
    };

    ws.onerror = () => {
      // Graceful — bridge just isn't running
      setStatus('disconnected');
      cleanup();
      // Retry silently after 5s
      reconnectTimerRef.current = setTimeout(() => {
        connect();
      }, 5000);
    };
  }, [cleanup]);

  useEffect(() => {
    connect();
    return cleanup;
  }, [connect, cleanup]);

  const sendMessage = useCallback(
    (conversationId: string, message: string, systemPrompt?: string, teamsEnabled?: boolean, agentId?: string) => {
      if (!wsRef.current || status !== 'connected') return;
      setStreamingText('');
      setIsStreaming(true);
      setError(null);

      // Include auth token so bridge can persist messages
      const token = localStorage.getItem('jarvis_token');

      const payload: Record<string, unknown> = {
        type: 'chat.send',
        conversationId,
        message,
        authToken: token || undefined,
      };
      if (systemPrompt) payload.systemPrompt = systemPrompt;
      if (teamsEnabled) payload.teamsEnabled = true;
      if (agentId) payload.agentId = agentId;
      wsRef.current.send(JSON.stringify(payload));
    },
    [status],
  );

  const retry = useCallback(() => {
    connect();
  }, [connect]);

  return {
    isAvailable: status === 'connected',
    status,
    sendMessage,
    streamingText,
    isStreaming,
    error,
    retry,
  };
}
