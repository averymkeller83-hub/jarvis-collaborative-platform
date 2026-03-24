export interface Agent {
  id: string;
  name: string;
  display_name: string;
  project_id: string;
  status: AgentStatus;
  current_task?: string;
  session_key: string;
  spawned_at: string;
  last_heartbeat_at: string;
  spawned_by: string;
  completed_tasks: number;
  total_tasks: number;
  avatar_seed: string;
  tags: string[];
  memory_usage: number;
  cpu_usage: number;
  system_prompt: string;
  skills: string[];
  is_stale?: boolean;
  effective_status?: string;
}

export type AgentStatus =
  | 'idle'
  | 'spawning'
  | 'working'
  | 'blocked'
  | 'complete'
  | 'error'
  | 'terminated'
  | 'stale';

export interface AgentSummary {
  total: number;
  working: number;
  idle: number;
  stale: number;
  error: number;
}
