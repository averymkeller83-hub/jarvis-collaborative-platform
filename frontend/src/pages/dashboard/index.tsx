import { type ElementType } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  FolderKanban, Bot, Activity as ActivityIcon, CheckCircle,
  MessageSquare, Shield, FolderPlus, TrendingUp, TrendingDown,
  User, Info, CheckCircle2, AlertTriangle, XCircle, ArrowRight, Zap, Network, Wallet,
  Rocket, Loader2, X,
} from 'lucide-react';
import { GlassPanel, GlassCard, GlassButton, StatusIndicator } from '@/components/common';
import { Header } from '@/components/layout';
import { getProjects, getAgents, getAgentsSummary, getRecentActivities, getSystemStatus, getTelegramMessages, getUsageTotals, getUsageByAgent, getKimiBalance } from '@/lib/api';
import type { TelegramMessage, TokenUsageSummary } from '@/lib/api';
import { formatRelativeTime, getStatusColor } from '@/lib/utils';
import type { Agent, Activity as ActivityType } from '@/types';
import { useClaudeBridge } from '@/lib/use-claude-bridge';

// Animation variants
const container = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.08 } },
};

const item = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { duration: 0.4, ease: [0.25, 0.46, 0.45, 0.94] } },
};

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 17) return 'Good afternoon';
  if (hour >= 17 && hour < 21) return 'Good evening';
  return 'Good night';
}

// Mini SVG sparkline
function Sparkline({ data, color }: { data: number[]; color: string }) {
  if (!data || data.length < 2) return null;
  const max = Math.max(...data, 1);
  const min = Math.min(...data, 0);
  const range = max - min || 1;
  const width = 72;
  const height = 24;
  const points = data
    .map((v, i) => {
      const x = (i / (data.length - 1)) * width;
      const y = height - ((v - min) / range) * (height - 4) - 2;
      return `${x},${y}`;
    })
    .join(' ');

  return (
    <svg width={width} height={height} className="opacity-50">
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  );
}

// Mini SVG ring for CPU/memory
function MiniRing({ percent, color }: { percent: number; color: string }) {
  const r = 10;
  const circ = 2 * Math.PI * r;
  const offset = circ - (Math.min(percent, 100) / 100) * circ;
  return (
    <svg width="28" height="28" className="transform -rotate-90">
      <circle cx="14" cy="14" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="3" />
      <circle cx="14" cy="14" r={r} fill="none" stroke={color} strokeWidth="3"
        strokeDasharray={circ} strokeDashoffset={offset} strokeLinecap="round" />
    </svg>
  );
}

