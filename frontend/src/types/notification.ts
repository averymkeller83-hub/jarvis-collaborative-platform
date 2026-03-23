export interface Notification {
  id: string;
  type: 'research' | 'agent' | 'system';
  severity: 'info' | 'success' | 'warning' | 'error';
  title: string;
  description: string;
  is_read: boolean;
  link?: string;
  created_at: string;
}
