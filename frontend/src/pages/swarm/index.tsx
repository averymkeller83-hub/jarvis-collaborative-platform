import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import {
  Network, Play, Square, ChevronDown, Users, Cpu, ToggleLeft, ToggleRight, Trash2,
  Loader2, Clock, History, FileText,
} from 'lucide-react';
import { GlassPanel, GlassCard, GlassButton, StatusIndicator } from '@/components/common';
import { Header } from '@/components/layout';
import { getSettings, updateSetting, getSwarmSessions } from '@/lib/api';
import type { SwarmSession } from '@/lib/api';
import { useClaudeBridge } from '@/lib/use-claude-bridge';

const container = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.08 } },
};

const item = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { duration: 0.4, ease: [0.25, 0.46, 0.45, 0.94] } },
};

const TOPOLOGIES = ['star', 'mesh', 'hierarchical', 'hierarchical-mesh', 'ring'] as const;

// ─── Topology Visualization ──────────────────────────────────────────

const AGENT_TYPE_COLORS: Record<string, string> = {
  coder: '#BF5AF2',
  reviewer: '#007AFF',
  tester: '#30D158',
  planner: '#FF9F0A',
  researcher: '#5E5CE6',
  coordinator: '#FF453A',
};

function getAgentColor(type: string, status: string): string {
  if (status === 'error') return '#FF453A';
  if (status === 'idle') return 'rgba(255,255,255,0.3)';
  return AGENT_TYPE_COLORS[type] || '#30D158';
}

