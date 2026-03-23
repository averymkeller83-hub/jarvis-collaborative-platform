import { useState, useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ListChecks, Play, ChevronDown, ChevronRight, CheckCircle2, Circle, Loader2, XCircle, Clock } from 'lucide-react';
import { GlassPanel, GlassButton, StatusIndicator, EmptyState, LoadingSpinner } from '@/components/common';
import { Header } from '@/components/layout';
import { createTask, executeTaskStep, getTasks, getTask } from '@/lib/api';
import { formatRelativeTime } from '@/lib/utils';
import type { Task, TaskStep } from '@/types';

const stepStatusIcons: Record<string, React.ReactNode> = {
  pending: <Circle className="w-4 h-4 text-white/40" />,
  running: <Loader2 className="w-4 h-4 text-blue-400 animate-spin" />,
  completed: <CheckCircle2 className="w-4 h-4 text-green-400" />,
  failed: <XCircle className="w-4 h-4 text-red-400" />,
};

export function Commands() {
  const queryClient = useQueryClient();
  const [taskInput, setTaskInput] = useState('');
  const [isPlanning, setIsPlanning] = useState(false);
  const [isExecuting, setIsExecuting] = useState(false);
  const [expandedTask, setExpandedTask] = useState<string | null>(null);
  const [expandedStep, setExpandedStep] = useState<string | null>(null);

  // Fetch tasks
  const { data: tasks = [], isLoading } = useQuery({
    queryKey: ['tasks'],
    queryFn: () => getTasks(),
    refetchInterval: 5000,
  });

  // Create a new task
  const handleCreateTask = useCallback(async () => {
    if (!taskInput.trim() || isPlanning) return;
    setIsPlanning(true);
    try {
      const task = await createTask(taskInput.trim());
      setTaskInput('');
      setExpandedTask(task.id);
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
    } catch (err) {
      console.error('Failed to create task:', err);
    } finally {
      setIsPlanning(false);
    }
  }, [taskInput, isPlanning, queryClient]);

  // Execute next step
  const handleExecuteStep = useCallback(async (taskId: string) => {
    if (isExecuting) return;
    setIsExecuting(true);
    try {
      await executeTaskStep(taskId);
      // Refetch the specific task to get updated steps
      const updated = await getTask(taskId);
      queryClient.setQueryData(['tasks'], (old: Task[] | undefined) =>
        (old || []).map((t) => (t.id === taskId ? updated : t))
      );
    } catch (err) {
      console.error('Failed to execute step:', err);
    } finally {
      setIsExecuting(false);
    }
  }, [isExecuting, queryClient]);

  const getTaskStatusColor = (status: string) => {
    switch (status) {
      case 'completed': return 'complete';
      case 'executing': return 'working';
      case 'failed': return 'error';
      case 'planning': return 'spawning';
      default: return 'pending';
    }
  };

  const hasPendingSteps = (task: Task) =>
    task.steps?.some((s) => s.status === 'pending');

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <Header />
      <div className="flex-1 overflow-auto p-6">
        <div className="max-w-4xl mx-auto space-y-6">
          {/* Header */}
          <div>
            <h1 className="text-2xl font-bold text-white">Cowork Tasks</h1>
            <p className="text-white/50">Describe a task and let Claude plan and execute it step by step</p>
          </div>

          {/* Task input */}
          <GlassPanel padding="md">
            <div className="space-y-3">
              <textarea
                value={taskInput}
                onChange={(e) => setTaskInput(e.target.value)}
                placeholder="Describe what you want done... (e.g., 'Set up a new API endpoint for user authentication')"
                rows={3}
                className="w-full resize-none bg-white/[0.06] border border-white/[0.1] rounded-xl px-4 py-3 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-blue-500/50 focus:bg-white/[0.1] transition-all"
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault();
                    handleCreateTask();
                  }
                }}
              />
              <div className="flex justify-between items-center">
                <span className="text-xs text-white/30">Cmd+Enter to submit</span>
                <GlassButton
                  variant="primary"
                  onClick={handleCreateTask}
                  disabled={!taskInput.trim() || isPlanning}
                  loading={isPlanning}
                >
                  <ListChecks className="w-4 h-4" />
                  {isPlanning ? 'Planning...' : 'Plan Task'}
                </GlassButton>
              </div>
            </div>
          </GlassPanel>

          {/* Task list */}
          {isLoading ? (
            <div className="flex justify-center py-12">
              <LoadingSpinner />
            </div>
          ) : tasks.length === 0 ? (
            <GlassPanel>
              <EmptyState
                title="No tasks yet"
                description="Describe a task above and Claude will create an execution plan"
                icon={<ListChecks className="w-8 h-8 text-white/40" />}
              />
            </GlassPanel>
          ) : (
            <div className="space-y-3">
              {tasks.map((task: Task) => {
                const isExpanded = expandedTask === task.id;
                const completedSteps = task.steps?.filter((s) => s.status === 'completed').length || 0;
                const totalSteps = task.steps?.length || 0;

                return (
                  <GlassPanel key={task.id} padding="none">
                    {/* Task header */}
                    <button
                      onClick={() => setExpandedTask(isExpanded ? null : task.id)}
                      className="w-full text-left px-4 py-3 flex items-center gap-3 hover:bg-white/[0.04] transition-colors rounded-t-2xl"
                    >
                      {isExpanded ? (
                        <ChevronDown className="w-4 h-4 text-white/40 flex-shrink-0" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-white/40 flex-shrink-0" />
                      )}
                      <StatusIndicator status={getTaskStatusColor(task.status)} size="sm" pulse={task.status === 'executing'} />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-white truncate">{task.description}</p>
                        <p className="text-xs text-white/40 mt-0.5">
                          {task.plan_summary || `${completedSteps}/${totalSteps} steps`}
                          {' · '}
                          {formatRelativeTime(task.updated_at)}
                        </p>
                      </div>
                      {/* Progress bar */}
                      {totalSteps > 0 && (
                        <div className="w-20 h-1.5 bg-white/[0.08] rounded-full overflow-hidden flex-shrink-0">
                          <div
                            className="h-full bg-blue-500 rounded-full transition-all duration-500"
                            style={{ width: `${(completedSteps / totalSteps) * 100}%` }}
                          />
                        </div>
                      )}
                    </button>

                    {/* Expanded: steps */}
                    {isExpanded && task.steps && (
                      <div className="border-t border-white/[0.08] px-4 py-3 space-y-2">
                        {task.steps.map((step: TaskStep) => (
                          <div key={step.id}>
                            <button
                              onClick={() => setExpandedStep(expandedStep === step.id ? null : step.id)}
                              className="w-full text-left flex items-center gap-3 py-2 px-2 rounded-lg hover:bg-white/[0.04] transition-colors"
                            >
                              {stepStatusIcons[step.status] || stepStatusIcons.pending}
                              <span className="text-sm text-white/80 flex-1">{step.step_number}. {step.title}</span>
                              {step.status === 'completed' && (
                                <Clock className="w-3 h-3 text-white/30" />
                              )}
                            </button>

                            {/* Step details/output */}
                            {expandedStep === step.id && (
                              <div className="ml-10 mt-1 mb-2 space-y-2">
                                <p className="text-xs text-white/50">{step.description}</p>
                                {step.output && (
                                  <GlassPanel variant="deep" padding="sm" radius="md">
                                    <pre className="text-xs text-white/70 whitespace-pre-wrap font-mono">{step.output}</pre>
                                  </GlassPanel>
                                )}
                              </div>
                            )}
                          </div>
                        ))}

                        {/* Execute button */}
                        {hasPendingSteps(task) && task.status !== 'completed' && (
                          <div className="pt-2 border-t border-white/[0.06]">
                            <GlassButton
                              variant="primary"
                              size="sm"
                              onClick={() => handleExecuteStep(task.id)}
                              disabled={isExecuting}
                              loading={isExecuting}
                            >
                              <Play className="w-3.5 h-3.5" />
                              {isExecuting ? 'Executing...' : 'Execute Next Step'}
                            </GlassButton>
                          </div>
                        )}

                        {task.status === 'completed' && (
                          <div className="pt-2 border-t border-white/[0.06] flex items-center gap-2">
                            <CheckCircle2 className="w-4 h-4 text-green-400" />
                            <span className="text-sm text-green-400">All steps completed</span>
                          </div>
                        )}
                      </div>
                    )}
                  </GlassPanel>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
