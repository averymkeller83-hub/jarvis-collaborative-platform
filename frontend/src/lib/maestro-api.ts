import type {
  MaestroStatus,
  MaestroSession,
  MaestroSettings,
  MaestroSessionDetail,
  MaestroHistoryEntry,
  MaestroStats,
} from '@/types/maestro';

const MAESTRO_BRIDGE_URL = import.meta.env.VITE_MAESTRO_BRIDGE_URL || 'http://localhost:18790';

async function maestroRequest<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${MAESTRO_BRIDGE_URL}${path}`, options);
  if (!res.ok) {
    const error = await res.text().catch(() => '');
    throw new Error(error || `Maestro request failed: ${res.status}`);
  }
  return res.json();
}

export function getMaestroStatus(): Promise<MaestroStatus> {
  return maestroRequest('/maestro/status');
}

export function getMaestroSessions(): Promise<MaestroSession[]> {
  return maestroRequest('/maestro/sessions');
}

export function getMaestroSettings(): Promise<MaestroSettings> {
  return maestroRequest('/maestro/settings');
}

export function getMaestroSessionDetail(id: string): Promise<MaestroSessionDetail> {
  return maestroRequest(`/maestro/session/${encodeURIComponent(id)}`);
}

export function getMaestroSessionHistory(id: string): Promise<MaestroHistoryEntry[]> {
  return maestroRequest(`/maestro/session/${encodeURIComponent(id)}/history`);
}

export function getMaestroStats(): Promise<MaestroStats> {
  return maestroRequest('/maestro/stats');
}

export function sendMaestroCommand(sessionId: string, command: string): Promise<{ success: boolean }> {
  return maestroRequest(`/maestro/session/${encodeURIComponent(sessionId)}/send`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ command }),
  });
}

export function interruptMaestroSession(sessionId: string): Promise<{ success: boolean }> {
  return maestroRequest(`/maestro/session/${encodeURIComponent(sessionId)}/interrupt`, {
    method: 'POST',
  });
}