function TopologyVisualization({ topology, agents }: {
  topology: string;
  agents: Array<{ name: string; type: string; status: string }>;
}) {
  const agentCount = agents.length || 3; // Show placeholder if no agents
  const width = 320;
  const height = 150;
  const cx = width / 2;
  const cy = height / 2;

  const nodes: Array<{ x: number; y: number; label: string; color: string }> = [];
  const lines: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];

  if (topology === 'star') {
    // Central hub with radiating connections
    const hubColor = agents[0] ? getAgentColor(agents[0].type, agents[0].status) : 'rgba(255,255,255,0.3)';
    nodes.push({ x: cx, y: cy, label: agents[0]?.name || 'Hub', color: hubColor });
    const outerCount = Math.max(agentCount - 1, 2);
    const radius = 55;
    for (let i = 0; i < outerCount; i++) {
      const angle = (2 * Math.PI * i) / outerCount - Math.PI / 2;
      const nx = cx + radius * Math.cos(angle);
      const ny = cy + radius * Math.sin(angle);
      const agent = agents[i + 1];
      nodes.push({
        x: nx, y: ny,
        label: agent?.name || `Agent ${i + 1}`,
        color: agent ? getAgentColor(agent.type, agent.status) : 'rgba(255,255,255,0.3)',
      });
      lines.push({ x1: cx, y1: cy, x2: nx, y2: ny });
    }
  } else if (topology === 'hierarchical') {
    // Tree structure with Queen at top
    const queenColor = agents[0] ? getAgentColor(agents[0].type, agents[0].status) : 'rgba(255,255,255,0.3)';
    nodes.push({ x: cx, y: 20, label: agents[0]?.name || 'Queen', color: queenColor });
    const remaining = Math.max(agentCount - 1, 2);
    // Split into supervisors (top row) and workers (bottom row)
    const supCount = Math.min(Math.ceil(remaining / 3), 3);
    const workerCount = remaining - supCount;
    const supSpacing = Math.min(80, (width - 80) / Math.max(supCount - 1, 1));
    const supStartX = cx - (supSpacing * (supCount - 1)) / 2;
    const supY = 65;
    for (let i = 0; i < supCount; i++) {
      const nx = supStartX + supSpacing * i;
      const agent = agents[i + 1];
      nodes.push({
        x: nx, y: supY,
        label: agent?.name || `Sup ${i + 1}`,
        color: agent ? getAgentColor(agent.type, agent.status) : 'rgba(255,255,255,0.3)',
      });
      lines.push({ x1: cx, y1: 20, x2: nx, y2: supY });
    }
    if (workerCount > 0) {
      const workerSpacing = Math.min(60, (width - 60) / Math.max(workerCount - 1, 1));
      const workerStartX = cx - (workerSpacing * (workerCount - 1)) / 2;
      const workerY = 115;
      let supIdx = 0;
      for (let i = 0; i < workerCount; i++) {
        const nx = workerStartX + workerSpacing * i;
        const agent = agents[i + 1 + supCount];
        nodes.push({
          x: nx, y: workerY,
          label: agent?.name || `Worker ${i + 1}`,
          color: agent ? getAgentColor(agent.type, agent.status) : 'rgba(255,255,255,0.3)',
        });
        // Connect each worker to its nearest supervisor
        const parentX = supStartX + supSpacing * supIdx;
        lines.push({ x1: parentX, y1: supY, x2: nx, y2: workerY });
        if (supIdx < supCount - 1 && (i + 1) >= Math.ceil(workerCount / supCount) * (supIdx + 1)) {
          supIdx++;
        }
      }
    }
  } else if (topology === 'mesh' || topology === 'hierarchical-mesh') {
    // Ring layout, all connected
    const count = Math.max(agentCount, 3);
    const radius = 50;
    const meshNodes: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < count; i++) {
      const angle = (2 * Math.PI * i) / count - Math.PI / 2;
      const nx = cx + radius * Math.cos(angle);
      const ny = cy + radius * Math.sin(angle);
      const agent = agents[i];
      meshNodes.push({ x: nx, y: ny });
      nodes.push({
        x: nx, y: ny,
        label: agent?.name || `Agent ${i + 1}`,
        color: agent ? getAgentColor(agent.type, agent.status) : 'rgba(255,255,255,0.3)',
      });
    }
    // Connect all pairs
    for (let i = 0; i < count; i++) {
      for (let j = i + 1; j < count; j++) {
        lines.push({ x1: meshNodes[i].x, y1: meshNodes[i].y, x2: meshNodes[j].x, y2: meshNodes[j].y });
      }
    }
  } else {
    // Pipeline: horizontal line with arrows
    const count = Math.max(agentCount, 2);
    const spacing = Math.min(60, (width - 80) / (count - 1));
    const startX = cx - (spacing * (count - 1)) / 2;
    for (let i = 0; i < count; i++) {
      const nx = startX + spacing * i;
      const agent = agents[i];
      nodes.push({
        x: nx, y: cy,
        label: agent?.name || `Stage ${i + 1}`,
        color: agent ? getAgentColor(agent.type, agent.status) : 'rgba(255,255,255,0.3)',
      });
      if (i < count - 1) {
        lines.push({ x1: nx + 14, y1: cy, x2: startX + spacing * (i + 1) - 14, y2: cy });
      }
    }
  }

  return (
    <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} className="mx-auto">
      {/* Lines */}
      {lines.map((l, i) => (
        <line
          key={i}
          x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2}
          stroke="rgba(255,255,255,0.12)"
          strokeWidth="1.5"
          strokeDasharray={topology === 'ring' ? undefined : '4 3'}
        />
      ))}
      {/* Pipeline arrows */}
      {topology === 'ring' && lines.map((l, i) => {
        const mx = (l.x1 + l.x2) / 2;
        return (
          <polygon
            key={`arrow-${i}`}
            points={`${mx - 4},${l.y1 - 4} ${mx + 4},${l.y1} ${mx - 4},${l.y1 + 4}`}
            fill="rgba(255,255,255,0.25)"
          />
        );
      })}
      {/* Nodes */}
      {nodes.map((n, i) => (
        <g key={i}>
          <circle cx={n.x} cy={n.y} r={12} fill={n.color} opacity={0.85} />
          <circle cx={n.x} cy={n.y} r={12} fill="none" stroke={n.color} strokeWidth="1.5" opacity={0.5} />
          <text
            x={n.x}
            y={n.y + 22}
            textAnchor="middle"
            fill="rgba(255,255,255,0.5)"
            fontSize="9"
            fontFamily="monospace"
          >
            {n.label.length > 10 ? n.label.slice(0, 10) + '…' : n.label}
          </text>
        </g>
      ))}
    </svg>
  );
}

// ─── Session History ─────────────────────────────────────────────────

