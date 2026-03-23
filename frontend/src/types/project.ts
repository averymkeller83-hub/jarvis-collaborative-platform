export interface Project {
  id: string;
  name: string;
  path: string;
  description?: string;
  status: string;
  created_at: string;
  updated_at: string;
  agent_count: number;
  last_activity: string;
  teams_enabled: number;
}

export interface ProjectSummary {
  total: number;
  active: number;
  blocked: number;
  completed: number;
}
