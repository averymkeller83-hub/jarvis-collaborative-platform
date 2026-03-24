import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  FolderKanban,
  Bot,
  Plus,
  Play,
  Pause,
  Square,
  MessageSquare,
  Pencil,
  Brain,
  Trash2,
  Save,
  X,
  Users,
  Clock,
  Activity as ActivityIcon,
  Settings2,
  ChevronDown,
  Send,
  ScrollText,
  ExternalLink,
  RotateCcw,
  StopCircle,
  PlayCircle,
  PauseCircle,
  FileText,
  Terminal,
} from 'lucide-react';
import { GlassButton, StatusIndicator, EmptyState, LoadingSpinner } from '@/components/common';
import { Header } from '@/components/layout';
import {
  getProject,
  getAgents,
  getActivities,
  updateProject,
  deleteProject,
  spawnAgent,
  updateAgent,
  sendAgentSignal,
  getAgentMemories,
  updateAgentMemory,
  deleteAgentMemory,
  getResearchSessions,
} from '@/lib/api';
import { useClaudeBridge } from '@/lib/use-claude-bridge';
import { AGENT_SKILL_PRESETS, PROJECT_STATUS } from '@/lib/constants';
import { formatRelativeTime, truncate } from '@/lib/utils';
import type { Agent, Activity, Memory, ResearchSession } from '@/types';

// ─── Agent Modal (Spawn / Edit for this project) ─────────────────────

