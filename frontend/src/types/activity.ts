export interface Activity {
  id: string;
  activity_type: string;
  severity: 'info' | 'success' | 'warning' | 'error' | 'critical';
  title: string;
  description: string;
  actor_type: 'user' | 'agent' | 'system';
  actor_id?: string;
  actor_name: string;
  project_id?: string;
  agent_id?: string;
  timestamp: string;
  metadata: Record<string, unknown>;
  is_read: boolean;
  requires_action: boolean;
  action_taken: boolean;
}
