export interface Conversation {
  id: string;
  agent_id: string;
  project_id: string;
  started_at: string;
  last_message_at: string;
  message_count: number;
  is_archived: boolean;
  tags: string[];
  title: string | null;
  system_prompt: string | null;
}

export interface Message {
  id: string;
  conversation_id: string;
  role: string;
  content: string;
  timestamp: string;
  metadata: Record<string, unknown>;
}
