/**
 * Obsidian Sync Module
 *
 * Periodically pulls data from the Jarvis Worker API and writes organized
 * markdown files into the local Obsidian vault for offline browsing.
 *
 * Usage: Imported and started by bridge/server.ts when JARVIS_AUTH_TOKEN is set.
 */

import { join } from 'path';
import { mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, watch } from 'fs';
import type { FSWatcher } from 'fs';

const VAULT_PATH = join(process.env.HOME || '~', 'Documents', 'Obsidian Vault');
const JARVIS_DIR = join(VAULT_PATH, 'Jarvis');
const STATE_FILE = join(JARVIS_DIR, '.sync-state.json');
const API_BASE = 'https://avery-keller.net/api';
const SYNC_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes

const DIRS = ['Research', 'Agents', 'Activity', 'Conversations', 'Knowledge', 'Decisions', 'Daily'] as const;
const KNOWLEDGE_DIR = join(JARVIS_DIR, 'Knowledge');
const KNOWLEDGE_MAX_CHARS = 4000;

interface SyncState {
  [entityId: string]: string; // id → updated_at ISO
}

export class ObsidianSync {
  private token: string;
  private passphrase: string | null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private state: SyncState = {};
  private knowledgeCache: string = '';
  private knowledgeWatcher: FSWatcher | null = null;

  constructor(token: string, passphrase?: string | null) {
    this.token = token;
    this.passphrase = passphrase ?? null;
  }

