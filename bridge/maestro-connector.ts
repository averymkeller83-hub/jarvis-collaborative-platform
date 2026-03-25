/**
 * Maestro Connector
 *
 * Reads Maestro's local data files and discovers its web server
 * for proxying control operations (send commands, interrupt sessions).
 *
 * Data directory: ~/Library/Application Support/maestro-dev/
 */

import { Database } from 'bun:sqlite';

const HOME = process.env.HOME || '/Users/averykeller';
const MAESTRO_DATA_DIR = `${HOME}/Library/Application Support/maestro-dev`;
const SESSIONS_FILE = `${MAESTRO_DATA_DIR}/maestro-sessions.json`;
const SETTINGS_FILE = `${MAESTRO_DATA_DIR}/maestro-settings.json`;
const STATS_DB_FILE = `${MAESTRO_DATA_DIR}/stats.db`;

// ─── Types ───────────────────────────────────────────────────────────

export interface MaestroSession {
  id: string;
  name: string;
  toolType: string;
  state: string;
  inputMode: string;
  cwd: string;
  groupId: string | null;
  groupName: string | null;
  groupEmoji: string | null;
  usageStats: Record<string, unknown> | null;
  activeTabId: string | null;
  aiTabs: MaestroTab[];
  bookmarked: boolean;
  parentSessionId: string | null;
  worktreeBranch: string | null;
}

export interface MaestroTab {
  id: string;
  name: string | null;
  starred: boolean;
  state: string;
  usageStats: Record<string, unknown> | null;
  createdAt?: number;
}

export interface MaestroSettings {
  activeThemeId: string;
  webAuthEnabled: boolean;
  webAuthToken: string | null;
  persistentWebLink: boolean;
  webInterfaceUseCustomPort: boolean;
  webInterfaceCustomPort: number;
  defaultShell: string;
  llmProvider: string;
  llmModel: string;
}

export interface MaestroHistoryEntry {
  summary: string;
  timestamp: number;
  type: string;
  success: boolean;
  elapsedTimeMs: number;
  contextUsage?: number;
}

export interface MaestroWebServer {
  url: string;
  token: string;
}

export interface MaestroStats {
  queryEvents: { total: number; totalDuration: number };
  byAgentType: Array<{ agentType: string; count: number; duration: number }>;
  autoRun: { total: number; completed: number; totalTasks: number };
  sessionLifecycle: { total: number; avgDuration: number };
}

// ─── File Readers ────────────────────────────────────────────────────

export async function getMaestroSessions(): Promise<MaestroSession[]> {
  try {
    const file = Bun.file(SESSIONS_FILE);
    if (!(await file.exists())) return [];
    const raw = await file.json();

    // Sessions file stores { sessions: [...] } or is an array directly
    const sessions: any[] = Array.isArray(raw) ? raw : raw?.sessions || [];

    return sessions.map((s: any) => ({
      id: s.id,
      name: s.name || 'Unnamed',
      toolType: s.toolType || 'unknown',
      state: s.state || 'idle',
      inputMode: s.inputMode || 'ai',
      cwd: s.cwd || '',
      groupId: s.groupId || null,
      groupName: null, // Groups stored separately
      groupEmoji: null,
      usageStats: s.usageStats || null,
      activeTabId: s.activeTabId || null,
      aiTabs: (s.aiTabs || []).map((t: any) => ({
        id: t.id,
        name: t.name || null,
        starred: t.starred || false,
        state: t.state || 'idle',
        usageStats: t.usageStats || null,
        createdAt: t.createdAt,
      })),
      bookmarked: s.bookmarked || false,
      parentSessionId: s.parentSessionId || null,
      worktreeBranch: s.worktreeBranch || null,
    }));
  } catch (err) {
    console.warn('[Maestro] Failed to read sessions:', err);
    return [];
  }
}

export async function getMaestroSettings(): Promise<MaestroSettings | null> {
  try {
    const file = Bun.file(SETTINGS_FILE);
    if (!(await file.exists())) return null;
    const raw = await file.json();
    return {
      activeThemeId: raw.activeThemeId || 'dracula',
      webAuthEnabled: raw.webAuthEnabled || false,
      webAuthToken: raw.webAuthToken || null,
      persistentWebLink: raw.persistentWebLink || false,
      webInterfaceUseCustomPort: raw.webInterfaceUseCustomPort || false,
      webInterfaceCustomPort: raw.webInterfaceCustomPort || 8080,
      defaultShell: raw.defaultShell || 'zsh',
      llmProvider: raw.llmProvider || 'unknown',
      llmModel: raw.llmModel || 'unknown',
    };
  } catch (err) {
    console.warn('[Maestro] Failed to read settings:', err);
    return null;
  }
}

export async function getMaestroSessionHistory(sessionId: string): Promise<MaestroHistoryEntry[]> {
  try {
    const historyPath = `${MAESTRO_DATA_DIR}/history/${sessionId}.json`;
    const file = Bun.file(historyPath);
    if (!(await file.exists())) return [];
    const raw = await file.json();
    const entries: any[] = Array.isArray(raw) ? raw : raw?.entries || [];

    return entries.map((e: any) => ({
      summary: e.summary || '',
      timestamp: e.timestamp || 0,
      type: e.type || 'USER',
      success: e.success ?? true,
      elapsedTimeMs: e.elapsedTimeMs || 0,
      contextUsage: e.contextUsage,
    }));
  } catch (err) {
    console.warn(`[Maestro] Failed to read history for ${sessionId}:`, err);
    return [];
  }
}

