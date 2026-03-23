import { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Bot, Plus, Play, Pause, Square, MessageSquare, X, Pencil, Brain, Trash2, Save } from 'lucide-react';
import { GlassCard, GlassButton, SearchInput, EmptyState, StatusIndicator, LoadingSpinner } from '@/components/common';
import { Header } from '@/components/layout';
import { getAgents, sendAgentSignal, spawnAgent, updateAgent, getAgentMemories, updateAgentMemory, deleteAgentMemory } from '@/lib/api';
import { AGENT_SKILL_PRESETS } from '@/lib/constants';
import { formatRelativeTime, truncate } from '@/lib/utils';
import type { Agent, Memory } from '@/types';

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

    // Build combined system prompt from custom prompt + skill prompts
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
          {/* Name */}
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

          {/* Task */}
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

          {/* System Prompt */}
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

          {/* Skills */}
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

// ─── Memories Modal ──────────────────────────────────────────────────

function MemoriesModal({ agent, onClose }: { agent: Agent; onClose: () => void }) {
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-[#1a1a2e] border border-white/[0.12] rounded-2xl w-full max-w-lg mx-4 shadow-2xl max-h-[80vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-2">
            <Brain className="w-5 h-5 text-purple-400" />
            <h2 className="text-lg font-semibold text-white">{agent.name} — Memories</h2>
          </div>
          <button onClick={onClose} className="p-1.5 text-white/40 hover:text-white hover:bg-white/[0.08] rounded-lg transition-all">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3">
          {loading ? (
            <div className="flex justify-center py-8"><LoadingSpinner size="sm" /></div>
          ) : memories.length === 0 ? (
            <p className="text-center text-white/40 text-sm py-6">No memories yet. Add one below or chat with this agent to auto-extract memories.</p>
          ) : (
            memories.map((mem) => (
              <div key={mem.key} className="bg-white/[0.04] border border-white/[0.08] rounded-xl p-3">
                {deletingKey === mem.key ? (
                  /* Delete confirmation */
                  <div className="space-y-2">
                    <p className="text-sm text-white/70">Delete memory <span className="font-mono text-purple-300">"{mem.key}"</span>?</p>
                    <div className="flex gap-2">
                      <GlassButton variant="destructive" size="sm" onClick={() => handleDelete(mem.key)} disabled={saving} loading={saving}>Delete</GlassButton>
                      <GlassButton variant="ghost" size="sm" onClick={() => setDeletingKey(null)}>Cancel</GlassButton>
                    </div>
                  </div>
                ) : editingKey === mem.key ? (
                  /* Edit mode */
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
                  /* Display mode */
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
        </div>

        {/* Add new memory */}
        <div className="border-t border-white/[0.08] px-6 py-4 space-y-2">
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
    </div>
  );
}

// ─── Agent Card ──────────────────────────────────────────────────────

function AgentCard({ agent, onEdit, onChat, onMemories }: { agent: Agent; onEdit: (a: Agent) => void; onChat: (a: Agent) => void; onMemories: (a: Agent) => void }) {
  const handlePause = () => sendAgentSignal(agent.id, 'pause');
  const handleResume = () => sendAgentSignal(agent.id, 'resume');
  const handleStop = () => sendAgentSignal(agent.id, 'stop');

  return (
    <GlassCard className="p-5">
      <div className="flex items-start justify-between mb-4">
        <div className="flex items-center gap-3 cursor-pointer" onClick={() => onEdit(agent)}>
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-purple-500 to-pink-500 flex items-center justify-center">
            <Bot className="w-5 h-5 text-white" />
          </div>
          <div>
            <h3 className="font-semibold text-white">{agent.name}</h3>
            <p className="text-xs text-white/50 font-mono truncate max-w-[200px]">{agent.session_key}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => onEdit(agent)} className="p-1.5 text-white/30 hover:text-white/70 hover:bg-white/[0.08] rounded-lg transition-all">
            <Pencil className="w-3.5 h-3.5" />
          </button>
          <StatusIndicator status={agent.status} pulse={agent.status === 'working'} />
        </div>
      </div>

      <div className="mb-3">
        <p className="text-sm text-white/60 mb-1">Current Task</p>
        <p className="text-sm text-white">{agent.current_task ? truncate(agent.current_task, 100) : 'No active task'}</p>
      </div>

      {/* Skills badges */}
      {agent.skills && agent.skills.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-3">
          {agent.skills.map((skillId) => {
            const preset = AGENT_SKILL_PRESETS.find((s) => s.id === skillId);
            return (
              <span key={skillId} className="px-2 py-0.5 text-[10px] font-medium bg-purple-500/15 text-purple-300 border border-purple-500/20 rounded-md">
                {preset?.label || skillId}
              </span>
            );
          })}
        </div>
      )}

      <div className="flex items-center justify-between text-xs text-white/40 mb-4">
        <span>Spawned {formatRelativeTime(agent.spawned_at)}</span>
        <span>{agent.completed_tasks}/{agent.total_tasks} tasks</span>
      </div>

      <div className="flex items-center gap-2">
        {agent.status === 'working' ? (
          <>
            <GlassButton variant="secondary" size="sm" onClick={handlePause}>
              <Pause className="w-3.5 h-3.5" />
              Pause
            </GlassButton>
            <GlassButton variant="destructive" size="sm" onClick={handleStop}>
              <Square className="w-3.5 h-3.5" />
              Stop
            </GlassButton>
          </>
        ) : agent.status === 'blocked' ? (
          <GlassButton variant="primary" size="sm" onClick={handleResume}>
            <Play className="w-3.5 h-3.5" />
            Resume
          </GlassButton>
        ) : null}

        <GlassButton variant="ghost" size="sm" onClick={() => onMemories(agent)}>
          <Brain className="w-3.5 h-3.5" />
          Memories
        </GlassButton>

        <GlassButton variant="ghost" size="sm" onClick={() => onChat(agent)}>
          <MessageSquare className="w-3.5 h-3.5" />
          Chat
        </GlassButton>
      </div>
    </GlassCard>
  );
}

// ─── Agents Page ─────────────────────────────────────────────────────

export function Agents() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string | null>(null);
  const [showSpawnModal, setShowSpawnModal] = useState(false);
  const [editingAgent, setEditingAgent] = useState<Agent | null>(null);
  const [memoriesAgent, setMemoriesAgent] = useState<Agent | null>(null);

  const { data: agents = [], isLoading } = useQuery({
    queryKey: ['agents'],
    queryFn: () => getAgents(),
    refetchInterval: 5000,
  });

  const filteredAgents = agents.filter(agent => {
    const matchesSearch = agent.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (agent.current_task?.toLowerCase().includes(searchQuery.toLowerCase()) ?? false);
    const matchesStatus = statusFilter ? agent.status === statusFilter : true;
    return matchesSearch && matchesStatus;
  });

  const statusCounts = {
    all: agents.length,
    working: agents.filter(a => a.status === 'working').length,
    blocked: agents.filter(a => a.status === 'blocked').length,
    idle: agents.filter(a => a.status === 'idle').length,
  };

  const handleSaved = () => {
    queryClient.invalidateQueries({ queryKey: ['agents'] });
  };

  const handleChat = (agent: Agent) => {
    navigate(`/chat?agentId=${agent.id}`);
  };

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
            <GlassButton variant="primary" onClick={() => setShowSpawnModal(true)}>
              <Plus className="w-4 h-4" />
              Spawn Agent
            </GlassButton>
          </div>

          {/* Filters */}
          <div className="flex flex-wrap items-center gap-4 mb-6">
            <SearchInput
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder="Search agents..."
              className="max-w-sm"
            />

            <div className="flex items-center gap-2">
              {(['all', 'working', 'blocked', 'idle'] as const).map((status) => (
                <button
                  key={status}
                  onClick={() => setStatusFilter(status === 'all' ? null : status)}
                  className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-all ${
                    (status === 'all' && !statusFilter) || statusFilter === status
                      ? 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                      : 'bg-white/[0.06] text-white/60 hover:bg-white/[0.1]'
                  }`}
                >
                  {status.charAt(0).toUpperCase() + status.slice(1)}
                  <span className="ml-1.5 text-white/40">{statusCounts[status]}</span>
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
              description={searchQuery ? "Try adjusting your search" : "Spawn your first agent to get started"}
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
                <AgentCard key={agent.id} agent={agent} onEdit={setEditingAgent} onChat={handleChat} onMemories={setMemoriesAgent} />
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

      {/* Memories Modal */}
      {memoriesAgent && (
        <MemoriesModal agent={memoriesAgent} onClose={() => setMemoriesAgent(null)} />
      )}
    </div>
  );
}
