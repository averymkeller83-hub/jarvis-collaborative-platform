import { useCallback, useEffect, useRef, useState } from 'react';
import { OPENCLAW_WS_URL, OPENCLAW_AUTH_TOKEN } from './constants';

type Status = 'disconnected' | 'connecting' | 'connected';

export interface UseOpenClawReturn {
  isAvailable: boolean;
  status: Status;
  sendMessage: (text: string) => void;
  response: string;
  isStreaming: boolean;
  error: string | null;
  retry: () => void;
}

let reqCounter = 10; // start above handshake IDs

function getOrCreateDevice() {
  const key = 'openclaw_device_v1';
  const existing = localStorage.getItem(key);
  if (existing) return JSON.parse(existing);

  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 32);
  const device = { id, publicKey: id, secretKey: '' };
  localStorage.setItem(key, JSON.stringify(device));
  return device;
}

export function useOpenClaw(): UseOpenClawReturn {
  const [status, setStatus] = useState<Status>('disconnected');
  const [response, setResponse] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const deviceRef = useRef(getOrCreateDevice());

  const cleanup = useCallback(() => {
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
      ws = new WebSocket(OPENCLAW_WS_URL);
    } catch {
      setStatus('disconnected');
      setError('Failed to create WebSocket');
      return;
    }
    wsRef.current = ws;

    ws.onopen = () => {
      // Wait for connect.challenge from gateway
    };

    ws.onmessage = (ev) => {
      let data: any;
      try {
        data = JSON.parse(ev.data);
      } catch {
        return;
      }

      // Handle connect challenge
      if (data?.type === 'event' && data?.event === 'connect.challenge') {
        const { nonce, ts } = data.payload || {};
        const connectReq = {
          type: 'req',
          id: '1',
          method: 'connect',
          params: {
            minProtocol: 3,
            maxProtocol: 3,
            client: {
              id: 'jarvis-dashboard',
              version: '0.1.0',
              platform: 'web',
              mode: 'operator',
            },
            role: 'operator',
            scopes: ['operator.read', 'operator.write'],
            caps: [],
            commands: [],
            permissions: {},
            auth: { token: OPENCLAW_AUTH_TOKEN },
            locale: 'en-US',
            userAgent: navigator.userAgent,
            device: {
              id: deviceRef.current.id,
              publicKey: deviceRef.current.publicKey,
              signature: '',
              signedAt: typeof ts === 'number' ? ts : Date.now(),
              nonce,
            },
          },
        };
        ws.send(JSON.stringify(connectReq));
        return;
      }

      // Handle connect response
      if (data?.type === 'res' && data?.id === '1') {
        if (data.ok) {
          setStatus('connected');
        } else {
          setStatus('disconnected');
          setError(`Handshake failed: ${data.error ? JSON.stringify(data.error) : 'unknown'}`);
          cleanup();
        }
        return;
      }

      // Handle chat streaming events
      if (data?.type === 'event' && data?.event === 'chat') {
        const { delta, complete } = data.payload || {};
        if (delta) {
          setResponse((prev) => prev + delta);
        }
        if (complete) {
          setIsStreaming(false);
        }
      }
    };

    ws.onclose = () => {
      setStatus('disconnected');
      wsRef.current = null;
    };

    ws.onerror = () => {
      setStatus('disconnected');
      setError('WebSocket connection failed — is OpenClaw running?');
      cleanup();
    };
  }, [cleanup]);

  // Connect on mount
  useEffect(() => {
    connect();
    return cleanup;
  }, [connect, cleanup]);

  const sendMessage = useCallback((text: string) => {
    if (!wsRef.current || status !== 'connected') return;
    setResponse('');
    setIsStreaming(true);
    setError(null);

    const id = String(++reqCounter);
    const req = {
      type: 'req',
      id,
      method: 'chat.send',
      params: {
        sessionKey: 'main',
        input: text,
      },
    };
    wsRef.current.send(JSON.stringify(req));
  }, [status]);

  const retry = useCallback(() => {
    connect();
  }, [connect]);

  return {
    isAvailable: status === 'connected',
    status,
    sendMessage,
    response,
    isStreaming,
    error,
    retry,
  };
}