  start() {
    try {
      this.ensureDirs();
    } catch (err) {
      console.error('[ObsidianSync] Failed to create vault directories:', err);
      return;
    }

    this.loadState();
    this.refreshKnowledgeCache();
    this.watchKnowledge();
    console.log(`[ObsidianSync] Syncing to ${JARVIS_DIR}`);

    // Run immediately, then on interval
    this.sync().catch((err) => {
      console.error('[ObsidianSync] Initial sync failed:', err);
    });
    this.timer = setInterval(() => {
      this.sync().catch((err) => {
        console.error('[ObsidianSync] Scheduled sync failed:', err);
      });
    }, SYNC_INTERVAL_MS);
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.knowledgeWatcher) {
      this.knowledgeWatcher.close();
      this.knowledgeWatcher = null;
    }
    console.log('[ObsidianSync] Stopped');
  }

  // ─── Knowledge Base ───────────────────────────────────────────────

  /** Returns cached vault knowledge block for injection into system prompts */
  getCachedKnowledge(): string {
    return this.knowledgeCache;
  }

  /** Reads all .md files from Knowledge/ and builds a context block */
  private refreshKnowledgeCache() {
    try {
      if (!existsSync(KNOWLEDGE_DIR)) {
        // Create it if missing so the watcher can be set up
        try {
          mkdirSync(KNOWLEDGE_DIR, { recursive: true });
          console.log('[ObsidianSync] Created missing Knowledge/ directory');
        } catch (mkdirErr) {
          console.error('[ObsidianSync] Failed to create Knowledge/ directory:', mkdirErr);
        }
        this.knowledgeCache = '';
        return;
      }

      const files = readdirSync(KNOWLEDGE_DIR).filter((f) => f.endsWith('.md') && !f.startsWith('_'));
      if (files.length === 0) {
        this.knowledgeCache = '';
        return;
      }

      let totalChars = 0;
      const entries: string[] = [];

      for (const file of files.sort()) {
        if (totalChars >= KNOWLEDGE_MAX_CHARS) break;

        try {
          let content = readFileSync(join(KNOWLEDGE_DIR, file), 'utf-8');

          // Strip YAML frontmatter
          if (content.startsWith('---')) {
            const endIdx = content.indexOf('---', 3);
            if (endIdx !== -1) {
              content = content.slice(endIdx + 3).trim();
            }
          }

          if (!content) continue;

          const name = file.replace('.md', '');
          const remaining = KNOWLEDGE_MAX_CHARS - totalChars;
          const trimmed = content.length > remaining ? content.slice(0, remaining) + '...' : content;

          entries.push(`## ${name}\n${trimmed}`);
          totalChars += trimmed.length;
        } catch (readErr) {
          console.error(`[ObsidianSync] Failed to read Knowledge file ${file}:`, readErr);
        }
      }

      if (entries.length === 0) {
        this.knowledgeCache = '';
        return;
      }

      this.knowledgeCache = `\n\n<vault_knowledge>\n${entries.join('\n\n')}\n</vault_knowledge>`;
      console.log(`[ObsidianSync] Knowledge cache loaded: ${files.length} files, ${totalChars} chars`);
    } catch (err) {
      console.error('[ObsidianSync] Failed to refresh knowledge cache:', err);
      this.knowledgeCache = '';
    }
  }

  /** Watches Knowledge/ for changes and refreshes cache */
  private watchKnowledge() {
    try {
      // Ensure directory exists before watching
      if (!existsSync(KNOWLEDGE_DIR)) {
        try {
          mkdirSync(KNOWLEDGE_DIR, { recursive: true });
        } catch (mkdirErr) {
          console.error('[ObsidianSync] Cannot create Knowledge/ for watcher:', mkdirErr);
          return;
        }
      }

      let debounce: ReturnType<typeof setTimeout> | null = null;

      this.knowledgeWatcher = watch(KNOWLEDGE_DIR, (_event, filename) => {
        if (!filename?.endsWith('.md')) return;

        // Debounce rapid changes (e.g. editor auto-save)
        if (debounce) clearTimeout(debounce);
        debounce = setTimeout(() => {
          console.log(`[ObsidianSync] Knowledge file changed: ${filename}`);
          this.refreshKnowledgeCache();
        }, 500);
      });

      console.log('[ObsidianSync] Watching Knowledge/ for changes');
    } catch (err) {
      console.error('[ObsidianSync] Failed to watch Knowledge/:', err);
    }
  }

  // ─── Core Sync ───────────────────────────────────────────────────

  private async sync() {
    const start = Date.now();
    const results = await Promise.allSettled([
      this.syncResearch(),
      this.syncAgents(),
      this.syncActivities(),
      this.syncConversations(),
    ]);

    // Log failures
    let hasFailures = false;
    for (const r of results) {
      if (r.status === 'rejected') {
        hasFailures = true;
        console.error('[ObsidianSync] Sync error:', r.reason);
      }
    }

    this.generateIndex();
    this.saveState();

    const elapsed = ((Date.now() - start) / 1000).toFixed(1);
    if (hasFailures) {
      console.warn(`[ObsidianSync] Sync finished with errors in ${elapsed}s`);
    } else {
      console.log(`[ObsidianSync] Sync completed successfully in ${elapsed}s`);
    }
  }

  // ─── Auth Refresh ─────────────────────────────────────────────────

  /** Re-authenticates using passphrase when token expires */
  private async refreshToken(): Promise<boolean> {
    if (!this.passphrase) {
      console.error('[ObsidianSync] Auth token expired and no JARVIS_PASSPHRASE available for refresh');
      return false;
    }

    try {
      const res = await fetch(`${API_BASE}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passphrase: this.passphrase }),
      });

      if (!res.ok) {
        console.error(`[ObsidianSync] Token refresh failed: login returned ${res.status}`);
        return false;
      }

      const data = (await res.json()) as { token: string };
      this.token = data.token;
      console.log('[ObsidianSync] Token refreshed successfully');
      return true;
    } catch (err) {
      console.error('[ObsidianSync] Token refresh error:', err);
      return false;
    }
  }

  // ─── Research ────────────────────────────────────────────────────

  private async syncResearch() {
    const items = await this.get('/research');
    if (!Array.isArray(items)) return;

    for (const item of items) {
      const key = `research:${item.id}`;
      if (this.state[key] === item.updated_at) continue;

      const filename = this.sanitize(item.title || `research-${item.id}`);
      const tags = (item.tags || []).map((t: string) => `"${t}"`).join(', ');

      const md = [
        '---',
        `type: research`,
        `title: "${(item.title || 'Untitled Research').replace(/"/g, '\\"')}"`,
        `created: "${item.created_at || ''}"`,
        `tags: [${tags}]`,
        `id: "${item.id}"`,
        `status: "${item.status || 'new'}"`,
        `source: "${item.source || ''}"`,
        `updated: "${item.updated_at || ''}"`,
        '---',
        '',
        `# ${item.title || 'Untitled Research'}`,
        '',
        item.summary ? `> ${item.summary}` : '',
        '',
        item.content || '',
        '',
        '*Synced from Jarvis Dashboard*',
      ]
        .filter((line) => line !== undefined)
        .join('\n');

      this.writeFile('Research', `${filename}.md`, md);
      this.state[key] = item.updated_at;
    }
  }

  // ─── Agents ──────────────────────────────────────────────────────

  private async syncAgents() {
    const agents = await this.get('/agents');
    if (!Array.isArray(agents)) return;

    for (const agent of agents) {
      const key = `agent:${agent.id}`;
      if (this.state[key] === agent.updated_at) continue;

      // Fetch memories for this agent
      let memories: { key: string; content: string }[] = [];
      try {
        memories = await this.get(`/agents/${agent.id}/memories`);
        if (!Array.isArray(memories)) memories = [];
      } catch (err) {
        console.error(`[ObsidianSync] Failed to fetch memories for agent ${agent.id}:`, err);
        memories = [];
      }

      const filename = this.sanitize(agent.name || `agent-${agent.id}`);
      const memSection = memories.length
        ? '## Memories\n\n' + memories.map((m) => `- **${m.key}**: ${m.content}`).join('\n')
        : '';

      const md = [
        '---',
        `type: agent`,
        `title: "${(agent.name || 'Unnamed Agent').replace(/"/g, '\\"')}"`,
        `created: "${agent.created_at || agent.updated_at || ''}"`,
        `tags: [agent, "${agent.status || 'idle'}"]`,
        `id: "${agent.id}"`,
        `status: "${agent.status || 'idle'}"`,
        `model: "${agent.model || ''}"`,
        `updated: "${agent.updated_at || ''}"`,
        '---',
        '',
        `# ${agent.name || 'Unnamed Agent'}`,
        '',
        agent.system_prompt ? `## System Prompt\n\n${agent.system_prompt}` : '',
        '',
        agent.current_task ? `## Current Task\n\n${agent.current_task}` : '',
        '',
        memSection,
        '',
        '*Synced from Jarvis Dashboard*',
      ]
        .filter((line) => line !== undefined)
        .join('\n');

      this.writeFile('Agents', `${filename}.md`, md);
      this.state[key] = agent.updated_at;
    }
  }

  // ─── Activities ──────────────────────────────────────────────────

  private async syncActivities() {
    const activities = await this.get('/activities?limit=500');
    if (!Array.isArray(activities)) return;

    // Group by date
    const byDate = new Map<string, any[]>();
    for (const act of activities) {
      const date = (act.created_at || '').slice(0, 10) || 'unknown';
      if (!byDate.has(date)) byDate.set(date, []);
      byDate.get(date)!.push(act);
    }

    for (const [date, entries] of byDate) {
      const key = `activity:${date}`;
      // Always overwrite activity logs (they append)
      const lines = entries
        .sort((a: any, b: any) => (a.created_at || '').localeCompare(b.created_at || ''))
        .map((e: any) => {
          const time = (e.created_at || '').slice(11, 19) || '??:??:??';
          const severity = e.severity ? `[${e.severity}]` : '';
          const actor = e.actor ? `**${e.actor}**` : '';
          return `- \`${time}\` ${severity} ${actor} ${e.description || e.type || ''}`.trim();
        });

      const md = [
        '---',
        `type: activity`,
        `title: "Activity Log — ${date}"`,
        `created: "${date}"`,
        `tags: [activity, daily-log]`,
        `date: "${date}"`,
        `entries: ${entries.length}`,
        '---',
        '',
        `# Activity — ${date}`,
        '',
        ...lines,
        '',
        '*Synced from Jarvis Dashboard*',
      ].join('\n');

      this.writeFile('Activity', `${date}.md`, md);
      this.state[key] = new Date().toISOString();
    }
  }

  // ─── Conversations ───────────────────────────────────────────────

  private async syncConversations() {
    const convos = await this.get('/conversations');
    if (!Array.isArray(convos)) return;

    for (const convo of convos) {
      const key = `conversation:${convo.id}`;
      if (this.state[key] === convo.updated_at) continue;

      // Fetch full conversation with messages
      let full: any;
      try {
        full = await this.get(`/conversations/${convo.id}`);
      } catch (err) {
        console.error(`[ObsidianSync] Failed to fetch conversation ${convo.id}:`, err);
        continue;
      }

      const msgs = full.messages || [];
      const filename = this.sanitize(convo.title || `conversation-${convo.id}`);

      const transcript = msgs
        .map((m: any) => {
          const role = m.role === 'user' ? 'You' : 'Jarvis';
          return `### ${role}\n\n${m.content || ''}`;
        })
        .join('\n\n---\n\n');

      const md = [
        '---',
        `type: conversation`,
        `title: "${(convo.title || 'Untitled Conversation').replace(/"/g, '\\"')}"`,
        `created: "${convo.created_at || ''}"`,
        `tags: [conversation]`,
        `id: "${convo.id}"`,
        `messages: ${msgs.length}`,
        `updated: "${convo.updated_at || ''}"`,
        '---',
        '',
        `# ${convo.title || 'Untitled Conversation'}`,
        '',
        transcript || '*No messages*',
        '',
        '*Synced from Jarvis Dashboard*',
      ].join('\n');

      this.writeFile('Conversations', `${filename}.md`, md);
      this.state[key] = convo.updated_at;
    }
  }

  // ─── Index ───────────────────────────────────────────────────────

  private generateIndex() {
    const sections: string[] = ['# Jarvis Dashboard', '', `*Last synced: ${new Date().toLocaleString()}*`, ''];

    for (const dir of DIRS) {
      const dirPath = join(JARVIS_DIR, dir);
      if (!existsSync(dirPath)) continue;

      const files = this.listDir(dirPath).filter((f) => f.endsWith('.md') && !f.startsWith('_'));
      if (files.length === 0) continue;

      sections.push(`## ${dir}`, '');
      for (const file of files.sort()) {
        const name = file.replace('.md', '');
        sections.push(`- [[${dir}/${name}]]`);
      }
      sections.push('');
    }

    sections.push('*Synced from Jarvis Dashboard*');
    writeFileSync(join(JARVIS_DIR, '_Index.md'), sections.join('\n'), 'utf-8');
  }

  // ─── Helpers ─────────────────────────────────────────────────────

  private async get(path: string): Promise<any> {
    const res = await fetch(`${API_BASE}${path}`, {
      headers: { Authorization: `Bearer ${this.token}` },
    });

    // Handle auth failures with token refresh
    if (res.status === 401 || res.status === 403) {
      console.warn(`[ObsidianSync] Auth failed (${res.status}) for ${path}, attempting token refresh...`);
      const refreshed = await this.refreshToken();
      if (refreshed) {
        // Retry with new token
        const retryRes = await fetch(`${API_BASE}${path}`, {
          headers: { Authorization: `Bearer ${this.token}` },
        });
        if (!retryRes.ok) {
          throw new Error(`[ObsidianSync] API ${path} returned ${retryRes.status} after token refresh`);
        }
        return retryRes.json();
      }
      throw new Error(`[ObsidianSync] Auth failed for ${path} and token refresh unavailable`);
    }

    if (!res.ok) {
      throw new Error(`[ObsidianSync] API ${path} returned ${res.status}`);
    }
    return res.json();
  }

  private ensureDirs() {
    mkdirSync(JARVIS_DIR, { recursive: true });
    for (const dir of DIRS) {
      const dirPath = join(JARVIS_DIR, dir);
      mkdirSync(dirPath, { recursive: true });
    }
    console.log(`[ObsidianSync] Vault directories ensured: ${DIRS.join(', ')}`);
  }

  private loadState() {
    try {
      if (existsSync(STATE_FILE)) {
        this.state = JSON.parse(readFileSync(STATE_FILE, 'utf-8'));
      }
    } catch (err) {
      console.error('[ObsidianSync] Failed to load sync state, starting fresh:', err);
      this.state = {};
    }
  }

  private saveState() {
    try {
      writeFileSync(STATE_FILE, JSON.stringify(this.state, null, 2), 'utf-8');
    } catch (err) {
      console.error('[ObsidianSync] Failed to save state:', err);
    }
  }

  private writeFile(dir: string, filename: string, content: string) {
    try {
      writeFileSync(join(JARVIS_DIR, dir, filename), content, 'utf-8');
    } catch (err) {
      console.error(`[ObsidianSync] Failed to write ${dir}/${filename}:`, err);
    }
  }

  private sanitize(name: string): string {
    return name
      .replace(/[/\\:*?"<>|]/g, '-')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 100);
  }

  private listDir(dirPath: string): string[] {
    try {
      return readdirSync(dirPath) as string[];
    } catch (err) {
      console.error(`[ObsidianSync] Failed to list directory ${dirPath}:`, err);
      return [];
    }
  }
}