function formatDuration(start: string, end?: string): string {
  const s = new Date(start).getTime();
  const e = end ? new Date(end).getTime() : Date.now();
  const diff = Math.max(0, e - s);
  const mins = Math.floor(diff / 60000);
  const hours = Math.floor(mins / 60);
  if (hours > 0) return `${hours}h ${mins % 60}m`;
  if (mins > 0) return `${mins}m`;
  return `${Math.floor(diff / 1000)}s`;
}

function formatTimeAgo(ts: string): string {
  const diff = Date.now() - new Date(ts).getTime();
  const mins = Math.floor(diff / 60000);
  const hours = Math.floor(mins / 60);
  const days = Math.floor(hours / 24);
  if (days > 0) return `${days}d ago`;
  if (hours > 0) return `${hours}h ago`;
  if (mins > 0) return `${mins}m ago`;
  return 'just now';
}

// ─── Main Component ──────────────────────────────────────────────────

export function Swarm() {
  const queryClient = useQueryClient();
  const {
    swarmStatus, swarmLogs, sendSwarmCommand, isAvailable, clearSwarmLogs,
    swarmInitializing, swarmStopping,
    swarmStatusUpdate, swarmAgentUpdates, swarmOutputLog, swarmStopped, clearSwarmOutputLog,
  } = useClaudeBridge();
  const logsEndRef = useRef<HTMLDivElement>(null);
  const [topology, setTopology] = useState('hierarchical-mesh');
  const [maxAgents, setMaxAgents] = useState(5);
  const [taskDescription, setTaskDescription] = useState('');

  const { data: settings } = useQuery({
    queryKey: ['settings'],
    queryFn: getSettings,
    refetchInterval: 10000,
  });

  const { data: sessions = [] } = useQuery({
    queryKey: ['swarm-sessions'],
    queryFn: getSwarmSessions,
    refetchInterval: 15000,
  });

  const rufloEnabled = settings?.ruflo_enabled ?? false;

  // Sync local state from settings
  useEffect(() => {
    if (settings?.ruflo_topology) setTopology(settings.ruflo_topology);
    if (settings?.ruflo_max_agents) setMaxAgents(settings.ruflo_max_agents);
  }, [settings]);

  // Auto-scroll logs
  useEffect(() => {
    logsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [swarmLogs]);

  const toggleEnabled = async () => {
    await updateSetting('ruflo_enabled', !rufloEnabled);
    queryClient.invalidateQueries({ queryKey: ['settings'] });
  };

  const handleTopologyChange = async (value: string) => {
    setTopology(value);
    await updateSetting('ruflo_topology', value);
    queryClient.invalidateQueries({ queryKey: ['settings'] });
  };

  const handleMaxAgentsChange = async (value: number) => {
    const clamped = Math.max(1, Math.min(15, value));
    setMaxAgents(clamped);
    await updateSetting('ruflo_max_agents', clamped);
    queryClient.invalidateQueries({ queryKey: ['settings'] });
  };

  // Prefer new protocol swarmStatusUpdate data; fall back to legacy swarmStatus
  const agents = (swarmStatusUpdate?.agents || (swarmStatus as any)?.agents) as Array<{
    name: string;
    type: string;
    role?: string;
    status: string;
    current_task?: string;
    progress?: number;
  }> | undefined;

  const swarmActive = swarmStopped ? false : (swarmStatusUpdate?.active === true || (swarmStatus as any)?.active === true);

  // Calculate elapsed time since swarm init
  const [elapsed, setElapsed] = useState('');
  useEffect(() => {
    if (!swarmActive) { setElapsed(''); return; }
    const activeSession = sessions.find((s: SwarmSession) => s.status === 'active');
    if (!activeSession) return;
    const update = () => setElapsed(formatDuration(activeSession.started_at));
    update();
    const iv = setInterval(update, 1000);
    return () => clearInterval(iv);
  }, [swarmActive, sessions]);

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
          {/* Page Title */}
          <motion.div variants={item}>
            <h1 className="text-xl md:text-2xl font-bold text-white">Swarm Control</h1>
            <p className="text-sm text-white/50 mt-1">Manage multi-agent swarm orchestration.</p>
          </motion.div>

          {/* Status Cards Row */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <motion.div variants={item}>
              <GlassCard className="p-5">
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <p className="text-sm text-white/50 mb-1">Swarm Status</p>
                    <div className="flex items-center gap-2">
                      <StatusIndicator status={swarmActive ? 'working' : 'idle'} pulse={swarmActive} />
                      <p className="text-lg font-bold text-white">{swarmActive ? 'Active' : 'Inactive'}</p>
                    </div>
                    {elapsed && <p className="text-xs text-white/40 mt-1">Running for {elapsed}</p>}
                  </div>
                  <div className="flex flex-col items-end gap-2">
                    <div className="p-2.5 rounded-xl bg-blue-500/20">
                      <Network className="w-5 h-5 text-blue-400" />
                    </div>
                    {!isAvailable && (
                      <span className="text-[10px] text-red-400/70">Bridge offline</span>
                    )}
                  </div>
                </div>
              </GlassCard>
            </motion.div>

            <motion.div variants={item}>
              <GlassCard className="p-5">
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <p className="text-sm text-white/50 mb-1">Topology</p>
                    <p className="text-lg font-bold text-white capitalize">{topology}</p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-purple-500/20">
                    <Cpu className="w-5 h-5 text-purple-400" />
                  </div>
                </div>
              </GlassCard>
            </motion.div>

            <motion.div variants={item}>
              <GlassCard className="p-5">
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <p className="text-sm text-white/50 mb-1">Max Agents</p>
                    <p className="text-lg font-bold text-white">{maxAgents}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      onClick={toggleEnabled}
                      className="flex items-center gap-2 text-sm transition-colors"
                    >
                      {rufloEnabled ? (
                        <ToggleRight className="w-8 h-8 text-green-400" />
                      ) : (
                        <ToggleLeft className="w-8 h-8 text-white/30" />
                      )}
                    </button>
                    <div className="p-2.5 rounded-xl bg-green-500/20">
                      <Users className="w-5 h-5 text-green-400" />
                    </div>
                  </div>
                </div>
              </GlassCard>
            </motion.div>
          </div>

          {/* Topology Visualization */}
          <motion.div variants={item}>
            <GlassPanel padding="none">
              <div className="p-4 border-b border-white/[0.06]">
                <h2 className="text-lg font-semibold text-white">Topology</h2>
              </div>
              <div className="p-4">
                <TopologyVisualization topology={topology} agents={agents || []} />
              </div>
            </GlassPanel>
          </motion.div>

          {/* Swarm Controls */}
          <motion.div variants={item}>
            <GlassPanel padding="none">
              <div className="p-4 border-b border-white/[0.06]">
                <h2 className="text-lg font-semibold text-white">Swarm Controls</h2>
              </div>
              <div className="p-4 flex flex-wrap items-center gap-4">
                <GlassButton
                  variant="primary"
                  onClick={() => sendSwarmCommand('swarm.init', { topology, maxAgents, task: taskDescription || undefined })}
                  disabled={!isAvailable || swarmInitializing}
                >
                  {swarmInitializing ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Play className="w-4 h-4" />
                  )}
                  {swarmInitializing ? 'Initializing...' : 'Initialize Swarm'}
                </GlassButton>

                <GlassButton
                  variant="destructive"
                  onClick={() => sendSwarmCommand('swarm.stop')}
                  disabled={!isAvailable || swarmStopping}
                >
                  {swarmStopping ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Square className="w-4 h-4" />
                  )}
                  {swarmStopping ? 'Stopping...' : 'Stop Swarm'}
                </GlassButton>

                <div className="flex items-center gap-2">
                  <label className="text-sm text-white/50">Topology</label>
                  <div className="relative">
                    <select
                      value={topology}
                      onChange={(e) => handleTopologyChange(e.target.value)}
                      className="appearance-none bg-white/[0.06] border border-white/[0.1] rounded-lg px-3 py-2 pr-8 text-sm text-white focus:outline-none focus:border-blue-500/50 transition-all"
                    >
                      {TOPOLOGIES.map((t) => (
                        <option key={t} value={t} className="bg-gray-900 text-white">
                          {t}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-white/40 pointer-events-none" />
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <label className="text-sm text-white/50">Max Agents</label>
                  <input
                    type="number"
                    min={1}
                    max={15}
                    value={maxAgents}
                    onChange={(e) => handleMaxAgentsChange(Number(e.target.value))}
                    className="w-20 bg-white/[0.06] border border-white/[0.1] rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500/50 transition-all"
                  />
                </div>
              </div>
              <div className="px-4 pb-4">
                <label className="text-sm text-white/50 mb-1.5 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5" />
                  Task Description
                </label>
                <textarea
                  value={taskDescription}
                  onChange={(e) => setTaskDescription(e.target.value)}
                  placeholder="Describe what the swarm should work on..."
                  rows={3}
                  className="w-full bg-white/[0.06] border border-white/[0.1] rounded-lg px-3 py-2 text-sm text-white placeholder-white/30 focus:outline-none focus:border-blue-500/50 transition-all resize-none"
                />
              </div>
            </GlassPanel>
          </motion.div>

          {/* Active Swarm Agents — Enhanced */}
          <motion.div variants={item}>
            <GlassPanel padding="none">
              <div className="p-4 border-b border-white/[0.06]">
                <h2 className="text-lg font-semibold text-white">Active Swarm Agents</h2>
              </div>
              <div className="p-4">
                {!agents || agents.length === 0 ? (
                  <p className="text-center text-white/50 py-8">No active swarm agents</p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {agents.map((agent, idx) => {
                      const agentColor = AGENT_TYPE_COLORS[agent.type] || '#5E5CE6';
                      return (
                        <div
                          key={agent.name + idx}
                          className="p-3 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] transition-colors border border-white/[0.06]"
                        >
                          <div className="flex items-start gap-3">
                            <StatusIndicator status={agent.status} pulse={agent.status === 'working'} />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <p className="text-sm font-medium text-white truncate">{agent.name}</p>
                                <span
                                  className="px-1.5 py-0.5 text-[9px] font-medium rounded border"
                                  style={{
                                    backgroundColor: `${agentColor}15`,
                                    color: agentColor,
                                    borderColor: `${agentColor}30`,
                                  }}
                                >
                                  {agent.role || agent.type}
                                </span>
                                {elapsed && (
                                  <span className="flex items-center gap-1 text-[10px] text-white/30">
                                    <Clock className="w-3 h-3" />
                                    {elapsed}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-white/50 truncate mt-1">{agent.current_task || 'No active task'}</p>
                              {typeof agent.progress === 'number' && (
                                <div className="mt-2">
                                  <div className="flex items-center justify-between mb-0.5">
                                    <span className="text-[10px] text-white/40">Progress</span>
                                    <span className="text-[10px] text-white/40">{agent.progress}%</span>
                                  </div>
                                  <div className="h-1 rounded-full bg-white/[0.08] overflow-hidden">
                                    <div
                                      className="h-full rounded-full transition-all duration-500"
                                      style={{ width: `${agent.progress}%`, backgroundColor: agentColor }}
                                    />
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </GlassPanel>
          </motion.div>

          {/* Live Output (new protocol: swarm_output) */}
          <motion.div variants={item}>
            <GlassPanel padding="none">
              <div className="p-4 border-b border-white/[0.06] flex items-center justify-between">
                <h2 className="text-lg font-semibold text-white">Live Output</h2>
                <GlassButton
                  variant="ghost"
                  size="sm"
                  onClick={() => { clearSwarmLogs(); clearSwarmOutputLog(); }}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear
                </GlassButton>
              </div>
              <div className="max-h-96 overflow-y-auto p-4">
                {swarmOutputLog.length === 0 && swarmLogs.length === 0 ? (
                  <p className="text-center text-white/50 py-8">No output yet — initialize a swarm to see live logs</p>
                ) : (
                  <div className="space-y-0.5">
                    {(swarmOutputLog.length > 0 ? swarmOutputLog : swarmLogs.map((l) => ({ stream: 'stdout' as const, data: l, timestamp: '', session_id: null }))).map((entry, idx) => (
                      <div key={idx} className="flex gap-2 items-start">
                        {typeof entry === 'object' && 'stream' in entry && (
                          <span className={`text-[10px] font-mono mt-0.5 flex-shrink-0 w-10 ${entry.stream === 'stderr' ? 'text-red-400/60' : 'text-blue-400/40'}`}>
                            {entry.stream === 'stderr' ? 'err' : 'out'}
                          </span>
                        )}
                        <p className={`text-sm font-mono leading-relaxed flex-1 ${typeof entry === 'object' && 'stream' in entry && entry.stream === 'stderr' ? 'text-red-300/70' : 'text-white/70'}`}>
                          {typeof entry === 'object' && 'data' in entry ? entry.data : String(entry)}
                        </p>
                      </div>
                    ))}
                    <div ref={logsEndRef} />
                  </div>
                )}
              </div>
            </GlassPanel>
          </motion.div>

          {/* Agent Updates (new protocol: swarm_agent_update) */}
          {swarmAgentUpdates.length > 0 && (
            <motion.div variants={item}>
              <GlassPanel padding="none">
                <div className="p-4 border-b border-white/[0.06]">
                  <h2 className="text-lg font-semibold text-white">Agent Status Changes</h2>
                </div>
                <div className="max-h-48 overflow-y-auto p-4">
                  <div className="space-y-1">
                    {swarmAgentUpdates.slice(-20).map((update, idx) => (
                      <div key={idx} className="flex items-center gap-2 text-sm">
                        <span className="text-white/70 font-mono">{update.agent.name || update.agent.id}</span>
                        <span className="text-white/30">{update.previous_status || 'new'}</span>
                        <span className="text-white/30">&rarr;</span>
                        <span className={`font-medium ${
                          update.agent.status === 'working' ? 'text-green-400' :
                          update.agent.status === 'error' ? 'text-red-400' :
                          update.agent.status === 'terminated' ? 'text-white/40' :
                          'text-blue-400'
                        }`}>{update.agent.status}</span>
                        {update.timestamp && (
                          <span className="text-[10px] text-white/20 ml-auto">{new Date(update.timestamp).toLocaleTimeString()}</span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </GlassPanel>
            </motion.div>
          )}

          {/* Recent Sessions */}
          <motion.div variants={item}>
            <GlassPanel padding="none">
              <div className="p-4 border-b border-white/[0.06]">
                <div className="flex items-center gap-2">
                  <History className="w-4 h-4 text-white/50" />
                  <h2 className="text-lg font-semibold text-white">Recent Sessions</h2>
                </div>
              </div>
              <div className="p-4">
                {sessions.length === 0 ? (
                  <p className="text-center text-white/50 py-8">No swarm sessions yet</p>
                ) : (
                  <div className="space-y-2">
                    {sessions.map((session: SwarmSession) => (
                      <div
                        key={session.id}
                        className="flex items-center gap-3 p-3 rounded-lg bg-white/[0.04]"
                      >
                        <div className={`w-2 h-2 rounded-full flex-shrink-0 ${
                          session.status === 'active' ? 'bg-green-400 animate-pulse' : 'bg-white/20'
                        }`} />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium text-white capitalize">{session.topology}</span>
                            <span className="text-[10px] text-white/30">|</span>
                            <span className="text-xs text-white/50">{session.max_agents} agents max</span>
                            {session.agent_count > 0 && (
                              <>
                                <span className="text-[10px] text-white/30">|</span>
                                <span className="text-xs text-white/50">{session.agent_count} active</span>
                              </>
                            )}
                          </div>
                          <div className="flex items-center gap-2 mt-0.5">
                            <span className="text-[11px] text-white/30">{formatTimeAgo(session.started_at)}</span>
                            <span className="text-[10px] text-white/20">·</span>
                            <span className="text-[11px] text-white/30">
                              Duration: {formatDuration(session.started_at, session.stopped_at)}
                            </span>
                            <span className={`px-1.5 py-0.5 text-[9px] font-medium rounded ${
                              session.status === 'active'
                                ? 'bg-green-500/15 text-green-400 border border-green-500/20'
                                : 'bg-white/[0.04] text-white/40 border border-white/[0.06]'
                            }`}>
                              {session.status}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </GlassPanel>
          </motion.div>
        </motion.div>
      </div>
    </div>
  );
}
