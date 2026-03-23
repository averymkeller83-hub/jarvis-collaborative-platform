export interface SystemStatus {
  version: string;
  uptime_seconds: number;
  active_agents: number;
  total_projects: number;
  pending_approvals: number;
  memory_usage_mb: number;
  cpu_usage_percent: number;
}
