import { type ElementType } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  FolderKanban, Bot, Activity as ActivityIcon, CheckCircle,
  MessageSquare, Shield, FolderPlus, TrendingUp, TrendingDown,
  User, Info, CheckCircle2, AlertTriangle, XCircle, ArrowRight, Zap, Network, Wallet,
  Rocket, Loader2, X, Users, Monitor,
} from 'lucide-react';
import { GlassPanel, GlassCard, GlassButton, StatusIndicator, AutomationActionCard } from '@/components/common';
import { Header } from '@/components/layout';
import { getProjects, getAgents, getAgentsSummary, getRecentActivities, getSystemStatus, getTelegramMessages, getUsageTotals, getUsageByAgent, getKimiBalance } from '@/lib/api';
import type { TelegramMessage, TokenUsageSummary } from '@/lib/api';
import { formatRelativeTime, getStatusColor } from '@/lib/utils';
import type { Agent, Activity as ActivityType, Project } from '@/types';
import { useClaudeBridge } from '@/lib/use-claude-bridge';

// Animation variants — subtle, fast
const container = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.04 } },
};

const item = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0, transition: { duration: 0.25, ease: [0.16, 1, 0.3, 1] } },
};

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 17) return 'Good afternoon';
  if (hour >= 17 && hour < 21) return 'Good evening';
  return 'Good night';
}

