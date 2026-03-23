export interface ResearchSession {
  id: string;
  title: string;
  content: string;
  summary: string;
  tags: string[];
  status: 'new' | 'reviewed' | 'deployed' | 'archived';
  source: 'telegram' | 'manual';
  kimi_message_id?: string;
  created_at: string;
  updated_at: string;
  deployed_project_id?: string;
}
