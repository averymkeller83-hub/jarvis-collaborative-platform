import { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Bot, Plus, Play, Pause, Square, MessageSquare, X, Pencil, Brain, Trash2, Save, Zap, AlertTriangle, RefreshCw, Clock, ChevronRight, ArrowLeft, Activity, Network } from 'lucide-react';
import { GlassCard, GlassButton, SearchInput, EmptyState, StatusIndicator, LoadingSpinner } from '@/components/common';
import { Header } from '@/components/layout';
import { getAgents, sendAgentSignal, spawnAgent, updateAgent, getAgentMemories, updateAgentMemory, deleteAgentMemory, getUsageByAgent, getAgentUsage, purgeStaleAgents } from '@/lib/api';
import type { TokenUsageSummary, TokenUsageRecord } from '@/lib/api';
import { AGENT_SKILL_PRESETS } from '@/lib/constants';
import { formatRelativeTime, formatDate, truncate } from '@/lib/utils';
import type { Agent, Memory } from '@/types';

// ─── Helpers ─────────────────────────────────────────────────────────

function formatTokens(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M';
  if (n >= 1_000) return (n / 1_000).toFixed(1) + 'K';
  return String(n);
}

/** Resolve the display status: use effective_status from API if present, otherwise raw status */
function resolveStatus(agent: Agent): string {
  return agent.effective_status || agent.status;
}

/** Check if an agent was spawned by a swarm (has 'swarm' in skills) */
function isSwarmAgent(agent: Agent): boolean {
  return agent.skills?.includes('swarm') ?? false;
}

/** Get the swarm role from an agent's skills */
function getSwarmRole(agent: Agent): string | null {
  if (!agent.skills) return null;
  const idx = agent.skills.indexOf('swarm');
  if (idx === -1) return null;
  return agent.skills.find((s) => s !== 'swarm') || null;
}

// ─── Agent Modal (Spawn / Edit) ──────────────────────────────────────

interface AgentModalProps {
  agent?: Agent | null;
  onClose: () => void;
  onSaved: () => void;
}