function AgentModal({
  projectId,
  agent,
  onClose,
  onSaved,
}: {
  projectId: string;
  agent?: Agent | null;
  onClose: () => void;
  onSaved: () => void;
}) {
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
          project_id: projectId,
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
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-2">
            <Brain className="w-5 h-5 text-purple-400" />
            <h2 className="text-lg font-semibold text-white">{agent.name} — Memories</h2>
          </div>
          <button onClick={onClose} className="p-1.5 text-white/40 hover:text-white hover:bg-white/[0.08] rounded-lg transition-all">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3">
          {loading ? (
            <div className="flex justify-center py-8"><LoadingSpinner size="sm" /></div>
          ) : memories.length === 0 ? (
            <p className="text-center text-white/40 text-sm py-6">No memories yet.</p>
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
                    </div>
                    <div className="flex gap-1 flex-shrink-0">
                      <button onClick={() => { setEditingKey(mem.key); setEditContent(mem.content); }} className="p-1.5 text-white/30 hover:text-white/70 hover:bg-white/[0.08] rounded-lg transition-all">
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button onClick={() => setDeletingKey(mem.key)} className="p-1.5 text-white/30 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-all">
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>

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

// ─── Project Agent Card ──────────────────────────────────────────────

function ProjectAgentCard({
  agent,
  onEdit,
  onChat,
  onMemories,
  onViewOutput,
}: {
  agent: Agent;
  onEdit: (a: Agent) => void;
  onChat: (a: Agent) => void;
  onMemories: (a: Agent) => void;
  onViewOutput: (a: Agent) => void;
}) {
  const handlePause = () => sendAgentSignal(agent.id, 'pause');
  const handleResume = () => sendAgentSignal(agent.id, 'resume');
  const handleStop = () => sendAgentSignal(agent.id, 'stop');

  return (
    <div className="bg-white/[0.04] border border-white/[0.08] rounded-xl p-4 transition-all hover:bg-white/[0.06]">
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-purple-500 to-pink-500 flex items-center justify-center">
            <Bot className="w-4 h-4 text-white" />
          </div>
          <div>
            <h4 className="font-medium text-white text-sm">{agent.name}</h4>
            <p className="text-xs text-white/40">{formatRelativeTime(agent.spawned_at)}</p>
          </div>
        </div>
        <StatusIndicator status={agent.status} pulse={agent.status === 'working'} showLabel />
      </div>

      {agent.current_task && (
        <p className="text-xs text-white/60 mb-3 line-clamp-2">{truncate(agent.current_task, 120)}</p>
      )}

      {agent.skills && agent.skills.length > 0 && (
        <div className="flex flex-wrap gap-1 mb-3">
          {agent.skills.map((skillId) => {
            const preset = AGENT_SKILL_PRESETS.find((s) => s.id === skillId);
            return (
              <span key={skillId} className="px-1.5 py-0.5 text-[10px] font-medium bg-purple-500/15 text-purple-300 border border-purple-500/20 rounded">
                {preset?.label || skillId}
              </span>
            );
          })}
        </div>
      )}

      <div className="flex items-center gap-3 text-xs text-white/30 mb-3">
        <span>{agent.completed_tasks}/{agent.total_tasks} tasks</span>
      </div>

      <div className="flex items-center gap-1.5 flex-wrap">
        {agent.status === 'working' && (
          <>
            <GlassButton variant="secondary" size="sm" onClick={handlePause}>
              <Pause className="w-3 h-3" /> Pause
            </GlassButton>
            <GlassButton variant="destructive" size="sm" onClick={handleStop}>
              <Square className="w-3 h-3" /> Stop
            </GlassButton>
          </>
        )}
        {agent.status === 'blocked' && (
          <GlassButton variant="primary" size="sm" onClick={handleResume}>
            <Play className="w-3 h-3" /> Resume
          </GlassButton>
        )}
        <GlassButton variant="ghost" size="sm" onClick={() => onViewOutput(agent)}>
          <Terminal className="w-3 h-3" /> Output
        </GlassButton>
        <GlassButton variant="ghost" size="sm" onClick={() => onEdit(agent)}>
          <Pencil className="w-3 h-3" /> Edit
        </GlassButton>
        <GlassButton variant="ghost" size="sm" onClick={() => onMemories(agent)}>
          <Brain className="w-3 h-3" /> Memories
        </GlassButton>
        <GlassButton variant="ghost" size="sm" onClick={() => onChat(agent)}>
          <MessageSquare className="w-3 h-3" /> Chat
        </GlassButton>
      </div>
    </div>
  );
}

// ─── Edit Project Modal ──────────────────────────────────────────────

function EditProjectModal({
  project,
  onClose,
  onSaved,
}: {
  project: { id: string; name: string; path: string; description?: string; status: string; teams_enabled: number };
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(project.name);
  const [path, setPath] = useState(project.path);
  const [description, setDescription] = useState(project.description || '');
  const [status, setStatus] = useState(project.status);
  const [teamsEnabled, setTeamsEnabled] = useState(project.teams_enabled === 1);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async () => {
    if (!name.trim() || !path.trim()) return;
    setSaving(true);
    try {
      await updateProject(project.id, {
        name: name.trim(),
        path: path.trim(),
        description: description.trim() || undefined,
        status,
        teams_enabled: teamsEnabled ? 1 : 0,
      });
      onSaved();
      onClose();
    } catch (err) {
      console.error('Update project error:', err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-[#1a1a2e] border border-white/[0.12] rounded-2xl w-full max-w-lg mx-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08]">
          <h2 className="text-lg font-semibold text-white">Edit Project</h2>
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
              className="w-full bg-white/[0.06] border border-white/[0.1] rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500/50 transition-all"
              autoFocus
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-white/70 mb-1.5">Path</label>
            <input
              type="text"
              value={path}
              onChange={(e) => setPath(e.target.value)}
              className="w-full bg-white/[0.06] border border-white/[0.1] rounded-xl px-4 py-2.5 text-sm text-white font-mono focus:outline-none focus:border-blue-500/50 transition-all"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-white/70 mb-1.5">Description</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What is this project about?"
              rows={2}
              className="w-full bg-white/[0.06] border border-white/[0.1] rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-blue-500/50 transition-all resize-none"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-white/70 mb-1.5">Status</label>
            <div className="relative">
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full appearance-none bg-white/[0.06] border border-white/[0.1] rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500/50 transition-all"
              >
                {Object.values(PROJECT_STATUS).map((s) => (
                  <option key={s} value={s} className="bg-[#1a1a2e] text-white">
                    {s.charAt(0).toUpperCase() + s.slice(1)}
                  </option>
                ))}
              </select>
              <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/40 pointer-events-none" />
            </div>
          </div>

          <div className="flex items-center justify-between p-3 bg-white/[0.04] border border-white/[0.08] rounded-xl">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-purple-500/20 flex items-center justify-center">
                <Users className="w-4 h-4 text-purple-400" />
              </div>
              <div>
                <p className="text-sm font-medium text-white">Agent Teams</p>
                <p className="text-xs text-white/40">Multi-agent collaboration</p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={teamsEnabled}
              onClick={() => setTeamsEnabled(!teamsEnabled)}
              className={`relative w-11 h-6 rounded-full transition-colors ${
                teamsEnabled ? 'bg-purple-500' : 'bg-white/[0.15]'
              }`}
            >
              <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                teamsEnabled ? 'translate-x-5' : 'translate-x-0'
              }`} />
            </button>
          </div>
        </div>

        <div className="flex justify-end gap-2 px-6 py-4 border-t border-white/[0.08]">
          <GlassButton variant="ghost" onClick={onClose}>Cancel</GlassButton>
          <GlassButton variant="primary" onClick={handleSubmit} disabled={!name.trim() || !path.trim() || saving} loading={saving}>
            Save Changes
          </GlassButton>
        </div>
      </div>
    </div>
  );
}

// ─── Delete Confirmation ─────────────────────────────────────────────

function DeleteConfirmModal({
  projectName,
  onConfirm,
  onClose,
}: {
  projectName: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const [deleting, setDeleting] = useState(false);

  const handleDelete = async () => {
    setDeleting(true);
    await onConfirm();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-[#1a1a2e] border border-white/[0.12] rounded-2xl w-full max-w-sm mx-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="px-6 py-5">
          <h2 className="text-lg font-semibold text-white mb-2">Delete Project</h2>
          <p className="text-sm text-white/60">
            Are you sure you want to delete <strong className="text-white">{projectName}</strong>? This will remove the project and unlink all agents. This cannot be undone.
          </p>
        </div>
        <div className="flex justify-end gap-2 px-6 py-4 border-t border-white/[0.08]">
          <GlassButton variant="ghost" onClick={onClose}>Cancel</GlassButton>
          <GlassButton variant="destructive" onClick={handleDelete} disabled={deleting} loading={deleting}>
            Delete Project
          </GlassButton>
        </div>
      </div>
    </div>
  );
}

// ─── Activity Item ───────────────────────────────────────────────────

function ActivityItem({ activity }: { activity: Activity }) {
  const severityColor = {
    info: 'text-blue-400',
    success: 'text-emerald-400',
    warning: 'text-amber-400',
    error: 'text-red-400',
    critical: 'text-red-500',
  }[activity.severity] || 'text-white/40';

  return (
    <div className="flex items-start gap-3 py-2">
      <div className={`w-6 h-6 rounded-full bg-white/[0.06] flex items-center justify-center flex-shrink-0 mt-0.5`}>
        <ActivityIcon className={`w-3 h-3 ${severityColor}`} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm text-white/70">{activity.description || activity.title}</p>
        <div className="flex items-center gap-2 mt-0.5">
          <p className="text-xs text-white/30">{formatRelativeTime(activity.timestamp)}</p>
          {activity.actor_name && activity.actor_name !== 'System' && (
            <span className="text-xs text-white/20">by {activity.actor_name}</span>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Command Team Input ──────────────────────────────────────────────

function CommandTeamInput({
  projectId,
  agents,
}: {
  projectId: string;
  agents: Agent[];
}) {
  const [command, setCommand] = useState('');
  const [selectedAgentIds, setSelectedAgentIds] = useState<string[]>([]);
  const [showAgentSelect, setShowAgentSelect] = useState(false);
  const { sendTeamCommand, teamCommandSending, teamCommandResult } = useClaudeBridge();

  const activeAgents = agents.filter((a) => a.status === 'working' || a.status === 'idle');

  const handleSend = () => {
    if (!command.trim()) return;
    const ids = selectedAgentIds.length > 0 ? selectedAgentIds : undefined;
    sendTeamCommand(projectId, command.trim(), ids);
    setCommand('');
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const toggleAgent = (id: string) => {
    setSelectedAgentIds((prev) =>
      prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id]
    );
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-white/50 uppercase tracking-wider flex items-center gap-2">
          <Send className="w-4 h-4" /> Command Team
        </h3>
        {agents.length > 1 && (
          <button
            onClick={() => setShowAgentSelect(!showAgentSelect)}
            className="text-xs text-white/40 hover:text-white/70 transition-all"
          >
            {selectedAgentIds.length > 0 ? `${selectedAgentIds.length} selected` : 'All agents'}
          </button>
        )}
      </div>

      {showAgentSelect && (
        <div className="flex flex-wrap gap-1.5">
          {activeAgents.map((agent) => (
            <button
              key={agent.id}
              onClick={() => toggleAgent(agent.id)}
              className={`px-2 py-1 rounded-lg text-xs font-medium transition-all border ${
                selectedAgentIds.includes(agent.id)
                  ? 'bg-blue-500/20 text-blue-300 border-blue-500/40'
                  : 'bg-white/[0.04] text-white/50 border-white/[0.08] hover:bg-white/[0.08]'
              }`}
            >
              {agent.name}
            </button>
          ))}
        </div>
      )}

      <div className="flex gap-2">
        <input
          type="text"
          value={command}
          onChange={(e) => setCommand(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Type a command for the team..."
          className="flex-1 bg-white/[0.06] border border-white/[0.1] rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-blue-500/50 transition-all"
          disabled={teamCommandSending}
        />
        <GlassButton
          variant="primary"
          onClick={handleSend}
          disabled={!command.trim() || teamCommandSending}
          loading={teamCommandSending}
        >
          <Send className="w-4 h-4" />
        </GlassButton>
      </div>

      {teamCommandResult && (
        <p className={`text-xs ${teamCommandResult.success ? 'text-emerald-400' : 'text-red-400'}`}>
          {teamCommandResult.success
            ? `Command sent to ${teamCommandResult.agentCount} agent(s)`
            : teamCommandResult.message || 'Failed to send command'}
        </p>
      )}
    </div>
  );
}

// ─── Output Log ──────────────────────────────────────────────────────

function OutputLog({ projectId }: { projectId: string }) {
  const logRef = useRef<HTMLDivElement>(null);
  const { swarmOutputLog } = useClaudeBridge();

  // Auto-scroll to bottom on new output
  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [swarmOutputLog]);

  // Also fetch recent activities for this project as log entries
  const { data: activityData } = useQuery({
    queryKey: ['activities', 'output-log', projectId],
    queryFn: () => getActivities({ projectId, limit: 50 }),
    refetchInterval: 10000,
  });

  const logActivities = (activityData?.activities || [])
    .filter((a) => a.activity_type === 'team-command' || a.activity_type === 'agent-output' || a.activity_type === 'deploy-step')
    .slice(0, 30);

  return (
    <div>
      <h3 className="text-sm font-semibold text-white/50 uppercase tracking-wider mb-3 flex items-center gap-2">
        <ScrollText className="w-4 h-4" /> Output Log
      </h3>
      <div
        ref={logRef}
        className="bg-black/30 border border-white/[0.08] rounded-xl p-3 h-64 overflow-y-auto font-mono text-xs"
      >
        {logActivities.length === 0 && swarmOutputLog.length === 0 ? (
          <p className="text-white/20 text-center py-4">No output yet</p>
        ) : (
          <>
            {logActivities.map((activity) => (
              <div key={activity.id} className="py-0.5">
                <span className="text-white/20">[{new Date(activity.timestamp).toLocaleTimeString()}]</span>{' '}
                <span className={
                  activity.severity === 'error' ? 'text-red-400' :
                  activity.severity === 'success' ? 'text-emerald-400' :
                  'text-white/60'
                }>
                  {activity.title}
                </span>
                {activity.description && activity.description !== activity.title && (
                  <span className="text-white/40"> — {truncate(activity.description, 100)}</span>
                )}
              </div>
            ))}
            {swarmOutputLog.map((output, i) => (
              <div key={`swarm-${i}`} className="py-0.5">
                <span className="text-white/20">[{new Date(output.timestamp).toLocaleTimeString()}]</span>{' '}
                <span className={output.stream === 'stderr' ? 'text-red-400' : 'text-emerald-400'}>
                  {output.data}
                </span>
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}

// ─── Project Detail Page ─────────────────────────────────────────────

export function ProjectDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const bridge = useClaudeBridge();

  const [showEditModal, setShowEditModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showAgentModal, setShowAgentModal] = useState(false);
  const [editingAgent, setEditingAgent] = useState<Agent | null>(null);
  const [memoriesAgent, setMemoriesAgent] = useState<Agent | null>(null);

  const { data: project, isLoading: projectLoading } = useQuery({
    queryKey: ['project', id],
    queryFn: () => getProject(id!),
    enabled: !!id,
    refetchInterval: 5000,
  });

  const { data: agents = [] } = useQuery({
    queryKey: ['agents', 'project', id],
    queryFn: () => getAgents(id),
    enabled: !!id,
    refetchInterval: 5000,
  });

  const { data: activityData } = useQuery({
    queryKey: ['activities', 'project', id],
    queryFn: () => getActivities({ projectId: id, limit: 20 }),
    enabled: !!id,
    refetchInterval: 10000,
  });

  // Look up source research session that deployed this project
  const { data: sourceResearch } = useQuery({
    queryKey: ['research', 'source', id],
    queryFn: async () => {
      const { sessions } = await getResearchSessions({ status: 'deployed', limit: 50 });
      return sessions.find((s: ResearchSession) => s.deployed_project_id === id) || null;
    },
    enabled: !!id,
    staleTime: 60000,
  });

  const activities = activityData?.activities || [];

  const handleProjectSaved = () => {
    queryClient.invalidateQueries({ queryKey: ['project', id] });
    queryClient.invalidateQueries({ queryKey: ['projects'] });
  };

  const handleAgentSaved = () => {
    queryClient.invalidateQueries({ queryKey: ['agents', 'project', id] });
    queryClient.invalidateQueries({ queryKey: ['agents'] });
  };

  const handleDelete = async () => {
    if (!id) return;
    try {
      await deleteProject(id);
      navigate('/projects');
    } catch (err) {
      console.error('Delete project error:', err);
    }
  };

  const handleChat = (agent: Agent) => {
    navigate(`/chat?agentId=${agent.id}`);
  };

  const handleViewOutput = (agent: Agent) => {
    navigate(`/chat?agentId=${agent.id}`);
  };

  // ─── Bulk agent controls ──────────────────────────────────────────
  const handlePauseAll = async () => {
    const working = agents.filter((a) => a.status === 'working');
    await Promise.all(working.map((a) => sendAgentSignal(a.id, 'pause')));
    queryClient.invalidateQueries({ queryKey: ['agents', 'project', id] });
  };

  const handleResumeAll = async () => {
    const blocked = agents.filter((a) => a.status === 'blocked');
    await Promise.all(blocked.map((a) => sendAgentSignal(a.id, 'resume')));
    queryClient.invalidateQueries({ queryKey: ['agents', 'project', id] });
  };

  const handleStopProject = async () => {
    const active = agents.filter((a) => a.status === 'working' || a.status === 'idle' || a.status === 'blocked');
    await Promise.all(active.map((a) => sendAgentSignal(a.id, 'stop')));
    if (id) {
      await updateProject(id, { status: 'blocked' });
    }
    queryClient.invalidateQueries({ queryKey: ['agents', 'project', id] });
    queryClient.invalidateQueries({ queryKey: ['project', id] });
  };

  const handleRedeploy = () => {
    if (sourceResearch) {
      bridge.sendResearchDeploy(sourceResearch.id);
    }
  };

  if (projectLoading) {
    return (
      <div className="flex-1 flex flex-col min-h-0">
        <Header />
        <div className="flex-1 flex items-center justify-center">
          <LoadingSpinner />
        </div>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="flex-1 flex flex-col min-h-0">
        <Header />
        <div className="flex-1 flex items-center justify-center">
          <EmptyState
            title="Project not found"
            description="This project may have been deleted."
            icon={<FolderKanban className="w-8 h-8 text-white/40" />}
            action={
              <GlassButton variant="primary" onClick={() => navigate('/projects')}>
                <ArrowLeft className="w-4 h-4" /> Back to Projects
              </GlassButton>
            }
          />
        </div>
      </div>
    );
  }

  const workingAgents = agents.filter((a) => a.status === 'working').length;
  const blockedAgents = agents.filter((a) => a.status === 'blocked').length;

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <Header />

      <div className="flex-1 overflow-auto p-6">
        <div className="max-w-6xl mx-auto">
          {/* Back + Title */}
          <div className="flex items-center gap-3 mb-6">
            <button
              onClick={() => navigate('/projects')}
              className="p-2 rounded-lg text-white/40 hover:text-white hover:bg-white/[0.08] transition-all"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-500/20 flex items-center justify-center">
                  <FolderKanban className="w-5 h-5 text-blue-400" />
                </div>
                <div className="min-w-0">
                  <h1 className="text-xl font-bold text-white truncate">{project.name}</h1>
                  <p className="text-sm text-white/40 font-mono truncate">{project.path}</p>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <StatusIndicator status={project.status} showLabel />
              {project.teams_enabled === 1 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium bg-purple-500/15 text-purple-300 border border-purple-500/20 rounded-md">
                  <Users className="w-3 h-3" /> Teams
                </span>
              )}
            </div>
          </div>

          {/* Project Overview */}
          <div className="mb-6 bg-white/[0.04] border border-white/[0.08] rounded-xl p-4">
            <div className="flex items-start justify-between gap-4">
              <div className="flex-1 min-w-0">
                {project.description && (
                  <p className="text-sm text-white/60 mb-3">{project.description}</p>
                )}
                <div className="flex flex-wrap items-center gap-4 text-xs text-white/40">
                  <span className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    Created {formatRelativeTime(project.created_at)}
                  </span>
                  <span>Status: <span className="text-white/70 capitalize">{project.status}</span></span>
                  {sourceResearch && (
                    <Link
                      to="/research"
                      className="flex items-center gap-1.5 text-blue-400 hover:text-blue-300 transition-all"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      Source: {sourceResearch.title}
                      <ExternalLink className="w-3 h-3" />
                    </Link>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Stats Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
            <div className="bg-white/[0.04] border border-white/[0.08] rounded-xl p-3 text-center">
              <p className="text-2xl font-bold text-white">{agents.length}</p>
              <p className="text-xs text-white/40">Agents</p>
            </div>
            <div className="bg-white/[0.04] border border-white/[0.08] rounded-xl p-3 text-center">
              <p className="text-2xl font-bold text-emerald-400">{workingAgents}</p>
              <p className="text-xs text-white/40">Working</p>
            </div>
            <div className="bg-white/[0.04] border border-white/[0.08] rounded-xl p-3 text-center">
              <p className="text-2xl font-bold text-red-400">{blockedAgents}</p>
              <p className="text-xs text-white/40">Blocked</p>
            </div>
            <div className="bg-white/[0.04] border border-white/[0.08] rounded-xl p-3 text-center">
              <p className="text-2xl font-bold text-white/70">{activities.length}</p>
              <p className="text-xs text-white/40">Activities</p>
            </div>
          </div>

          {/* Two column layout */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Agents Section - 2 cols */}
            <div className="lg:col-span-2 space-y-6">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-lg font-semibold text-white flex items-center gap-2">
                    <Bot className="w-5 h-5 text-purple-400" />
                    Agents
                  </h2>
                  <GlassButton variant="primary" size="sm" onClick={() => setShowAgentModal(true)}>
                    <Plus className="w-3.5 h-3.5" /> Spawn Agent
                  </GlassButton>
                </div>

                {agents.length === 0 ? (
                  <div className="bg-white/[0.04] border border-white/[0.08] rounded-xl p-8 text-center">
                    <Bot className="w-8 h-8 text-white/20 mx-auto mb-3" />
                    <p className="text-sm text-white/40 mb-3">No agents assigned to this project yet.</p>
                    <GlassButton variant="primary" size="sm" onClick={() => setShowAgentModal(true)}>
                      <Plus className="w-3.5 h-3.5" /> Spawn First Agent
                    </GlassButton>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {agents.map((agent) => (
                      <ProjectAgentCard
                        key={agent.id}
                        agent={agent}
                        onEdit={setEditingAgent}
                        onChat={handleChat}
                        onMemories={setMemoriesAgent}
                        onViewOutput={handleViewOutput}
                      />
                    ))}
                  </div>
                )}
              </div>

              {/* Command Team */}
              {agents.length > 0 && (
                <CommandTeamInput projectId={id!} agents={agents} />
              )}

              {/* Output Log */}
              <OutputLog projectId={id!} />
            </div>

            {/* Right Sidebar */}
            <div className="space-y-6">
              {/* Project Controls */}
              {agents.length > 0 && (
                <div>
                  <h3 className="text-sm font-semibold text-white/50 uppercase tracking-wider mb-3 flex items-center gap-2">
                    <PlayCircle className="w-4 h-4" /> Controls
                  </h3>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={handlePauseAll}
                      disabled={workingAgents === 0}
                      className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-white/[0.04] border border-white/[0.08] text-amber-400/70 hover:bg-amber-500/10 hover:text-amber-400 hover:border-amber-500/20 transition-all text-xs font-medium disabled:opacity-30 disabled:pointer-events-none"
                    >
                      <PauseCircle className="w-3.5 h-3.5" /> Pause All
                    </button>
                    <button
                      onClick={handleResumeAll}
                      disabled={blockedAgents === 0}
                      className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-white/[0.04] border border-white/[0.08] text-emerald-400/70 hover:bg-emerald-500/10 hover:text-emerald-400 hover:border-emerald-500/20 transition-all text-xs font-medium disabled:opacity-30 disabled:pointer-events-none"
                    >
                      <PlayCircle className="w-3.5 h-3.5" /> Resume All
                    </button>
                    <button
                      onClick={handleStopProject}
                      className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-white/[0.04] border border-white/[0.08] text-red-400/70 hover:bg-red-500/10 hover:text-red-400 hover:border-red-500/20 transition-all text-xs font-medium"
                    >
                      <StopCircle className="w-3.5 h-3.5" /> Stop Project
                    </button>
                    {sourceResearch && (
                      <button
                        onClick={handleRedeploy}
                        className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-white/[0.04] border border-white/[0.08] text-blue-400/70 hover:bg-blue-500/10 hover:text-blue-400 hover:border-blue-500/20 transition-all text-xs font-medium"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Redeploy
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Project Actions */}
              <div>
                <h3 className="text-sm font-semibold text-white/50 uppercase tracking-wider mb-3 flex items-center gap-2">
                  <Settings2 className="w-4 h-4" /> Actions
                </h3>
                <div className="space-y-2">
                  <button
                    onClick={() => setShowEditModal(true)}
                    className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl bg-white/[0.04] border border-white/[0.08] text-white/70 hover:bg-white/[0.08] hover:text-white transition-all text-sm"
                  >
                    <Pencil className="w-4 h-4" /> Edit Project
                  </button>
                  <button
                    onClick={() => setShowDeleteModal(true)}
                    className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl bg-white/[0.04] border border-white/[0.08] text-red-400/70 hover:bg-red-500/10 hover:text-red-400 hover:border-red-500/20 transition-all text-sm"
                  >
                    <Trash2 className="w-4 h-4" /> Delete Project
                  </button>
                </div>
              </div>

              {/* Project Info */}
              <div>
                <h3 className="text-sm font-semibold text-white/50 uppercase tracking-wider mb-3 flex items-center gap-2">
                  <Clock className="w-4 h-4" /> Info
                </h3>
                <div className="bg-white/[0.04] border border-white/[0.08] rounded-xl p-4 space-y-3">
                  <div>
                    <p className="text-[10px] text-white/30 uppercase tracking-wider">Created</p>
                    <p className="text-sm text-white/70">{formatRelativeTime(project.created_at)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-white/30 uppercase tracking-wider">Last Activity</p>
                    <p className="text-sm text-white/70">{formatRelativeTime(project.last_activity)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-white/30 uppercase tracking-wider">Path</p>
                    <p className="text-xs text-white/50 font-mono break-all">{project.path}</p>
                  </div>
                  {sourceResearch && (
                    <div>
                      <p className="text-[10px] text-white/30 uppercase tracking-wider">Source Research</p>
                      <Link to="/research" className="text-sm text-blue-400 hover:text-blue-300 transition-all">
                        {sourceResearch.title}
                      </Link>
                    </div>
                  )}
                </div>
              </div>

              {/* Activity Timeline */}
              <div>
                <h3 className="text-sm font-semibold text-white/50 uppercase tracking-wider mb-3 flex items-center gap-2">
                  <ActivityIcon className="w-4 h-4" /> Activity Timeline
                </h3>
                {activities.length === 0 ? (
                  <div className="bg-white/[0.04] border border-white/[0.08] rounded-xl p-4">
                    <p className="text-xs text-white/30 text-center">No activity yet</p>
                  </div>
                ) : (
                  <div className="bg-white/[0.04] border border-white/[0.08] rounded-xl p-4 max-h-80 overflow-y-auto">
                    <div className="divide-y divide-white/[0.06]">
                      {activities.map((activity) => (
                        <ActivityItem key={activity.id} activity={activity} />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Modals */}
      {showEditModal && (
        <EditProjectModal project={project} onClose={() => setShowEditModal(false)} onSaved={handleProjectSaved} />
      )}

      {showDeleteModal && (
        <DeleteConfirmModal
          projectName={project.name}
          onConfirm={handleDelete}
          onClose={() => setShowDeleteModal(false)}
        />
      )}

      {showAgentModal && (
        <AgentModal projectId={id!} onClose={() => setShowAgentModal(false)} onSaved={handleAgentSaved} />
      )}

      {editingAgent && (
        <AgentModal projectId={id!} agent={editingAgent} onClose={() => setEditingAgent(null)} onSaved={handleAgentSaved} />
      )}

      {memoriesAgent && (
        <MemoriesModal agent={memoriesAgent} onClose={() => setMemoriesAgent(null)} />
      )}
    </div>
  );
}