// ─── Web Server Discovery ────────────────────────────────────────────

let cachedWebServer: MaestroWebServer | null = null;
let cacheTimestamp = 0;
const CACHE_TTL = 30_000; // 30 seconds

export async function discoverMaestroWebServer(): Promise<MaestroWebServer | null> {
  const now = Date.now();
  if (cachedWebServer && now - cacheTimestamp < CACHE_TTL) {
    return cachedWebServer;
  }

  try {
    const settings = await getMaestroSettings();
    if (!settings) return null;

    const token = settings.webAuthToken;
    if (!token) {
      console.warn('[Maestro] No webAuthToken in settings — web server discovery unavailable');
      return null;
    }

    // Try custom port first
    if (settings.webInterfaceUseCustomPort) {
      const url = `http://localhost:${settings.webInterfaceCustomPort}`;
      const reachable = await testMaestroServer(url, token);
      if (reachable) {
        cachedWebServer = { url, token };
        cacheTimestamp = now;
        console.log(`[Maestro] Discovered web server at ${url} (custom port)`);
        return cachedWebServer;
      }
    }

    // Scan for port via lsof (Maestro is an Electron app)
    try {
      const proc = Bun.spawn(['lsof', '-i', '-P', '-n'], {
        stdout: 'pipe',
        stderr: 'pipe',
      });
      const stdout = await new Response(proc.stdout).text();
      await proc.exited;

      // Look for Electron/Maestro listening ports
      const lines = stdout.split('\n').filter(
        (l) => l.includes('LISTEN') && (l.includes('Electron') || l.includes('Maestro') || l.includes('maestro'))
      );

      for (const line of lines) {
        const portMatch = line.match(/:(\d+)\s+\(LISTEN\)/);
        if (portMatch) {
          const port = parseInt(portMatch[1], 10);
          const url = `http://localhost:${port}`;
          const reachable = await testMaestroServer(url, token);
          if (reachable) {
            cachedWebServer = { url, token };
            cacheTimestamp = now;
            console.log(`[Maestro] Discovered web server at ${url} (port scan)`);
            return cachedWebServer;
          }
        }
      }
    } catch (err) {
      console.warn('[Maestro] Port scan failed:', err);
    }

    return null;
  } catch (err) {
    console.warn('[Maestro] Web server discovery failed:', err);
    return null;
  }
}

async function testMaestroServer(url: string, token: string): Promise<boolean> {
  try {
    const res = await fetch(`${url}/${token}/api/sessions`, {
      signal: AbortSignal.timeout(2000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

// ─── Proxy to Maestro Web Server ─────────────────────────────────────

export async function proxyToMaestro(
  path: string,
  options?: RequestInit
): Promise<any | null> {
  const server = await discoverMaestroWebServer();
  if (!server) {
    console.warn('[Maestro] Cannot proxy — web server not discovered');
    return null;
  }

  try {
    const url = `${server.url}/${server.token}${path}`;
    const res = await fetch(url, {
      ...options,
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      console.warn(`[Maestro] Proxy request failed: ${res.status} ${res.statusText}`);
      return null;
    }
    return await res.json();
  } catch (err) {
    console.warn(`[Maestro] Proxy request error:`, err);
    return null;
  }
}

// ─── SQLite Stats Reader ─────────────────────────────────────────────

export function getMaestroStats(): MaestroStats {
  const empty: MaestroStats = {
    queryEvents: { total: 0, totalDuration: 0 },
    byAgentType: [],
    autoRun: { total: 0, completed: 0, totalTasks: 0 },
    sessionLifecycle: { total: 0, avgDuration: 0 },
  };

  try {
    const file = Bun.file(STATS_DB_FILE);
    // Bun.file().exists() is async but we need sync here for SQLite
    // Just try to open — it'll throw if missing
    const db = new Database(STATS_DB_FILE, { readonly: true });

    try {
      // Get table names to know what's available
      const tables = db.query("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[];
      const tableNames = new Set(tables.map((t) => t.name));

      // Query events
      if (tableNames.has('query_events')) {
        const row = db.query('SELECT COUNT(*) as total, COALESCE(SUM(duration_ms), 0) as totalDuration FROM query_events').get() as any;
        if (row) {
          empty.queryEvents = { total: row.total || 0, totalDuration: row.totalDuration || 0 };
        }

        const agentRows = db.query('SELECT agent_type as agentType, COUNT(*) as count, COALESCE(SUM(duration_ms), 0) as duration FROM query_events GROUP BY agent_type').all() as any[];
        empty.byAgentType = agentRows || [];
      }

      // Auto-run sessions
      if (tableNames.has('auto_run_sessions')) {
        const row = db.query('SELECT COUNT(*) as total, COALESCE(SUM(tasks_completed), 0) as completed, COALESCE(SUM(tasks_total), 0) as totalTasks FROM auto_run_sessions').get() as any;
        if (row) {
          empty.autoRun = { total: row.total || 0, completed: row.completed || 0, totalTasks: row.totalTasks || 0 };
        }
      }

      // Session lifecycle
      if (tableNames.has('session_lifecycle')) {
        const row = db.query('SELECT COUNT(*) as total, COALESCE(AVG(duration_ms), 0) as avgDuration FROM session_lifecycle').get() as any;
        if (row) {
          empty.sessionLifecycle = { total: row.total || 0, avgDuration: row.avgDuration || 0 };
        }
      }
    } finally {
      db.close();
    }
  } catch (err) {
    console.warn('[Maestro] Failed to read stats.db:', err);
  }

  return empty;
}
