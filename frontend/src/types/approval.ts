export interface PendingApproval {
  id: string;
  approval_type: string;
  title: string;
  description: string;
  agent_id: string;
  agent_name: string;
  project_id: string;
  requested_at: string;
  expires_at?: string;
  status: 'pending' | 'approved' | 'rejected' | 'expired';
  responded_at?: string;
  responded_by?: string;
  response_reason?: string;
  metadata: Record<string, unknown>;
}