// Enhanced stat card
function StatCard({
  title, value, icon: Icon, color, trend, change, sparklineData,
}: {
  title: string;
  value: number | string;
  icon: ElementType;
  color: string;
  trend?: string;
  change?: number;
  sparklineData?: number[];
}) {
  return (
    <motion.div variants={item}>
      <GlassCard className="p-5">
        <div className="flex items-start justify-between">
          <div className="flex-1">
            <p className="text-sm text-white/50 mb-1">{title}</p>
            <div className="flex items-baseline gap-2">
              <p className="text-3xl font-bold text-white">{value}</p>
              {change !== undefined && change !== 0 && (
                <span className={`flex items-center gap-0.5 text-xs font-medium ${change > 0 ? 'text-green-400' : 'text-red-400'}`}>
                  {change > 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                  {Math.abs(change)}%
                </span>
              )}
            </div>
            {trend && <p className="text-xs text-white/40 mt-1">{trend}</p>}
          </div>
          <div className="flex flex-col items-end gap-2">
            <div className="p-2.5 rounded-xl" style={{ backgroundColor: `${color}20` }}>
              <Icon className="w-5 h-5" style={{ color }} />
            </div>
            {sparklineData && <Sparkline data={sparklineData} color={color} />}
          </div>
        </div>
      </GlassCard>
    </motion.div>
  );
}

/** Check if an agent was spawned by a swarm (has 'swarm' in skills) */
function isSwarmAgent(agent: Agent): boolean {
  return agent.skills?.includes('swarm') ?? false;
}

/** Get the swarm role from an agent's skills (second skill after 'swarm') */
function getSwarmRole(agent: Agent): string | null {
  if (!agent.skills) return null;
  const idx = agent.skills.indexOf('swarm');
  if (idx === -1) return null;
  // The role is the other skill besides 'swarm'
  return agent.skills.find((s) => s !== 'swarm') || null;
}

// Agent row with progress bar
function AgentStatusItem({ agent }: { agent: Agent }) {
  const progress = agent.total_tasks > 0 ? (agent.completed_tasks / agent.total_tasks) * 100 : 0;
  const displayStatus = agent.effective_status || agent.status;
  const swarm = isSwarmAgent(agent);
  const role = getSwarmRole(agent);

  return (
    <div className="flex items-center gap-3 p-3 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] transition-colors">
      <StatusIndicator status={displayStatus} pulse={displayStatus === 'working'} />
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 min-w-0">
            <p className="text-sm font-medium text-white truncate">{agent.name}</p>
            {swarm && (
              <span className="flex-shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium bg-indigo-500/15 text-indigo-300 border border-indigo-500/20 rounded-md">
                <Network className="w-2.5 h-2.5" />
                {role || 'Swarm'}
              </span>
            )}
          </div>
          <span className="text-xs text-white/40 flex-shrink-0">{formatRelativeTime(agent.last_heartbeat_at || agent.spawned_at)}</span>
        </div>
        <p className="text-xs text-white/50 truncate">
          {displayStatus === 'stale' ? 'No heartbeat — possibly disconnected' : (agent.current_task || 'No active task')}
        </p>
        {agent.total_tasks > 0 && (
          <div className="mt-1.5 flex items-center gap-2">
            <div className="flex-1 h-1 rounded-full bg-white/[0.08] overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{ width: `${progress}%`, backgroundColor: getStatusColor(displayStatus) }}
              />
            </div>
            <span className="text-[10px] text-white/40">{agent.completed_tasks}/{agent.total_tasks}</span>
          </div>
        )}
      </div>
    </div>
  );
}

// Severity icon mapping
const severityConfig: Record<string, { icon: ElementType; color: string }> = {
  info: { icon: Info, color: '#007AFF' },
  success: { icon: CheckCircle2, color: '#30D158' },
  warning: { icon: AlertTriangle, color: '#FF9F0A' },
  error: { icon: XCircle, color: '#FF453A' },
  critical: { icon: XCircle, color: '#FF453A' },
};

function ActivityItem({ activity }: { activity: ActivityType }) {
  const config = severityConfig[activity.severity] || severityConfig.info;
  const SevIcon = config.icon;

  return (
    <div className="flex items-start gap-3 p-2.5 rounded-lg hover:bg-white/[0.04] transition-colors">
      <div className="p-1.5 rounded-md mt-0.5" style={{ backgroundColor: `${config.color}15` }}>
        <SevIcon className="w-3.5 h-3.5" style={{ color: config.color }} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm text-white/90 truncate">{activity.title}</p>
        <p className="text-xs text-white/40">{formatRelativeTime(activity.timestamp)}</p>
      </div>
    </div>
  );
}

// Group activities by time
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

  const quickActions = [
    { label: 'New Chat', icon: MessageSquare, color: '#007AFF', action: () => navigate('/chat') },
    { label: 'Spawn Agent', icon: Bot, color: '#30D158', action: () => navigate('/agents') },
    { label: 'Approvals', icon: Shield, color: '#FF9F0A', action: () => navigate('/activity'), badge: systemStatus?.pending_approvals },
    { label: 'New Project', icon: FolderPlus, color: '#BF5AF2', action: () => navigate('/projects') },
    { label: 'Swarm Control', icon: Network, color: '#5E5CE6', action: () => navigate('/swarm') },
    ...(bridge.isAvailable ? [{
      label: bridge.deploying ? 'Deploying...' : 'Deploy',
      icon: bridge.deploying ? Loader2 : Rocket,
      color: '#FF6B6B',
      action: () => { if (!bridge.deploying) bridge.startDeploy(); },
    }] : []),
  ];

  const activityGroups = groupActivitiesByTime(activities);

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <Header />

      <div className="flex-1 overflow-auto p-4 md:p-6">
        <motion.div
          variants={container}
          initial="hidden"
          animate="show"
          className="max-w-7xl mx-auto space-y-4 md:space-y-6"
        >
          {/* Welcome */}
          <motion.div variants={item}>
            <h1 className="text-xl md:text-2xl font-bold text-white">{getGreeting()}, Avery</h1>
            <p className="text-sm text-white/50 mt-1">Here's what's happening with your agents today.</p>
          </motion.div>

          {/* Stats Row */}
          <div className={`grid grid-cols-1 md:grid-cols-2 ${kimiBalance ? 'lg:grid-cols-6' : 'lg:grid-cols-5'} gap-4`}>
            <StatCard
              title="Total Projects"
              value={projects.length}
              icon={FolderKanban}
              color="#007AFF"
              trend="Active development"
            />
            <StatCard
              title="Active Agents"
              value={`${activeAgents}/${totalAgents}`}
              icon={Bot}
              color="#30D158"
              trend={staleAgents > 0 ? `${staleAgents} stale` : errorAgents > 0 ? `${errorAgents} errored` : 'All running smoothly'}
            />
            <StatCard
              title="Recent Activities"
              value={activities.length}
              icon={ActivityIcon}
              color="#FF9F0A"
              trend={activities.length > 0 ? 'Last hour' : 'No data yet'}
            />
            <StatCard
              title="Completed Tasks"
              value={completedTasks}
              icon={CheckCircle}
              color="#BF5AF2"
              trend="Total across all agents"
            />
            <StatCard
              title="Total Tokens (24h)"
              value={usageTotals ? formatTokenCount(usageTotals.total_tokens) : '0'}
              icon={Zap}
              color="#FFD60A"
              trend="tokens"
            />
            {kimiBalance && (
              <StatCard
                title="Kimi Balance"
                value={`$${kimiBalance.available_balance.toFixed(2)}`}
                icon={Wallet}
                color="#FF6B6B"
                trend="available balance"
              />
            )}
            {bridge.isAvailable && (
              <motion.div variants={item} className="cursor-pointer" onClick={() => navigate('/swarm')}>
                <GlassCard className="p-5 hover:bg-white/[0.06] transition-colors">
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <p className="text-sm text-white/50 mb-1">Swarm Status</p>
                      <div className="flex items-baseline gap-2">
                        <p className="text-3xl font-bold text-white">
                          {(bridge.swarmStatus as any)?.active ? 'Active' : 'Inactive'}
                        </p>
                      </div>
                      <p className="text-xs text-white/40 mt-1">
                        {(bridge.swarmStatus as any)?.active
                          ? `${(bridge.swarmStatus as any)?.agents?.length || 0} agents`
                          : 'No swarm running'}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-xl bg-indigo-500/20">
                      <Network className="w-5 h-5 text-indigo-400" />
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
                className="flex items-center justify-between p-4 rounded-xl bg-indigo-500/10 border border-indigo-500/20 cursor-pointer hover:bg-indigo-500/15 transition-colors"
                onClick={() => navigate('/swarm')}
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-indigo-500/20">
                    <Network className="w-5 h-5 text-indigo-400" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-indigo-300">Swarm Active</span>
                      <span className="w-2 h-2 rounded-full bg-indigo-400 animate-pulse" />
                    </div>
                    <p className="text-xs text-indigo-300/60 mt-0.5">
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

          {/* Quick Actions */}
          <motion.div variants={item} className="grid grid-cols-2 md:grid-cols-5 gap-3">
            {quickActions.map((qa) => (
              <GlassCard key={qa.label} hover clickable onClick={qa.action} className="!p-4">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg" style={{ backgroundColor: `${qa.color}20` }}>
                    <qa.icon className="w-5 h-5" style={{ color: qa.color }} />
                  </div>
                  <span className="text-sm font-medium text-white/90">{qa.label}</span>
                  {qa.badge !== undefined && qa.badge > 0 && (
                    <span className="ml-auto px-2 py-0.5 text-xs font-bold bg-red-500/90 text-white rounded-full">
                      {qa.badge}
                    </span>
                  )}
                </div>
              </GlassCard>
            ))}
          </motion.div>

          {/* API Usage */}
          <motion.div variants={item}>
            <GlassPanel padding="none">
              <div className="p-4 border-b border-white/[0.06]">
                <h2 className="text-lg font-semibold text-white">API Usage</h2>
              </div>
              <div className="p-4">
                {usageByAgent.length === 0 ? (
                  <p className="text-center text-white/50 py-6">No usage data yet</p>
                ) : (
                  <div className="space-y-3">
                    {[...usageByAgent]
                      .sort((a: TokenUsageSummary, b: TokenUsageSummary) => b.total_tokens - a.total_tokens)
                      .map((agent: TokenUsageSummary) => {
                        const maxTokens = Math.max(...usageByAgent.map((a: TokenUsageSummary) => a.total_tokens), 1);
                        const pct = (agent.total_tokens / maxTokens) * 100;
                        return (
                          <div key={agent.agent_id} className="p-3 rounded-lg bg-white/[0.04]">
                            <div className="flex items-center justify-between mb-1.5">
                              <div className="flex items-center gap-2">
                                <Zap className="w-3.5 h-3.5 text-yellow-400" />
                                <span className="text-sm font-medium text-white">{agent.agent_name}</span>
                              </div>
                              <div className="flex items-center gap-3 text-xs text-white/50">
                                <span>{formatTokenCount(agent.total_tokens)} tokens</span>
                                <span className="text-white/30">|</span>
                                <span>In: {formatTokensCompact(agent.total_input)}</span>
                                <span>Out: {formatTokensCompact(agent.total_output)}</span>
                                <span className="text-white/30">|</span>
                                <span>{formatRelativeTime(agent.last_used)}</span>
                              </div>
                            </div>
                            <div className="h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
                              <div
                                className="h-full rounded-full bg-yellow-400/60 transition-all duration-500"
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
          <motion.div variants={item} className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Active Agents */}
            <GlassPanel className="lg:col-span-2" padding="none">
              <div className="p-4 border-b border-white/[0.06] flex items-center justify-between">
                <h2 className="text-lg font-semibold text-white">Active Agents</h2>
                <GlassButton variant="ghost" size="sm" onClick={() => navigate('/agents')}>
                  View All <ArrowRight className="w-3.5 h-3.5" />
                </GlassButton>
              </div>
              <div className="p-4">
                {agents.length === 0 ? (
                  <p className="text-center text-white/50 py-8">No active agents</p>
                ) : (
                  <div className="space-y-2">
                    {agents.slice(0, 5).map((agent) => (
                      <AgentStatusItem key={agent.id} agent={agent} />
                    ))}
                  </div>
                )}
              </div>
            </GlassPanel>

            {/* Recent Activity */}
            <GlassPanel padding="none">
              <div className="p-4 border-b border-white/[0.06]">
                <h2 className="text-lg font-semibold text-white">Recent Activity</h2>
              </div>
              <div className="p-2 max-h-[400px] overflow-y-auto">
                {activities.length === 0 ? (
                  <p className="text-center text-white/50 py-8">No recent activity</p>
                ) : (
                  <div className="space-y-1">
                    {activityGroups.map((group) => (
                      <div key={group.label}>
                        <p className="px-3 pt-3 pb-1 text-[11px] font-semibold text-white/30 uppercase tracking-wider">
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
              <div className="p-4 border-b border-white/[0.06] flex items-center justify-between">
                <h2 className="text-lg font-semibold text-white">Recent Chats</h2>
                <GlassButton variant="ghost" size="sm" onClick={() => navigate('/chat')}>
                  View All <ArrowRight className="w-3.5 h-3.5" />
                </GlassButton>
              </div>
              <div className="p-4">
                {recentChats.length === 0 ? (
                  <p className="text-center text-white/50 py-6">No recent messages</p>
                ) : (
                  <div className="space-y-2">
                    {recentChats.slice(0, 4).map((msg: TelegramMessage) => (
                      <div
                        key={msg.id}
                        className="flex items-start gap-3 p-2.5 rounded-lg hover:bg-white/[0.04] cursor-pointer transition-colors"
                        onClick={() => navigate('/chat')}
                      >
                        <div className="w-8 h-8 rounded-lg bg-white/[0.08] border border-white/[0.1] flex items-center justify-center flex-shrink-0">
                          {msg.is_bot ? <Bot className="w-4 h-4 text-white/60" /> : <User className="w-4 h-4 text-blue-400" />}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-medium text-white/70">{msg.author}</span>
                            <span className="text-xs text-white/30">{formatRelativeTime(msg.timestamp)}</span>
                          </div>
                          <p className="text-sm text-white/50 truncate">{msg.content}</p>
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
              <GlassPanel className="p-4">
                <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 md:gap-4">
                  <div className="flex items-center gap-4 md:gap-5 flex-wrap">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                      <span className="text-sm font-medium text-white/80">System Online</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-sm text-white/50">
                      <span>v{systemStatus.version}</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-sm text-white/50">
                      <span>Uptime: {formatUptime(systemStatus.uptime_seconds)}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-4 md:gap-5 flex-wrap">
                    <div className="flex items-center gap-2">
                      <MiniRing percent={systemStatus.cpu_usage_percent} color="#007AFF" />
                      <span className="text-xs text-white/50">CPU {Math.round(systemStatus.cpu_usage_percent)}%</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="w-16 h-1.5 bg-white/[0.08] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-green-500 rounded-full"
                          style={{ width: `${Math.min((systemStatus.memory_usage_mb / 512) * 100, 100)}%` }}
                        />
                      </div>
                      <span className="text-xs text-white/50">{systemStatus.memory_usage_mb}MB</span>
                    </div>
                    {systemStatus.pending_approvals > 0 && (
                      <button
                        onClick={() => navigate('/activity')}
                        className="flex items-center gap-1.5 px-2.5 py-1 bg-orange-500/20 border border-orange-500/30 rounded-lg text-xs font-medium text-orange-400 hover:bg-orange-500/30 transition-colors"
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
          <GlassPanel padding="none" className="border border-white/[0.12] shadow-2xl">
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/[0.08]">
              <div className="flex items-center gap-2">
                {bridge.deploying ? (
                  <Loader2 className="w-3.5 h-3.5 text-blue-400 animate-spin" />
                ) : (
                  <Rocket className="w-3.5 h-3.5 text-green-400" />
                )}
                <span className="text-sm font-medium text-white">
                  {bridge.deploying ? 'Deploying...' : 'Deploy Complete'}
                </span>
              </div>
              <button
                onClick={bridge.clearDeployLogs}
                className="p-1 text-white/30 hover:text-white/70 hover:bg-white/[0.08] rounded transition-all"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="max-h-48 overflow-y-auto p-3">
              {bridge.deployLogs.map((log, i) => (
                <p key={i} className="text-xs font-mono text-white/70 leading-relaxed">{log}</p>
              ))}
            </div>
          </GlassPanel>
        </div>
      )}
    </div>
  );
}
