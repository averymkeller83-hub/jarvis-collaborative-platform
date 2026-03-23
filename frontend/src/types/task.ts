export interface TaskStep {
  id: string;
  task_id: string;
  step_number: number;
  title: string;
  description: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  output: string | null;
  started_at: string | null;
  completed_at: string | null;
}

export interface Task {
  id: string;
  description: string;
  project_id: string;
  status: 'planning' | 'planned' | 'executing' | 'completed' | 'failed';
  plan_summary: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  steps: TaskStep[];
}