// Stat card — unified neutral icons, no rainbow
function StatCard({
  title, value, icon: Icon, trend, change,
}: {
  title: string;
  value: number | string;
  icon: ElementType;
  trend?: string;
  change?: number;
}) {
  return (
    <motion.div variants={item}>
      <GlassCard className="!p-5">
        <div className="flex items-start justify-between">
          <div className="flex-1">
            <p className="text-sm text-white/45 mb-1.5">{title}</p>
            <div className="flex items-baseline gap-2">
              <p className="text-2xl font-semibold text-white tracking-tight">{value}</p>
              {change !== undefined && change !== 0 && (
                <span className={`flex items-center gap-0.5 text-xs font-medium ${change > 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                  {change > 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                  {Math.abs(change)}%
                </span>
              )}
            </div>
            {trend && <p className="text-xs text-white/30 mt-1">{trend}</p>}
          </div>
          <div className="p-2 rounded-lg bg-white/[0.06]">
            <Icon className="w-[18px] h-[18px] text-white/40" />
          </div>
        </div>
      </GlassCard>
    </motion.div>
  );
}

/** Check if an agent was spawned by a swarm */
function isSwarmAgent(agent: Agent): boolean {
  return agent.skills?.includes('swarm') ?? false;
}

function getSwarmRole(agent: Agent): string | null {
  if (!agent.skills) return null;
  return agent.skills.find((s) => s !== 'swarm') || null;
}

// Agent row
function AgentStatusItem({ agent, projectName }: { agent: Agent; projectName?: string }) {
  const progress = agent.total_tasks > 0 ? (agent.completed_tasks / agent.total_tasks) * 100 : 0;
  const displayStatus = agent.effective_status || agent.status;
  const swarm = isSwarmAgent(agent);
  const role = getSwarmRole(agent);

  return (
    <div className="flex items-center gap-3 p-3 rounded-lg bg-white/[0.03] hover:bg-white/[0.06] transition-colors">
      <StatusIndicator status={displayStatus} pulse={displayStatus === 'working'} />
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 min-w-0">
            <p className="text-sm font-medium text-white/90 truncate">{agent.name}</p>
            {swarm && (
              <span className="flex-shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium bg-blue-500/10 text-blue-300/70 border border-blue-500/15 rounded">
                <Network className="w-2.5 h-2.5" />
                {role || 'Swarm'}
              </span>
            )}
            {projectName && (
              <span className="flex-shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium bg-purple-500/10 text-purple-300/70 border border-purple-500/15 rounded">
                <FolderKanban className="w-2.5 h-2.5" />
                {projectName}
              </span>
            )}
          </div>
          <span className="text-xs text-white/30 flex-shrink-0">{formatRelativeTime(agent.last_heartbeat_at || agent.spawned_at)}</span>
        </div>
        <p className="text-xs text-white/40 truncate mt-0.5">
          {displayStatus === 'stale' ? 'No heartbeat — possibly disconnected' : (agent.current_task || 'No active task')}
        </p>
        {agent.total_tasks > 0 && (
          <div className="mt-2 flex items-center gap-2">
            <div className="flex-1 h-1 rounded-full bg-white/[0.06] overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{ width: `${progress}%`, backgroundColor: getStatusColor(displayStatus) }}
              />
            </div>
            <span className="text-[10px] text-white/30">{agent.completed_tasks}/{agent.total_tasks}</span>
          </div>
        )}
      </div>
    </div>
  );
}

// Severity config — muted, not neon
const severityConfig: Record<string, { icon: ElementType; color: string }> = {
  info: { icon: Info, color: '#3b82f6' },
  success: { icon: CheckCircle2, color: '#22c55e' },
  warning: { icon: AlertTriangle, color: '#eab308' },
  error: { icon: XCircle, color: '#ef4444' },
  critical: { icon: XCircle, color: '#ef4444' },
};

function ActivityItem({ activity }: { activity: ActivityType }) {
  const config = severityConfig[activity.severity] || severityConfig.info;
  const SevIcon = config.icon;

  return (
    <div className="flex items-start gap-3 p-2.5 rounded-lg hover:bg-white/[0.03] transition-colors">
      <div className="p-1.5 rounded-md mt-0.5 bg-white/[0.05]">
        <SevIcon className="w-3.5 h-3.5" style={{ color: config.color }} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm text-white/80 truncate">{activity.title}</p>
        <p className="text-xs text-white/30">{formatRelativeTime(activity.timestamp)}</p>
      </div>
    </div>
  );
}

function groupActivitiesByTime(activities: ActivityType[]) {
  const now = Date.now();
  const groups: { label: string; items: ActivityType[] }[] = [
    { label: 'Just Now', items: [] },
    { label: 'Last Hour', items: [] },
    { label: 'Earlier', items: [] },
  ];
  for (const a of activities) {
    const diff = now - new Date(a.timestamp).getTime();
    if (diff < 5 * 60 * 1000) groups[0].items.push(a);
    else if (diff < 60 * 60 * 1000) groups[1].items.push(a);
    else groups[2].items.push(a);
  }
  return groups.filter((g) => g.items.length > 0);
}

// Active Project card for dashboard
function ActiveProjectCard({ project, agentCount, onClick }: {
  project: Project;
  agentCount: number;
  onClick: () => void;
}) {
  return (
    <div
      className="flex items-center gap-3 p-3 rounded-lg bg-white/[0.03] hover:bg-white/[0.06] transition-colors cursor-pointer"
      onClick={onClick}
    >
      <div className="p-2 rounded-lg bg-purple-500/10">
        <FolderKanban className="w-4 h-4 text-purple-400/70" />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between">
          <p className="text-sm font-medium text-white/90 truncate">{project.name}</p>
          <StatusIndicator status={project.status} showLabel />
        </div>
        <div className="flex items-center gap-3 mt-0.5">
          <span className="text-xs text-white/40 flex items-center gap-1">
            <Users className="w-3 h-3" />
            {agentCount} agent{agentCount !== 1 ? 's' : ''}
          </span>
          <span className="text-xs text-white/30">{formatRelativeTime(project.last_activity)}</span>
        </div>
      </div>
      <ArrowRight className="w-3.5 h-3.5 text-white/20 flex-shrink-0" />
    </div>
  );
}

// Recent deploy item
function RecentDeployItem({ activity }: { activity: ActivityType }) {
  const isComplete = activity.activity_type === 'deploy_complete' || activity.severity === 'success';
  const isError = activity.severity === 'error';

  return (
    <div className="flex items-center gap-3 p-2.5 rounded-lg hover:bg-white/[0.03] transition-colors">
      <div className={`p-1.5 rounded-md ${isError ? 'bg-red-500/10' : isComplete ? 'bg-emerald-500/10' : 'bg-blue-500/10'}`}>
        <Rocket className={`w-3.5 h-3.5 ${isError ? 'text-red-400' : isComplete ? 'text-emerald-400' : 'text-blue-400'}`} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm text-white/80 truncate">{activity.title}</p>
        <p className="text-xs text-white/30">{formatRelativeTime(activity.timestamp)}</p>
      </div>
      {isComplete && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400/60 flex-shrink-0" />}
      {isError && <XCircle className="w-3.5 h-3.5 text-red-400/60 flex-shrink-0" />}
    </div>
  );
}

function formatTokenCount(n: number): string {
  return n.toLocaleString();
}

function formatTokensCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function formatUptime(seconds: number): string {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

export function Dashboard() {
  const navigate = useNavigate();
  const bridge = useClaudeBridge();

  const { data: projects = [] } = useQuery({
    queryKey: ['projects'],
    queryFn: getProjects,
    refetchInterval: 5000,
  });

  const { data: agents = [] } = useQuery({
    queryKey: ['agents'],
    queryFn: () => getAgents(),
    refetchInterval: 5000,
  });

  const { data: agentSummary } = useQuery({
    queryKey: ['agents-summary'],
    queryFn: getAgentsSummary,
    refetchInterval: 5000,
  });

  const { data: activities = [] } = useQuery({
    queryKey: ['activities'],
    queryFn: () => getRecentActivities(60),
    refetchInterval: 10000,
  });

  const { data: systemStatus } = useQuery({
    queryKey: ['system-status'],
    queryFn: getSystemStatus,
    refetchInterval: 30000,
  });

  const { data: recentChats = [] } = useQuery({
    queryKey: ['telegram-messages-preview'],
    queryFn: () => getTelegramMessages(5),
    refetchInterval: 15000,
  });

  const { data: usageTotals } = useQuery({
    queryKey: ['usage-totals'],
    queryFn: () => getUsageTotals(1),
    refetchInterval: 30000,
  });

  const { data: usageByAgent = [] } = useQuery({
    queryKey: ['usage-by-agent'],
    queryFn: getUsageByAgent,
    refetchInterval: 30000,
  });

  const { data: kimiBalance } = useQuery({
    queryKey: ['kimi-balance'],
    queryFn: getKimiBalance,
    refetchInterval: 60000,
    retry: false,
  });

  const activeAgents = agentSummary?.working ?? agents.filter((a) => (a.effective_status || a.status) === 'working').length;
  const staleAgents = agentSummary?.stale ?? 0;
  const errorAgents = agentSummary?.error ?? 0;
  const totalAgents = agentSummary?.total ?? agents.length;
  const completedTasks = agents.reduce((acc, a) => acc + a.completed_tasks, 0);

  // Build project lookup map for agent → project name
  const projectMap = new Map(projects.map((p) => [p.id, p]));

  // Active projects (non-archived, non-complete)
  const activeProjects = projects.filter((p) => p.status === 'active' || p.status === 'deploying' || p.status === 'planning');

  // Agent counts per project
  const agentCountByProject = new Map<string, number>();
  for (const agent of agents) {
    if (agent.project_id) {
      agentCountByProject.set(agent.project_id, (agentCountByProject.get(agent.project_id) || 0) + 1);
    }
  }

  // Recent deploy activities (filter by deploy-related activity types)
  const deployActivities = activities.filter((a) =>
    a.activity_type.startsWith('deploy') ||
    a.title.toLowerCase().includes('deploy') ||
    a.activity_type === 'project-created'
  ).slice(0, 3);

  const quickActions = [
    { label: 'New Chat', icon: MessageSquare, action: () => navigate('/chat') },
    { label: 'Spawn Agent', icon: Bot, action: () => navigate('/agents') },
    { label: 'Approvals', icon: Shield, action: () => navigate('/activity'), badge: systemStatus?.pending_approvals },
    { label: 'New Project', icon: FolderPlus, action: () => navigate('/projects') },
    { label: 'Swarm Control', icon: Network, action: () => navigate('/swarm') },
    ...(bridge.isAvailable ? [{
      label: bridge.deploying ? 'Deploying...' : 'Deploy',
      icon: bridge.deploying ? Loader2 : Rocket,
      action: () => { if (!bridge.deploying) bridge.startDeploy(); },
    }] : []),
  ];

  const activityGroups = groupActivitiesByTime(activities);

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <Header />

      <div className="flex-1 overflow-auto p-5 md:p-8">
        <motion.div
          variants={container}
          initial="hidden"
          animate="show"
          className="max-w-7xl mx-auto space-y-5 md:space-y-6"
        >
          {/* Welcome */}
          <motion.div variants={item}>
            <h1 className="text-xl md:text-2xl font-semibold text-white tracking-tight">{getGreeting()}, Avery</h1>
            <p className="text-sm text-white/40 mt-1">Here's what's happening with your agents today.</p>
          </motion.div>

          {/* Stats Row */}
          <div className={`grid grid-cols-1 md:grid-cols-2 ${kimiBalance ? 'lg:grid-cols-6' : 'lg:grid-cols-5'} gap-3`}>
            <StatCard title="Projects" value={projects.length} icon={FolderKanban} trend="Active development" />
            <StatCard
              title="Active Agents"
              value={`${activeAgents}/${totalAgents}`}
              icon={Bot}
              trend={staleAgents > 0 ? `${staleAgents} stale` : errorAgents > 0 ? `${errorAgents} errored` : 'All running smoothly'}
            />
            <StatCard title="Activities" value={activities.length} icon={ActivityIcon} trend={activities.length > 0 ? 'Last hour' : 'No data yet'} />
            <StatCard title="Completed" value={completedTasks} icon={CheckCircle} trend="Total across all agents" />
            <StatCard title="Tokens (24h)" value={usageTotals ? formatTokenCount(usageTotals.total_tokens) : '0'} icon={Zap} trend="tokens" />
            {kimiBalance && (
              <StatCard title="Kimi Balance" value={`$${kimiBalance.available_balance.toFixed(2)}`} icon={Wallet} trend="available" />
            )}
            {bridge.isAvailable && (
              <motion.div variants={item} className="cursor-pointer" onClick={() => navigate('/swarm')}>
                <GlassCard className="!p-5 hover:bg-white/[0.06] transition-colors">
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <p className="text-sm text-white/45 mb-1.5">Swarm Status</p>
                      <p className="text-2xl font-semibold text-white tracking-tight">
                        {(bridge.swarmStatus as any)?.active ? 'Active' : 'Inactive'}
                      </p>
                      <p className="text-xs text-white/30 mt-1">
                        {(bridge.swarmStatus as any)?.active
                          ? `${(bridge.swarmStatus as any)?.agents?.length || 0} agents`
                          : 'No swarm running'}
                      </p>
                    </div>
                    <div className="p-2 rounded-lg bg-white/[0.06]">
                      <Network className="w-[18px] h-[18px] text-white/40" />
                    </div>
                  </div>
                </GlassCard>
              </motion.div>
            )}
          </div>

          {/* Swarm Active Banner */}
          {bridge.swarmStatusUpdate?.active && (
            <motion.div variants={item}>
              <div
                className="flex items-center justify-between p-4 rounded-xl bg-blue-500/[0.08] border border-blue-500/15 cursor-pointer hover:bg-blue-500/[0.12] transition-colors"
                onClick={() => navigate('/swarm')}
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-blue-500/15">
                    <Network className="w-[18px] h-[18px] text-blue-400/80" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-blue-300/90">Swarm Active</span>
                      <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse" />
                    </div>
                    <p className="text-xs text-blue-300/40 mt-0.5">
                      {bridge.swarmStatusUpdate.topology && `${bridge.swarmStatusUpdate.topology} topology · `}
                      {bridge.swarmStatusUpdate.agents?.length || 0} agent{(bridge.swarmStatusUpdate.agents?.length || 0) !== 1 ? 's' : ''} running
                    </p>
                  </div>
                </div>
                <GlassButton variant="ghost" size="sm" onClick={() => navigate('/swarm')}>
                  View Swarm <ArrowRight className="w-3.5 h-3.5" />
                </GlassButton>
              </div>
            </motion.div>
          )}

          {/* Automation Activity */}
          {bridge.automationEvents.length > 0 && (
            <motion.div variants={item}>
              <GlassPanel padding="none">
                <div className="px-5 py-3 border-b border-white/[0.06] flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Monitor className="w-4 h-4 text-white/50" />
                    <h2 className="text-sm font-semibold text-white/80">Recent Automation</h2>
                    <span className="px-1.5 py-0.5 text-[10px] font-medium bg-blue-500/10 text-blue-300/70 border border-blue-500/15 rounded">
                      {bridge.automationEvents.length}
                    </span>
                  </div>
                  <GlassButton variant="ghost" size="sm" onClick={bridge.clearAutomationEvents}>
                    <X className="w-3 h-3" /> Clear
                  </GlassButton>
                </div>
                <div className="p-3 space-y-2 max-h-[240px] overflow-y-auto">
                  {[...bridge.automationEvents].reverse().slice(0, 5).map((event) => (
                    <AutomationActionCard key={event.id} event={event} compact />
                  ))}
                </div>
              </GlassPanel>
            </motion.div>
          )}

          {/* Quick Actions */}
          <motion.div variants={item} className="grid grid-cols-2 md:grid-cols-5 gap-2.5">
            {quickActions.map((qa) => (
              <GlassCard key={qa.label} hover clickable onClick={qa.action} className="!p-3.5">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-white/[0.06]">
                    <qa.icon className="w-4 h-4 text-white/50" />
                  </div>
                  <span className="text-sm font-medium text-white/80">{qa.label}</span>
                  {qa.badge !== undefined && qa.badge > 0 && (
                    <span className="ml-auto px-1.5 py-0.5 text-[10px] font-semibold bg-red-500/80 text-white rounded">
                      {qa.badge}
                    </span>
                  )}
                </div>
              </GlassCard>
            ))}
          </motion.div>

          {/* Active Projects + Recent Deploys */}
          {(activeProjects.length > 0 || deployActivities.length > 0) && (
            <motion.div variants={item} className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {/* Active Projects */}
              <GlassPanel className="lg:col-span-2" padding="none">
                <div className="px-5 py-4 border-b border-white/[0.06] flex items-center justify-between">
                  <h2 className="text-base font-semibold text-white/90">Active Projects</h2>
                  <GlassButton variant="ghost" size="sm" onClick={() => navigate('/projects')}>
                    View All <ArrowRight className="w-3.5 h-3.5" />
                  </GlassButton>
                </div>
                <div className="p-4">
                  {activeProjects.length === 0 ? (
                    <p className="text-center text-white/35 py-8">No active projects</p>
                  ) : (
                    <div className="space-y-1.5">
                      {activeProjects.slice(0, 5).map((project) => (
                        <ActiveProjectCard
                          key={project.id}
                          project={project}
                          agentCount={agentCountByProject.get(project.id) || project.agent_count}
                          onClick={() => navigate(`/projects/${project.id}`)}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </GlassPanel>

              {/* Recent Deploys */}
              <GlassPanel padding="none">
                <div className="px-5 py-4 border-b border-white/[0.06]">
                  <h2 className="text-base font-semibold text-white/90">Recent Deploys</h2>
                </div>
                <div className="p-2">
                  {deployActivities.length === 0 ? (
                    <p className="text-center text-white/35 py-8">No recent deploys</p>
                  ) : (
                    <div className="space-y-0.5">
                      {deployActivities.map((activity) => (
                        <RecentDeployItem key={activity.id} activity={activity} />
                      ))}
                    </div>
                  )}
                </div>
              </GlassPanel>
            </motion.div>
          )}

          {/* API Usage */}
          <motion.div variants={item}>
            <GlassPanel padding="none">
              <div className="px-5 py-4 border-b border-white/[0.06]">
                <h2 className="text-base font-semibold text-white/90">API Usage</h2>
              </div>
              <div className="p-5">
                {usageByAgent.length === 0 ? (
                  <p className="text-center text-white/35 py-6">No usage data yet</p>
                ) : (
                  <div className="space-y-3">
                    {[...usageByAgent]
                      .sort((a: TokenUsageSummary, b: TokenUsageSummary) => b.total_tokens - a.total_tokens)
                      .map((agent: TokenUsageSummary) => {
                        const maxTokens = Math.max(...usageByAgent.map((a: TokenUsageSummary) => a.total_tokens), 1);
                        const pct = (agent.total_tokens / maxTokens) * 100;
                        return (
                          <div key={agent.agent_id} className="p-3 rounded-lg bg-white/[0.03]">
                            <div className="flex items-center justify-between mb-2">
                              <div className="flex items-center gap-2">
                                <Zap className="w-3.5 h-3.5 text-white/30" />
                                <span className="text-sm font-medium text-white/80">{agent.agent_name}</span>
                              </div>
                              <div className="flex items-center gap-3 text-xs text-white/40">
                                <span>{formatTokenCount(agent.total_tokens)} tokens</span>
                                <span className="text-white/15">|</span>
                                <span>In: {formatTokensCompact(agent.total_input)}</span>
                                <span>Out: {formatTokensCompact(agent.total_output)}</span>
                                <span className="text-white/15">|</span>
                                <span>{formatRelativeTime(agent.last_used)}</span>
                              </div>
                            </div>
                            <div className="h-1 rounded-full bg-white/[0.06] overflow-hidden">
                              <div
                                className="h-full rounded-full bg-blue-500/40 transition-all duration-500"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>
            </GlassPanel>
          </motion.div>

          {/* Main Content Grid */}
          <motion.div variants={item} className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Active Agents */}
            <GlassPanel className="lg:col-span-2" padding="none">
              <div className="px-5 py-4 border-b border-white/[0.06] flex items-center justify-between">
                <h2 className="text-base font-semibold text-white/90">Active Agents</h2>
                <GlassButton variant="ghost" size="sm" onClick={() => navigate('/agents')}>
                  View All <ArrowRight className="w-3.5 h-3.5" />
                </GlassButton>
              </div>
              <div className="p-4">
                {agents.length === 0 ? (
                  <p className="text-center text-white/35 py-8">No active agents</p>
                ) : (
                  <div className="space-y-1.5">
                    {agents.slice(0, 5).map((agent) => (
                      <AgentStatusItem
                        key={agent.id}
                        agent={agent}
                        projectName={agent.project_id ? projectMap.get(agent.project_id)?.name : undefined}
                      />
                    ))}
                  </div>
                )}
              </div>
            </GlassPanel>

            {/* Recent Activity */}
            <GlassPanel padding="none">
              <div className="px-5 py-4 border-b border-white/[0.06]">
                <h2 className="text-base font-semibold text-white/90">Recent Activity</h2>
              </div>
              <div className="p-2 max-h-[400px] overflow-y-auto">
                {activities.length === 0 ? (
                  <p className="text-center text-white/35 py-8">No recent activity</p>
                ) : (
                  <div className="space-y-0.5">
                    {activityGroups.map((group) => (
                      <div key={group.label}>
                        <p className="px-3 pt-3 pb-1 text-[11px] font-semibold text-white/25 uppercase tracking-wider">
                          {group.label}
                        </p>
                        {group.items.slice(0, 5).map((activity) => (
                          <ActivityItem key={activity.id} activity={activity} />
                        ))}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </GlassPanel>
          </motion.div>

          {/* Recent Chats */}
          <motion.div variants={item}>
            <GlassPanel padding="none">
              <div className="px-5 py-4 border-b border-white/[0.06] flex items-center justify-between">
                <h2 className="text-base font-semibold text-white/90">Recent Chats</h2>
                <GlassButton variant="ghost" size="sm" onClick={() => navigate('/chat')}>
                  View All <ArrowRight className="w-3.5 h-3.5" />
                </GlassButton>
              </div>
              <div className="p-4">
                {recentChats.length === 0 ? (
                  <p className="text-center text-white/35 py-6">No recent messages</p>
                ) : (
                  <div className="space-y-1">
                    {recentChats.slice(0, 4).map((msg: TelegramMessage) => (
                      <div
                        key={msg.id}
                        className="flex items-start gap-3 p-3 rounded-lg hover:bg-white/[0.03] cursor-pointer transition-colors"
                        onClick={() => navigate('/chat')}
                      >
                        <div className="w-8 h-8 rounded-lg bg-white/[0.06] flex items-center justify-center flex-shrink-0">
                          {msg.is_bot ? <Bot className="w-4 h-4 text-white/40" /> : <User className="w-4 h-4 text-blue-400/60" />}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-medium text-white/60">{msg.author}</span>
                            <span className="text-xs text-white/25">{formatRelativeTime(msg.timestamp)}</span>
                          </div>
                          <p className="text-sm text-white/45 truncate mt-0.5">{msg.content}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </GlassPanel>
          </motion.div>

          {/* System Status */}
          {systemStatus && (
            <motion.div variants={item}>
              <GlassPanel className="!p-4">
                <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 md:gap-4">
                  <div className="flex items-center gap-5 flex-wrap">
                    <div className="flex items-center gap-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      <span className="text-sm font-medium text-white/70">System Online</span>
                    </div>
                    <span className="text-sm text-white/35">v{systemStatus.version}</span>
                    <span className="text-sm text-white/35">Uptime: {formatUptime(systemStatus.uptime_seconds)}</span>
                  </div>
                  <div className="flex items-center gap-5 flex-wrap">
                    <span className="text-xs text-white/40">CPU {Math.round(systemStatus.cpu_usage_percent)}%</span>
                    <div className="flex items-center gap-2">
                      <div className="w-16 h-1 bg-white/[0.06] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-blue-500/50 rounded-full"
                          style={{ width: `${Math.min((systemStatus.memory_usage_mb / 512) * 100, 100)}%` }}
                        />
                      </div>
                      <span className="text-xs text-white/40">{systemStatus.memory_usage_mb}MB</span>
                    </div>
                    {systemStatus.pending_approvals > 0 && (
                      <button
                        onClick={() => navigate('/activity')}
                        className="flex items-center gap-1.5 px-2.5 py-1 bg-amber-500/10 border border-amber-500/20 rounded-lg text-xs font-medium text-amber-400/80 hover:bg-amber-500/15 transition-colors"
                      >
                        <Shield className="w-3 h-3" />
                        {systemStatus.pending_approvals} approvals
                      </button>
                    )}
                  </div>
                </div>
              </GlassPanel>
            </motion.div>
          )}
        </motion.div>
      </div>

      {/* Deploy Log Overlay */}
      {bridge.deployLogs.length > 0 && (
        <div className="fixed bottom-4 right-4 w-96 max-h-64 z-50">
          <GlassPanel padding="none" className="border border-white/[0.1] shadow-lg">
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/[0.06]">
              <div className="flex items-center gap-2">
                {bridge.deploying ? (
                  <Loader2 className="w-3.5 h-3.5 text-blue-400 animate-spin" />
                ) : (
                  <Rocket className="w-3.5 h-3.5 text-emerald-400" />
                )}
                <span className="text-sm font-medium text-white/80">
                  {bridge.deploying ? 'Deploying...' : 'Deploy Complete'}
                </span>
              </div>
              <button
                onClick={bridge.clearDeployLogs}
                className="p-1 text-white/25 hover:text-white/60 hover:bg-white/[0.06] rounded transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="max-h-48 overflow-y-auto p-3">
              {bridge.deployLogs.map((log, i) => (
                <p key={i} className="text-xs font-mono text-white/55 leading-relaxed">{log}</p>
              ))}
            </div>
          </GlassPanel>
        </div>
      )}
    </div>
  );
}
