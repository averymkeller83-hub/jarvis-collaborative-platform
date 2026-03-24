// REST API wrapper — replaces Tauri invoke() calls
import type { Project, Agent, Conversation, Message, Activity, PendingApproval, SystemStatus, Task, TaskStep, Memory, ResearchSession, Notification } from '@/types';

const API_BASE = '/api';

// In-memory only — token is cleared on every page refresh
let _token: string | null = null;

export function getToken(): string | null {
  return _token;
}

export function setToken(token: string): void {
  _token = token;
}

export function clearToken(): void {
  _token = null;
}

function authHeaders(): Record<string, string> {
  const token = getToken();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return headers;
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: authHeaders(),
    ...options,
  });
  if (res.status === 401) {
    clearToken();
    window.location.href = '/login';
    throw new Error('Unauthorized');
  }
  if (!res.ok) {
    const error = await res.text();
    throw new Error(error || `Request failed: ${res.status}`);
  }
  return res.json();
}

// Auth
export async function login(passphrase: string): Promise<{ token: string }> {
  const res = await fetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passphrase }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({ error: 'Login failed' }));
    throw new Error(data.error || 'Login failed');
  }
  const data = await res.json();
  setToken(data.token);
  return data;
}

export async function verifyToken(): Promise<boolean> {
  const token = getToken();
  if (!token) return false;
  try {
    const res = await fetch(`${API_BASE}/auth/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    });
    if (!res.ok) return false;
    const data = await res.json();
    return data.valid === true;
  } catch {
    return false;
  }
}

// Projects
export async function getProjects(): Promise<Project[]> {
  return request('/projects');
}

export async function getProject(id: string): Promise<Project | null> {
  return request(`/projects/${id}`);
}

export async function createProject(req: { name: string; path: string; description?: string; teams_enabled?: number }): Promise<Project> {
  return request('/projects', { method: 'POST', body: JSON.stringify(req) });
}

export async function updateProject(id: string, req: Partial<Project>): Promise<Project> {
  return request(`/projects/${id}`, { method: 'PATCH', body: JSON.stringify(req) });
}

export async function deleteProject(id: string): Promise<void> {
  return request(`/projects/${id}`, { method: 'DELETE' });
}

// Agents
export async function getAgents(projectId?: string, status?: string): Promise<Agent[]> {
  const params = new URLSearchParams();
  if (projectId) params.set('projectId', projectId);
  if (status) params.set('status', status);
  const qs = params.toString();
  return request(`/agents${qs ? `?${qs}` : ''}`);
}

export async function getAgent(id: string): Promise<Agent | null> {
  return request(`/agents/${id}`);
}

export async function getAgentsSummary(): Promise<{ total: number; working: number; idle: number; stale: number; error: number }> {
  return request('/agents/summary');
}

export async function spawnAgent(req: {
  project_id?: string;
  name: string;
  task?: string;
  skill?: string;
  system_prompt?: string;
  skills?: string[];
}): Promise<Agent> {
  return request('/agents', { method: 'POST', body: JSON.stringify(req) });
}

export async function updateAgent(id: string, patch: {
  name?: string;
  display_name?: string;
  system_prompt?: string;
  skills?: string[];
  current_task?: string;
  status?: string;
}): Promise<Agent> {
  return request(`/agents/${id}`, { method: 'PATCH', body: JSON.stringify(patch) });
}

export async function killAgent(id: string): Promise<void> {
  return request(`/agents/${id}`, { method: 'DELETE' });
}

export async function sendAgentSignal(id: string, signal: 'pause' | 'resume' | 'stop'): Promise<void> {
  return request(`/agents/${id}/signal`, { method: 'POST', body: JSON.stringify({ signal }) });
}

export async function purgeStaleAgents(): Promise<{ updated: number }> {
  return request('/agents/purge-stale', { method: 'POST' });
}

// Chat
export async function getConversations(agentId?: string): Promise<Conversation[]> {
  const qs = agentId ? `?agentId=${agentId}` : '';
  return request(`/conversations${qs}`);
}

export async function getConversation(id: string, limit?: number): Promise<{ conversation: Conversation; messages: Message[] }> {
  const qs = limit ? `?limit=${limit}` : '';
  return request(`/conversations/${id}${qs}`);
}

export async function sendMessage(conversationId: string, role: string, content: string): Promise<Message> {
  return request(`/conversations/${conversationId}/messages`, {
    method: 'POST',
    body: JSON.stringify({ role, content }),
  });
}

export async function searchConversations(query: string, agentId?: string): Promise<Message[]> {
  const params = new URLSearchParams({ query });
  if (agentId) params.set('agentId', agentId);
  return request(`/conversations/search?${params}`);
}

// Activities
export async function getActivities(filters?: { projectId?: string; agentId?: string; type?: string; limit?: number }): Promise<{ activities: Activity[]; total: number }> {
  const params = new URLSearchParams();
  if (filters?.projectId) params.set('projectId', filters.projectId);
  if (filters?.agentId) params.set('agentId', filters.agentId);
  if (filters?.type) params.set('type', filters.type);
  if (filters?.limit) params.set('limit', String(filters.limit));
  const qs = params.toString();
  return request(`/activities${qs ? `?${qs}` : ''}`);
}

export async function postActivity(activity: {
  activity_type: string;
  title: string;
  severity?: string;
  description?: string;
  actor_type?: string;
  actor_id?: string;
  actor_name?: string;
  project_id?: string;
  agent_id?: string;
  metadata?: Record<string, unknown>;
}): Promise<{ id: string; timestamp: string }> {
  return request('/activities', { method: 'POST', body: JSON.stringify(activity) });
}

export async function getRecentActivities(minutes?: number): Promise<Activity[]> {
  const qs = minutes ? `?minutes=${minutes}` : '';
  return request(`/activities/recent${qs}`);
}

// Approvals
export async function getPendingApprovals(): Promise<{ approvals: PendingApproval[]; count: number }> {
  return request('/approvals');
}

export async function approveRequest(id: string, approvedBy: string, notes?: string): Promise<PendingApproval> {
  return request(`/approvals/${id}/approve`, {
    method: 'POST',
    body: JSON.stringify({ approved_by: approvedBy, notes }),
  });
}

export async function rejectRequest(id: string, rejectedBy: string, reason?: string): Promise<PendingApproval> {
  return request(`/approvals/${id}/reject`, {
    method: 'POST',
    body: JSON.stringify({ rejected_by: rejectedBy, reason }),
  });
}

// System
export async function getSystemStatus(): Promise<SystemStatus> {
  return request('/system/status');
}

// Conversations — create
export async function createConversation(req: {
  agent_id?: string;
  project_id?: string;
  title?: string;
}): Promise<Conversation> {
  return request('/conversations', { method: 'POST', body: JSON.stringify(req) });
}

// Chat — streaming (returns raw Response for SSE)
export async function sendChatMessage(conversationId: string, message: string): Promise<Response> {
  return fetch(`${API_BASE}/chat/stream`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ conversation_id: conversationId, message }),
  });
}

// Chat — non-streaming fallback
export async function sendChatMessageSync(conversationId: string, message: string): Promise<Message> {
  return request('/chat/send', {
    method: 'POST',
    body: JSON.stringify({ conversation_id: conversationId, message }),
  });
}

// Chat — fetch Discord channel messages directly
export interface DiscordMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  author: string;
  is_bot: boolean;
}

export async function getDiscordMessages(limit?: number): Promise<DiscordMessage[]> {
  const qs = limit ? `?limit=${limit}` : '';
  return request(`/chat/discord-messages${qs}`);
}

// Telegram — streaming (returns raw Response for SSE)
export async function sendTelegramMessage(conversationId: string, message: string): Promise<Response> {
  return fetch(`${API_BASE}/telegram/stream`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ conversation_id: conversationId, message }),
  });
}

// Telegram — non-streaming fallback
export async function sendTelegramMessageSync(conversationId: string, message: string): Promise<Message> {
  return request('/telegram/send', {
    method: 'POST',
    body: JSON.stringify({ conversation_id: conversationId, message }),
  });
}

// Telegram — fetch recent messages
export interface TelegramMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  author: string;
  is_bot: boolean;
}

export async function getTelegramMessages(limit?: number): Promise<TelegramMessage[]> {
  const qs = limit ? `?limit=${limit}` : '';
  return request(`/telegram/messages${qs}`);
}

// Telegram — poll for bot reply after user sent via MTProto (returns raw Response for SSE)
export async function pollTelegramReply(conversationId: string, afterMessageId: number, userMessage: string): Promise<Response> {
  return fetch(`${API_BASE}/telegram/poll-reply`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ conversation_id: conversationId, after_message_id: afterMessageId, user_message: userMessage }),
  });
}

// Tasks (Cowork)
export async function createTask(description: string, projectId?: string): Promise<Task> {
  return request('/tasks', {
    method: 'POST',
    body: JSON.stringify({ description, project_id: projectId }),
  });
}

export async function executeTaskStep(taskId: string): Promise<TaskStep> {
  return request(`/tasks/${taskId}/execute`, { method: 'POST' });
}

export async function getTasks(projectId?: string): Promise<Task[]> {
  const qs = projectId ? `?projectId=${projectId}` : '';
  return request(`/tasks${qs}`);
}

export async function getTask(id: string): Promise<Task> {
  return request(`/tasks/${id}`);
}

// Agent Memories
export async function getAgentMemories(agentId: string): Promise<Memory[]> {
  return request(`/agents/${agentId}/memories`);
}

export async function updateAgentMemory(agentId: string, key: string, content: string): Promise<Memory> {
  return request(`/agents/${agentId}/memories/${encodeURIComponent(key)}`, {
    method: 'PUT',
    body: JSON.stringify({ content }),
  });
}

export async function deleteAgentMemory(agentId: string, key: string): Promise<void> {
  return request(`/agents/${agentId}/memories/${encodeURIComponent(key)}`, { method: 'DELETE' });
}

// Settings
export interface DiscordUser {
  id: string;
  username: string;
  avatar: string | null;
  global_name: string | null;
}

export interface AppSettings {
  discord_user?: DiscordUser;
  discord_webhook_url?: string;
  ruflo_enabled?: boolean;
  ruflo_topology?: string;
  ruflo_max_agents?: number;
}

export async function getSettings(): Promise<AppSettings> {
  return request('/settings');
}

export async function updateSetting(key: string, value: unknown): Promise<void> {
  return request(`/settings/${encodeURIComponent(key)}`, {
    method: 'PUT',
    body: JSON.stringify({ value }),
  });
}

export async function deleteSetting(key: string): Promise<void> {
  return request(`/settings/${encodeURIComponent(key)}`, { method: 'DELETE' });
}

// Discord OAuth
export async function getDiscordAuthUrl(): Promise<{ url: string; state: string }> {
  return request('/auth/discord/authorize');
}

export async function disconnectDiscord(): Promise<void> {
  return request('/auth/discord/disconnect', { method: 'POST' });
}

// Research Sessions
export async function getResearchSessions(filters?: { status?: string; search?: string; limit?: number }): Promise<{ sessions: ResearchSession[]; total: number }> {
  const params = new URLSearchParams();
  if (filters?.status) params.set('status', filters.status);
  if (filters?.search) params.set('search', filters.search);
  if (filters?.limit) params.set('limit', String(filters.limit));
  const qs = params.toString();
  return request(`/research${qs ? `?${qs}` : ''}`);
}

export async function getResearchSession(id: string): Promise<ResearchSession> {
  return request(`/research/${id}`);
}

export async function createResearchSession(req: {
  title: string;
  content?: string;
  summary?: string;
  tags?: string[];
  source?: 'telegram' | 'manual';
  kimi_message_id?: string;
}): Promise<ResearchSession> {
  return request('/research', { method: 'POST', body: JSON.stringify(req) });
}

export async function updateResearchSession(id: string, patch: Partial<ResearchSession>): Promise<ResearchSession> {
  return request(`/research/${id}`, { method: 'PATCH', body: JSON.stringify(patch) });
}

export async function deleteResearchSession(id: string): Promise<void> {
  return request(`/research/${id}`, { method: 'DELETE' });
}

// Notifications
export async function getNotifications(unread?: boolean): Promise<Notification[]> {
  const qs = unread ? '?unread=true' : '';
  return request(`/notifications${qs}`);
}

export async function getUnreadNotificationCount(): Promise<{ count: number }> {
  return request('/notifications/unread-count');
}

export async function markNotificationRead(id: string): Promise<void> {
  return request(`/notifications/${id}/read`, { method: 'PATCH' });
}

export async function markAllNotificationsRead(): Promise<void> {
  return request('/notifications/mark-all-read', { method: 'POST' });
}

export async function deleteNotification(id: string): Promise<void> {
  return request(`/notifications/${id}`, { method: 'DELETE' });
}

export async function subscribeToPush(subscription: PushSubscriptionJSON): Promise<void> {
  return request('/notifications/subscribe', { method: 'POST', body: JSON.stringify(subscription) });
}

// Kimi / Moonshot AI
export interface KimiBalance {
  available_balance: number;
  voucher_balance: number;
  cash_balance: number;
}

export interface KimiUsageTotals {
  total_input: number;
  total_output: number;
  total_tokens: number;
  total_calls: number;
}

export interface KimiUsageRecord {
  id: string;
  model: string;
  input_tokens: number;
  output_tokens: number;
  conversation_id?: string;
  timestamp: string;
}

export async function getKimiBalance(): Promise<KimiBalance> {
  return request('/kimi/balance');
}

export async function getKimiUsageTotals(days?: number): Promise<KimiUsageTotals> {
  const qs = days ? `?days=${days}` : '';
  return request(`/kimi/usage${qs}`);
}

export async function getKimiUsageHistory(days?: number): Promise<KimiUsageRecord[]> {
  const qs = days ? `?days=${days}` : '';
  return request(`/kimi/usage/history${qs}`);
}

// Swarm Sessions
export interface SwarmSession {
  id: string;
  topology: string;
  max_agents: number;
  status: string;
  started_at: string;
  stopped_at?: string;
  agent_count: number;
}

export async function getSwarmSessions(): Promise<SwarmSession[]> {
  return request('/swarm/sessions');
}

// Token Usage
export interface TokenUsageSummary {
  agent_id: string;
  agent_name: string;
  total_input: number;
  total_output: number;
  total_tokens: number;
  last_used: string;
}

export interface TokenUsageRecord {
  id: string;
  agent_id: string;
  conversation_id: string;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_creation_tokens: number;
  timestamp: string;
}

export interface UsageTotals {
  total_input: number;
  total_output: number;
  total_tokens: number;
  record_count: number;
}

export async function getUsageByAgent(): Promise<TokenUsageSummary[]> {
  return request('/usage/by-agent');
}

export async function getAgentUsage(agentId: string, days?: number): Promise<TokenUsageRecord[]> {
  const qs = days ? `?days=${days}` : '';
  return request(`/usage/by-agent/${encodeURIComponent(agentId)}${qs}`);
}

export async function getUsageTotals(days?: number): Promise<UsageTotals> {
  const qs = days ? `?days=${days}` : '';
  return request(`/usage${qs}`);
}