function AgentModal({ agent, onClose, onSaved }: AgentModalProps) {
  const isEdit = !!agent;
  const [name, setName] = useState(agent?.name || '');
  const [task, setTask] = useState(agent?.current_task || '');
  const [systemPrompt, setSystemPrompt] = useState(agent?.system_prompt || '');
  const [selectedSkills, setSelectedSkills] = useState<string[]>(agent?.skills || []);
  const [saving, setSaving] = useState(false);

  const toggleSkill = (id: string) => {
    setSelectedSkills((prev) =>
      prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]
    );
  };

  const handleSubmit = async () => {
    if (!name.trim()) return;
    setSaving(true);

    const skillPrompts = selectedSkills
      .map((id) => AGENT_SKILL_PRESETS.find((s) => s.id === id)?.prompt)
      .filter(Boolean);
    const combinedPrompt = [systemPrompt.trim(), ...skillPrompts].filter(Boolean).join('\n\n');

    try {
      if (isEdit && agent) {
        await updateAgent(agent.id, {
          name: name.trim(),
          system_prompt: combinedPrompt,
          skills: selectedSkills,
          current_task: task.trim() || undefined,
        });
      } else {
        await spawnAgent({
          name: name.trim(),
          task: task.trim() || undefined,
          system_prompt: combinedPrompt,
          skills: selectedSkills,
        });
      }
      onSaved();
      onClose();
    } catch (err) {
      console.error('Agent save error:', err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-[#1a1a2e] border border-white/[0.12] rounded-2xl w-full max-w-lg mx-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08]">
          <h2 className="text-lg font-semibold text-white">{isEdit ? 'Edit Agent' : 'Spawn Agent'}</h2>
          <button onClick={onClose} className="p-1.5 text-white/40 hover:text-white hover:bg-white/[0.08] rounded-lg transition-all">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-4 space-y-4">
          <div>
            <label className="block text-sm font-medium text-white/70 mb-1.5">Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="My Assistant"
              className="w-full bg-white/[0.06] border border-white/[0.1] rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-blue-500/50 transition-all"
              autoFocus
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-white/70 mb-1.5">Task</label>
            <textarea
              value={task}
              onChange={(e) => setTask(e.target.value)}
              placeholder="What should this agent work on?"
              rows={2}
              className="w-full bg-white/[0.06] border border-white/[0.1] rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-blue-500/50 transition-all resize-none"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-white/70 mb-1.5">System Prompt <span className="text-white/30">(optional)</span></label>
            <textarea
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              placeholder="Custom instructions for this agent..."
              rows={3}
              className="w-full bg-white/[0.06] border border-white/[0.1] rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-blue-500/50 transition-all resize-none"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-white/70 mb-2">Skills</label>
            <div className="flex flex-wrap gap-2">
              {AGENT_SKILL_PRESETS.map((skill) => (
                <button
                  key={skill.id}
                  onClick={() => toggleSkill(skill.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all border ${
                    selectedSkills.includes(skill.id)
                      ? 'bg-purple-500/20 text-purple-300 border-purple-500/40'
                      : 'bg-white/[0.04] text-white/50 border-white/[0.08] hover:bg-white/[0.08] hover:text-white/70'
                  }`}
                >
                  {skill.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 px-6 py-4 border-t border-white/[0.08]">
          <GlassButton variant="ghost" onClick={onClose}>Cancel</GlassButton>
          <GlassButton variant="primary" onClick={handleSubmit} disabled={!name.trim() || saving} loading={saving}>
            {isEdit ? 'Save Changes' : 'Spawn Agent'}
          </GlassButton>
        </div>
      </div>
    </div>
  );
}

// ─── Memories Panel ──────────────────────────────────────────────────

function MemoriesPanel({ agent }: { agent: Agent }) {
  const [memories, setMemories] = useState<Memory[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editContent, setEditContent] = useState('');
  const [deletingKey, setDeletingKey] = useState<string | null>(null);
  const [newKey, setNewKey] = useState('');
  const [newContent, setNewContent] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getAgentMemories(agent.id)
      .then(setMemories)
      .catch(() => setMemories([]))
      .finally(() => setLoading(false));
  }, [agent.id]);

  const handleSaveEdit = async (key: string) => {
    setSaving(true);
    try {
      const updated = await updateAgentMemory(agent.id, key, editContent);
      setMemories((prev) => prev.map((m) => (m.key === key ? updated : m)));
      setEditingKey(null);
    } catch (err) {
      console.error('Update memory error:', err);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (key: string) => {
    setSaving(true);
    try {
      await deleteAgentMemory(agent.id, key);
      setMemories((prev) => prev.filter((m) => m.key !== key));
      setDeletingKey(null);
    } catch (err) {
      console.error('Delete memory error:', err);
    } finally {
      setSaving(false);
    }
  };

  const handleAdd = async () => {
    if (!newKey.trim() || !newContent.trim()) return;
    setSaving(true);
    try {
      const created = await updateAgentMemory(agent.id, newKey.trim(), newContent.trim());
      setMemories((prev) => [created, ...prev]);
      setNewKey('');
      setNewContent('');
    } catch (err) {
      console.error('Add memory error:', err);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="flex justify-center py-8"><LoadingSpinner size="sm" /></div>;

  return (
    <div className="space-y-3">
      {memories.length === 0 ? (
        <p className="text-center text-white/40 text-sm py-4">No memories yet.</p>
      ) : (
        memories.map((mem) => (
          <div key={mem.key} className="bg-white/[0.04] border border-white/[0.08] rounded-xl p-3">
            {deletingKey === mem.key ? (
              <div className="space-y-2">
                <p className="text-sm text-white/70">Delete <span className="font-mono text-purple-300">"{mem.key}"</span>?</p>
                <div className="flex gap-2">
                  <GlassButton variant="destructive" size="sm" onClick={() => handleDelete(mem.key)} disabled={saving} loading={saving}>Delete</GlassButton>
                  <GlassButton variant="ghost" size="sm" onClick={() => setDeletingKey(null)}>Cancel</GlassButton>
                </div>
              </div>
            ) : editingKey === mem.key ? (
              <div className="space-y-2">
                <span className="text-xs font-mono text-purple-400">{mem.key}</span>
                <textarea
                  value={editContent}
                  onChange={(e) => setEditContent(e.target.value)}
                  rows={3}
                  className="w-full bg-white/[0.06] border border-white/[0.1] rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-purple-500/50 transition-all resize-none"
                  autoFocus
                />
                <div className="flex gap-2">
                  <GlassButton variant="primary" size="sm" onClick={() => handleSaveEdit(mem.key)} disabled={saving} loading={saving}>
                    <Save className="w-3 h-3" /> Save
                  </GlassButton>
                  <GlassButton variant="ghost" size="sm" onClick={() => setEditingKey(null)}>Cancel</GlassButton>
                </div>
              </div>
            ) : (
              <div className="flex items-start justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <span className="text-xs font-mono text-purple-400">{mem.key}</span>
                  <p className="text-sm text-white/80 mt-0.5 whitespace-pre-wrap">{mem.content}</p>
                  <span className="text-[10px] text-white/30 mt-1 block">
                    {new Date(mem.updated_at).toLocaleDateString()} {new Date(mem.updated_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
                <div className="flex gap-1 flex-shrink-0">
                  <button
                    onClick={() => { setEditingKey(mem.key); setEditContent(mem.content); }}
                    className="p-1.5 text-white/30 hover:text-white/70 hover:bg-white/[0.08] rounded-lg transition-all"
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                  <button
                    onClick={() => setDeletingKey(mem.key)}
                    className="p-1.5 text-white/30 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-all"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            )}
          </div>
        ))
      )}

      {/* Add new memory */}
      <div className="border-t border-white/[0.08] pt-3 space-y-2">
        <p className="text-xs font-medium text-white/50">Add Memory</p>
        <div className="flex gap-2">
          <input
            type="text"
            value={newKey}
            onChange={(e) => setNewKey(e.target.value)}
            placeholder="key_name"
            className="w-1/3 bg-white/[0.06] border border-white/[0.1] rounded-lg px-3 py-2 text-sm font-mono text-white placeholder:text-white/40 focus:outline-none focus:border-purple-500/50 transition-all"
          />
          <textarea
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            placeholder="Memory content..."
            rows={1}
            className="flex-1 bg-white/[0.06] border border-white/[0.1] rounded-lg px-3 py-2 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-purple-500/50 transition-all resize-none"
          />
          <GlassButton variant="primary" size="sm" onClick={handleAdd} disabled={!newKey.trim() || !newContent.trim() || saving} loading={saving}>
            <Plus className="w-3.5 h-3.5" />
          </GlassButton>
        </div>
      </div>
    </div>
  );
}

// ─── Agent Detail View ───────────────────────────────────────────────

function AgentDetailView({ agent, onBack, onEdit, onChat }: {
  agent: Agent;
  onBack: () => void;
  onEdit: (a: Agent) => void;
  onChat: (a: Agent) => void;
}) {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<'overview' | 'memories' | 'usage'>('overview');
  const status = resolveStatus(agent);

  // Fetch token usage history for this agent
  const { data: usageHistory = [] } = useQuery<TokenUsageRecord[]>({
    queryKey: ['agent-usage', agent.id],
    queryFn: () => getAgentUsage(agent.id, 30),
    refetchInterval: 30000,
  });

  const handleSignal = async (signal: 'pause' | 'resume' | 'stop') => {
    await sendAgentSignal(agent.id, signal);
    queryClient.invalidateQueries({ queryKey: ['agents'] });
  };

  const progressPct = agent.total_tasks > 0
    ? Math.round((agent.completed_tasks / agent.total_tasks) * 100)
    : 0;

  const isSwarm = isSwarmAgent(agent);
  const swarmRole = getSwarmRole(agent);

  return (
    <div className="max-w-4xl mx-auto">
      {/* Back button + header */}
      <button onClick={onBack} className="flex items-center gap-1 text-sm text-white/50 hover:text-white/80 mb-4 transition-colors">
        <ArrowLeft className="w-4 h-4" />
        Back to agents
      </button>

      <GlassCard className="p-6 mb-6">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-4">
            <div className={`w-14 h-14 rounded-2xl flex items-center justify-center ${isSwarm ? 'bg-gradient-to-br from-indigo-500 to-purple-500' : 'bg-gradient-to-br from-purple-500 to-pink-500'}`}>
              {isSwarm ? <Network className="w-7 h-7 text-white" /> : <Bot className="w-7 h-7 text-white" />}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-bold text-white">{agent.name}</h2>
                {isSwarm && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium bg-indigo-500/15 text-indigo-300 border border-indigo-500/20 rounded-lg">
                    <Network className="w-3 h-3" />
                    Swarm{swarmRole ? ` · ${swarmRole}` : ''}
                  </span>
                )}
              </div>
              <p className="text-xs text-white/40 font-mono">{agent.id} &middot; {agent.session_key}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {agent.is_stale ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-amber-500/15 text-amber-300 border border-amber-500/20 rounded-lg">
                <AlertTriangle className="w-3.5 h-3.5" />
                Stale
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg capitalize" style={{
                backgroundColor: status === 'working' ? 'rgba(48,209,88,0.15)' :
                  status === 'error' ? 'rgba(255,69,58,0.15)' :
                  status === 'idle' ? 'rgba(255,214,10,0.15)' :
                  status === 'blocked' ? 'rgba(255,69,58,0.15)' :
                  status === 'complete' ? 'rgba(0,122,255,0.15)' : 'rgba(142,142,147,0.15)',
                color: status === 'working' ? '#30D158' :
                  status === 'error' ? '#FF453A' :
                  status === 'idle' ? '#FFD60A' :
                  status === 'blocked' ? '#FF453A' :
                  status === 'complete' ? '#007AFF' : '#8E8E93',
              }}>
                <StatusIndicator status={status} pulse={status === 'working'} />
                {status}
              </span>
            )}
          </div>
        </div>

        {/* Signal Controls */}
        <div className="flex items-center gap-2 mt-5">
          {status === 'working' && (
            <>
              <GlassButton variant="secondary" size="sm" onClick={() => handleSignal('pause')}>
                <Pause className="w-3.5 h-3.5" /> Pause
              </GlassButton>
              <GlassButton variant="destructive" size="sm" onClick={() => handleSignal('stop')}>
                <Square className="w-3.5 h-3.5" /> Stop
              </GlassButton>
            </>
          )}
          {status === 'blocked' && (
            <GlassButton variant="primary" size="sm" onClick={() => handleSignal('resume')}>
              <Play className="w-3.5 h-3.5" /> Resume
            </GlassButton>
          )}
          {(status === 'idle' || status === 'stale' || status === 'error' || status === 'terminated' || status === 'complete') && (
            <GlassButton variant="primary" size="sm" onClick={() => handleSignal('resume')}>
              <Play className="w-3.5 h-3.5" /> Restart
            </GlassButton>
          )}
          <GlassButton variant="ghost" size="sm" onClick={() => onEdit(agent)}>
            <Pencil className="w-3.5 h-3.5" /> Edit
          </GlassButton>
          <GlassButton variant="ghost" size="sm" onClick={() => onChat(agent)}>
            <MessageSquare className="w-3.5 h-3.5" /> Chat
          </GlassButton>
        </div>
      </GlassCard>

      {/* Tabs */}
      <div className="flex items-center gap-1 mb-4 border-b border-white/[0.08] pb-px">
        {(['overview', 'memories', 'usage'] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`px-4 py-2 text-sm font-medium rounded-t-lg transition-all ${
              activeTab === tab
                ? 'text-white bg-white/[0.08] border-b-2 border-blue-500'
                : 'text-white/50 hover:text-white/70 hover:bg-white/[0.04]'
            }`}
          >
            {tab === 'overview' ? 'Overview' : tab === 'memories' ? 'Memories' : 'Token Usage'}
          </button>
        ))}
      </div>

      {/* Tab content */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Current Task */}
          <GlassCard className="p-5">
            <h3 className="text-sm font-medium text-white/60 mb-2">Current Task</h3>
            <p className="text-sm text-white">{agent.current_task || 'No active task'}</p>
          </GlassCard>

          {/* Progress */}
          <GlassCard className="p-5">
            <h3 className="text-sm font-medium text-white/60 mb-2">Progress</h3>
            <div className="flex items-center justify-between text-sm text-white mb-2">
              <span>{agent.completed_tasks} / {agent.total_tasks} tasks</span>
              <span className="text-white/50">{progressPct}%</span>
            </div>
            <div className="w-full h-2 bg-white/[0.08] rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-blue-500 to-purple-500 rounded-full transition-all duration-500"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </GlassCard>

          {/* Timing */}
          <GlassCard className="p-5">
            <h3 className="text-sm font-medium text-white/60 mb-3">Timing</h3>
            <div className="space-y-2">
              <div className="flex items-center justify-between text-sm">
                <span className="text-white/50 flex items-center gap-1.5"><Clock className="w-3.5 h-3.5" /> Spawned</span>
                <span className="text-white">{formatDate(agent.spawned_at)}</span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-white/50 flex items-center gap-1.5"><Activity className="w-3.5 h-3.5" /> Last Heartbeat</span>
                <span className="text-white">
                  {agent.last_heartbeat_at && agent.last_heartbeat_at !== agent.spawned_at
                    ? formatRelativeTime(agent.last_heartbeat_at)
                    : 'Never'}
                </span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-white/50">Spawned By</span>
                <span className="text-white capitalize">{agent.spawned_by}</span>
              </div>
            </div>
          </GlassCard>

          {/* Skills */}
          <GlassCard className="p-5">
            <h3 className="text-sm font-medium text-white/60 mb-3">Skills</h3>
            {agent.skills && agent.skills.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {agent.skills.map((skillId) => {
                  const preset = AGENT_SKILL_PRESETS.find((s) => s.id === skillId);
                  return (
                    <span key={skillId} className="px-2.5 py-1 text-xs font-medium bg-purple-500/15 text-purple-300 border border-purple-500/20 rounded-lg">
                      {preset?.label || skillId}
                    </span>
                  );
                })}
              </div>
            ) : (
              <p className="text-sm text-white/40">No skills assigned</p>
            )}
          </GlassCard>
        </div>
      )}

      {activeTab === 'memories' && (
        <GlassCard className="p-5">
          <div className="flex items-center gap-2 mb-4">
            <Brain className="w-5 h-5 text-purple-400" />
            <h3 className="text-sm font-semibold text-white">Agent Memories</h3>
          </div>
          <MemoriesPanel agent={agent} />
        </GlassCard>
      )}

      {activeTab === 'usage' && (
        <GlassCard className="p-5">
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Zap className="w-4 h-4 text-amber-400" /> Token Usage (Last 30 Days)
          </h3>
          {usageHistory.length === 0 ? (
            <p className="text-sm text-white/40 text-center py-6">No usage data recorded yet.</p>
          ) : (
            <div className="space-y-2">
              <div className="grid grid-cols-4 text-xs text-white/40 font-medium px-3 py-2 border-b border-white/[0.08]">
                <span>Date</span>
                <span className="text-right">Input</span>
                <span className="text-right">Output</span>
                <span className="text-right">Total</span>
              </div>
              {usageHistory.slice(0, 20).map((record) => (
                <div key={record.id} className="grid grid-cols-4 text-sm px-3 py-2 hover:bg-white/[0.04] rounded-lg transition-colors">
                  <span className="text-white/70">{formatDate(record.timestamp)}</span>
                  <span className="text-right text-white/60">{formatTokens(record.input_tokens)}</span>
                  <span className="text-right text-white/60">{formatTokens(record.output_tokens)}</span>
                  <span className="text-right text-white">{formatTokens(record.input_tokens + record.output_tokens)}</span>
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      )}
    </div>
  );
}

// ─── Agent Card ──────────────────────────────────────────────────────

function AgentCard({ agent, onSelect, onEdit, onChat, tokenUsage }: {
  agent: Agent;
  onSelect: (a: Agent) => void;
  onEdit: (a: Agent) => void;
  onChat: (a: Agent) => void;
  tokenUsage?: number;
}) {
  const status = resolveStatus(agent);
  const handlePause = () => sendAgentSignal(agent.id, 'pause');
  const handleResume = () => sendAgentSignal(agent.id, 'resume');
  const handleStop = () => sendAgentSignal(agent.id, 'stop');

  const progressPct = agent.total_tasks > 0
    ? Math.round((agent.completed_tasks / agent.total_tasks) * 100)
    : 0;

  const swarm = isSwarmAgent(agent);
  const swarmRole = getSwarmRole(agent);

  return (
    <GlassCard className="p-5 cursor-pointer hover:bg-white/[0.04] transition-colors" onClick={() => onSelect(agent)}>
      <div className="flex items-start justify-between mb-4">
        <div className="flex items-center gap-3">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${swarm ? 'bg-gradient-to-br from-indigo-500 to-purple-500' : 'bg-gradient-to-br from-purple-500 to-pink-500'}`}>
            {swarm ? <Network className="w-5 h-5 text-white" /> : <Bot className="w-5 h-5 text-white" />}
          </div>
          <div>
            <h3 className="font-semibold text-white">{agent.name}</h3>
            <p className="text-xs text-white/50 font-mono truncate max-w-[200px]">{agent.session_key}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {swarm && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium bg-indigo-500/15 text-indigo-300 border border-indigo-500/20 rounded-md">
              <Network className="w-2.5 h-2.5" />
              Swarm{swarmRole ? ` · ${swarmRole}` : ''}
            </span>
          )}
          {agent.is_stale ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium bg-amber-500/15 text-amber-300 border border-amber-500/20 rounded-md">
              <AlertTriangle className="w-3 h-3" />
              Stale
            </span>
          ) : (
            <StatusIndicator status={status} pulse={status === 'working'} showLabel />
          )}
          <ChevronRight className="w-4 h-4 text-white/20" />
        </div>
      </div>

      <div className="mb-3">
        <p className="text-sm text-white/60 mb-1">Current Task</p>
        <p className="text-sm text-white">{agent.current_task ? truncate(agent.current_task, 100) : 'No active task'}</p>
      </div>

      {/* Progress bar */}
      {agent.total_tasks > 0 && (
        <div className="mb-3">
          <div className="flex items-center justify-between text-xs text-white/40 mb-1">
            <span>{agent.completed_tasks}/{agent.total_tasks} tasks</span>
            <span>{progressPct}%</span>
          </div>
          <div className="w-full h-1.5 bg-white/[0.08] rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-blue-500 to-purple-500 rounded-full transition-all duration-500"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}

      {/* Skills badges */}
      {agent.skills && agent.skills.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-3">
          {agent.skills.slice(0, 3).map((skillId) => {
            const preset = AGENT_SKILL_PRESETS.find((s) => s.id === skillId);
            return (
              <span key={skillId} className="px-2 py-0.5 text-[10px] font-medium bg-purple-500/15 text-purple-300 border border-purple-500/20 rounded-md">
                {preset?.label || skillId}
              </span>
            );
          })}
          {agent.skills.length > 3 && (
            <span className="px-2 py-0.5 text-[10px] font-medium text-white/40">+{agent.skills.length - 3}</span>
          )}
        </div>
      )}

      <div className="flex items-center justify-between text-xs text-white/40 mb-1">
        <span>Spawned {formatRelativeTime(agent.spawned_at)}</span>
        {agent.total_tasks === 0 && <span>{agent.completed_tasks}/{agent.total_tasks} tasks</span>}
      </div>
      <div className="text-xs text-white/30 mb-3">
        Last active: {agent.last_heartbeat_at && agent.last_heartbeat_at !== agent.spawned_at
          ? formatRelativeTime(agent.last_heartbeat_at)
          : 'Never'}
      </div>

      {tokenUsage !== undefined && tokenUsage > 0 && (
        <div className="flex items-center gap-1 text-xs text-white/40 mb-4">
          <Zap className="w-3 h-3 text-amber-400/70" />
          <span>{formatTokens(tokenUsage)} tokens used</span>
        </div>
      )}

      <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
        {status === 'working' ? (
          <>
            <GlassButton variant="secondary" size="sm" onClick={handlePause}>
              <Pause className="w-3.5 h-3.5" /> Pause
            </GlassButton>
            <GlassButton variant="destructive" size="sm" onClick={handleStop}>
              <Square className="w-3.5 h-3.5" /> Stop
            </GlassButton>
          </>
        ) : status === 'blocked' ? (
          <GlassButton variant="primary" size="sm" onClick={handleResume}>
            <Play className="w-3.5 h-3.5" /> Resume
          </GlassButton>
        ) : null}

        <GlassButton variant="ghost" size="sm" onClick={() => onEdit(agent)}>
          <Pencil className="w-3.5 h-3.5" /> Edit
        </GlassButton>

        <GlassButton variant="ghost" size="sm" onClick={() => onChat(agent)}>
          <MessageSquare className="w-3.5 h-3.5" /> Chat
        </GlassButton>
      </div>
    </GlassCard>
  );
}

// ─── Status Filter Tabs ──────────────────────────────────────────────

type FilterStatus = 'all' | 'working' | 'idle' | 'stale' | 'error' | 'blocked' | 'complete' | 'terminated';

const FILTER_TABS: FilterStatus[] = ['all', 'working', 'idle', 'stale', 'error', 'blocked', 'complete', 'terminated'];

// ─── Agents Page ─────────────────────────────────────────────────────

export function Agents() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<FilterStatus>('all');
  const [showSpawnModal, setShowSpawnModal] = useState(false);
  const [editingAgent, setEditingAgent] = useState<Agent | null>(null);
  const [selectedAgent, setSelectedAgent] = useState<Agent | null>(null);
  const [purging, setPurging] = useState(false);

  const { data: agents = [], isLoading } = useQuery({
    queryKey: ['agents'],
    queryFn: () => getAgents(),
    refetchInterval: 5000,
  });

  const { data: usageByAgent = [] } = useQuery<TokenUsageSummary[]>({
    queryKey: ['usage-by-agent'],
    queryFn: getUsageByAgent,
    refetchInterval: 30000,
  });

  const usageMap = new Map(usageByAgent.map(u => [u.agent_id, u.total_tokens]));

  // Keep selected agent fresh with latest data
  const liveSelectedAgent = selectedAgent
    ? agents.find((a) => a.id === selectedAgent.id) || selectedAgent
    : null;

  const filteredAgents = agents.filter(agent => {
    const matchesSearch = agent.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (agent.current_task?.toLowerCase().includes(searchQuery.toLowerCase()) ?? false);
    const effectiveStatus = resolveStatus(agent);
    const matchesStatus = statusFilter === 'all' ? true : effectiveStatus === statusFilter;
    return matchesSearch && matchesStatus;
  });

  // Compute counts using effective_status
  const statusCounts: Record<FilterStatus, number> = {
    all: agents.length,
    working: agents.filter(a => resolveStatus(a) === 'working').length,
    idle: agents.filter(a => resolveStatus(a) === 'idle').length,
    stale: agents.filter(a => resolveStatus(a) === 'stale').length,
    error: agents.filter(a => resolveStatus(a) === 'error').length,
    blocked: agents.filter(a => resolveStatus(a) === 'blocked').length,
    complete: agents.filter(a => resolveStatus(a) === 'complete').length,
    terminated: agents.filter(a => resolveStatus(a) === 'terminated').length,
  };

  // Only show tabs that have agents (always show 'all')
  const visibleTabs = FILTER_TABS.filter(tab => tab === 'all' || statusCounts[tab] > 0);

  const handleSaved = () => {
    queryClient.invalidateQueries({ queryKey: ['agents'] });
  };

  const handleChat = (agent: Agent) => {
    navigate(`/chat?agentId=${agent.id}`);
  };

  const handlePurgeStale = async () => {
    setPurging(true);
    try {
      await purgeStaleAgents();
      queryClient.invalidateQueries({ queryKey: ['agents'] });
    } finally {
      setPurging(false);
    }
  };

  // If viewing a detail page
  if (liveSelectedAgent) {
    return (
      <div className="flex-1 flex flex-col min-h-0">
        <Header />
        <div className="flex-1 overflow-auto p-6">
          <AgentDetailView
            agent={liveSelectedAgent}
            onBack={() => setSelectedAgent(null)}
            onEdit={setEditingAgent}
            onChat={handleChat}
          />
        </div>

        {editingAgent && (
          <AgentModal agent={editingAgent} onClose={() => setEditingAgent(null)} onSaved={handleSaved} />
        )}
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <Header />

      <div className="flex-1 overflow-auto p-6">
        <div className="max-w-7xl mx-auto">
          {/* Header */}
          <div className="flex items-center justify-between mb-6">
            <div>
              <h1 className="text-2xl font-bold text-white">Agents</h1>
              <p className="text-white/50">Monitor and control your AI agents</p>
            </div>
            <div className="flex items-center gap-2">
              {statusCounts.stale > 0 && (
                <GlassButton variant="ghost" onClick={handlePurgeStale} loading={purging}>
                  <RefreshCw className="w-4 h-4" />
                  Purge Stale ({statusCounts.stale})
                </GlassButton>
              )}
              <GlassButton variant="primary" onClick={() => setShowSpawnModal(true)}>
                <Plus className="w-4 h-4" />
                Spawn Agent
              </GlassButton>
            </div>
          </div>

          {/* Filters */}
          <div className="flex flex-wrap items-center gap-4 mb-6">
            <SearchInput
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder="Search agents..."
              className="max-w-sm"
            />

            <div className="flex items-center gap-2 flex-wrap">
              {visibleTabs.map((tab) => (
                <button
                  key={tab}
                  onClick={() => setStatusFilter(tab)}
                  className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-all ${
                    statusFilter === tab
                      ? 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                      : 'bg-white/[0.06] text-white/60 hover:bg-white/[0.1]'
                  }`}
                >
                  {tab.charAt(0).toUpperCase() + tab.slice(1)}
                  <span className="ml-1.5 text-white/40">{statusCounts[tab]}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Agents Grid */}
          {isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[1, 2, 3, 4].map((i) => (
                <GlassCard key={i} className="h-64 animate-pulse" />
              ))}
            </div>
          ) : filteredAgents.length === 0 ? (
            <EmptyState
              title="No agents found"
              description={searchQuery || statusFilter !== 'all' ? "Try adjusting your filters" : "Spawn your first agent to get started"}
              icon={<Bot className="w-8 h-8 text-white/40" />}
              action={
                <GlassButton variant="primary" onClick={() => setShowSpawnModal(true)}>
                  <Plus className="w-4 h-4" />
                  Spawn Agent
                </GlassButton>
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredAgents.map((agent) => (
                <AgentCard
                  key={agent.id}
                  agent={agent}
                  onSelect={setSelectedAgent}
                  onEdit={setEditingAgent}
                  onChat={handleChat}
                  tokenUsage={usageMap.get(agent.id)}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Spawn Modal */}
      {showSpawnModal && (
        <AgentModal onClose={() => setShowSpawnModal(false)} onSaved={handleSaved} />
      )}

      {/* Edit Modal */}
      {editingAgent && (
        <AgentModal agent={editingAgent} onClose={() => setEditingAgent(null)} onSaved={handleSaved} />
      )}
    </div>
  );
}
