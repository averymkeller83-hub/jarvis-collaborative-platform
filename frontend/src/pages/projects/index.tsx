import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { FolderKanban, Plus, Trash2, X, Users, Network, Loader2, Archive } from 'lucide-react';
import { GlassCard, GlassButton, SearchInput, EmptyState, StatusIndicator } from '@/components/common';
import { Header } from '@/components/layout';
import { getProjects, createProject, deleteProject, updateProject } from '@/lib/api';
import { useClaudeBridge } from '@/lib/use-claude-bridge';
import { formatRelativeTime } from '@/lib/utils';
import type { Project } from '@/types';

// ─── New Project Modal ──────────────────────────────────────────────

function NewProjectModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [name, setName] = useState('');
  const [path, setPath] = useState('');
  const [description, setDescription] = useState('');
  const [teamsEnabled, setTeamsEnabled] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async () => {
    if (!name.trim() || !path.trim()) return;
    setSaving(true);
    try {
      await createProject({
        name: name.trim(),
        path: path.trim(),
        description: description.trim() || undefined,
        teams_enabled: teamsEnabled ? 1 : 0,
      });
      onCreated();
      onClose();
    } catch (err) {
      console.error('Create project error:', err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-[#1a1a2e] border border-white/[0.12] rounded-2xl w-full max-w-lg mx-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08]">
          <h2 className="text-lg font-semibold text-white">New Project</h2>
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
              placeholder="My Project"
              className="w-full bg-white/[0.06] border border-white/[0.1] rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-blue-500/50 transition-all"
              autoFocus
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-white/70 mb-1.5">Path</label>
            <input
              type="text"
              value={path}
              onChange={(e) => setPath(e.target.value)}
              placeholder="/Users/you/projects/my-project"
              className="w-full bg-white/[0.06] border border-white/[0.1] rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-blue-500/50 transition-all font-mono"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-white/70 mb-1.5">Description <span className="text-white/30">(optional)</span></label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What is this project about?"
              rows={2}
              className="w-full bg-white/[0.06] border border-white/[0.1] rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-blue-500/50 transition-all resize-none"
            />
          </div>

          <div className="flex items-center justify-between p-3 bg-white/[0.04] border border-white/[0.08] rounded-xl">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-purple-500/20 flex items-center justify-center">
                <Users className="w-4 h-4 text-purple-400" />
              </div>
              <div>
                <p className="text-sm font-medium text-white">Agent Teams</p>
                <p className="text-xs text-white/40">Enable multi-agent collaboration</p>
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
              <span
                className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                  teamsEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>

        <div className="flex justify-end gap-2 px-6 py-4 border-t border-white/[0.08]">
          <GlassButton variant="ghost" onClick={onClose}>Cancel</GlassButton>
          <GlassButton variant="primary" onClick={handleSubmit} disabled={!name.trim() || !path.trim() || saving} loading={saving}>
            Create Project
          </GlassButton>
        </div>
      </div>
    </div>
  );
}

// ─── Project Card ───────────────────────────────────────────────────

function ProjectCard({ project, onClick, onDelete, onArchive }: {
  project: Project;
  onClick: () => void;
  onDelete: () => void;
  onArchive: () => void;
}) {
  const [showActions, setShowActions] = useState(false);

  return (
    <GlassCard
      hover
      clickable
      onClick={onClick}
      className="p-5"
      header={
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-500/20 flex items-center justify-center">
              <FolderKanban className="w-5 h-5 text-blue-400" />
            </div>
            <div>
              <h3 className="font-semibold text-white">{project.name}</h3>
              <p className="text-sm text-white/50">{project.path}</p>
            </div>
          </div>
          <div className="relative">
            <button
              onClick={(e) => { e.stopPropagation(); setShowActions(!showActions); }}
              className="p-1.5 text-white/40 hover:text-white hover:bg-white/[0.08] rounded-lg transition-all"
            >
              <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 16 16">
                <circle cx="8" cy="3" r="1.5" /><circle cx="8" cy="8" r="1.5" /><circle cx="8" cy="13" r="1.5" />
              </svg>
            </button>
            {showActions && (
              <div
                className="absolute right-0 top-8 w-36 bg-[#1a1a2e] border border-white/[0.12] rounded-lg shadow-2xl z-20 py-1"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  onClick={() => { onArchive(); setShowActions(false); }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-sm text-white/70 hover:bg-white/[0.08] transition-colors"
                >
                  <Archive className="w-3.5 h-3.5" /> Archive
                </button>
                <button
                  onClick={() => { onDelete(); setShowActions(false); }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-sm text-red-400 hover:bg-red-500/10 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete
                </button>
              </div>
            )}
          </div>
        </div>
      }
      footer={
        <div className="flex items-center justify-between pt-3">
          <div className="flex items-center gap-4">
            <StatusIndicator status={project.status} showLabel />
            <span className="text-sm text-white/40">{project.agent_count} agents</span>
            {project.teams_enabled === 1 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium bg-purple-500/15 text-purple-300 border border-purple-500/20 rounded-md">
                <Users className="w-3 h-3" />
                Teams
              </span>
            )}
          </div>
          <span className="text-xs text-white/40">{formatRelativeTime(project.last_activity)}</span>
        </div>
      }
    >
      {project.description && (
        <p className="text-sm text-white/60 line-clamp-2">{project.description}</p>
      )}
    </GlassCard>
  );
}

// ─── Projects Page ──────────────────────────────────────────────────

export function Projects() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const bridge = useClaudeBridge();
  const [searchQuery, setSearchQuery] = useState('');
  const [showNewProjectModal, setShowNewProjectModal] = useState(false);
  const [launchingSwarms, setLaunchingSwarms] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const { data: projects = [], isLoading } = useQuery({
    queryKey: ['projects'],
    queryFn: getProjects,
    refetchInterval: 5000,
  });

  const activeProjects = projects.filter(p => p.status === 'active');

  const filteredProjects = projects.filter(p =>
    p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (p.description?.toLowerCase().includes(searchQuery.toLowerCase()) ?? false)
  );

  const handleProjectCreated = () => {
    queryClient.invalidateQueries({ queryKey: ['projects'] });
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteProject(id);
      queryClient.invalidateQueries({ queryKey: ['projects'] });
    } catch (err) {
      console.error('Delete project error:', err);
    }
    setConfirmDelete(null);
  };

  const handleArchive = async (id: string) => {
    try {
      await updateProject(id, { status: 'complete' } as any);
      queryClient.invalidateQueries({ queryKey: ['projects'] });
    } catch (err) {
      console.error('Archive project error:', err);
    }
  };

  const handleCleanup = async () => {
    // Archive completed/stale projects (no activity in 14+ days)
    const twoWeeksAgo = new Date(Date.now() - 14 * 86400000).toISOString();
    const stale = projects.filter(p =>
      p.status === 'active' && p.last_activity < twoWeeksAgo && p.agent_count === 0
    );
    for (const p of stale) {
      await updateProject(p.id, { status: 'complete' } as any);
    }
    queryClient.invalidateQueries({ queryKey: ['projects'] });
  };

  const handleLaunchAllSwarms = () => {
    if (!bridge.isAvailable || launchingSwarms) return;
    setLaunchingSwarms(true);
    bridge.sendSwarmCommand('swarm.init.all', {
      projects: activeProjects.map(p => ({ id: p.id, name: p.name, description: p.description?.slice(0, 200) })),
    });
    // Reset after a timeout since we don't get per-project done events
    setTimeout(() => setLaunchingSwarms(false), 30000);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <Header />

      <div className="flex-1 overflow-auto p-6">
        <div className="max-w-7xl mx-auto">
          {/* Header */}
          <div className="flex items-center justify-between mb-6">
            <div>
              <h1 className="text-2xl font-bold text-white">Projects</h1>
              <p className="text-white/50">Manage your agent projects</p>
            </div>
            <div className="flex items-center gap-2">
              {bridge.isAvailable && activeProjects.length > 0 && (
                <GlassButton
                  variant="ghost"
                  onClick={handleLaunchAllSwarms}
                  disabled={launchingSwarms}
                >
                  {launchingSwarms ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Network className="w-4 h-4" />
                  )}
                  {launchingSwarms ? 'Launching...' : 'Launch All Swarms'}
                </GlassButton>
              )}
              <GlassButton variant="ghost" onClick={handleCleanup}>
                <Archive className="w-4 h-4" />
                Clean Up
              </GlassButton>
              <GlassButton variant="primary" onClick={() => setShowNewProjectModal(true)}>
                <Plus className="w-4 h-4" />
                New Project
              </GlassButton>
            </div>
          </div>

          {/* Search */}
          <div className="mb-6">
            <SearchInput
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder="Search projects..."
              className="max-w-md"
            />
          </div>

          {/* Projects Grid */}
          {isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[1, 2, 3].map((i) => (
                <GlassCard key={i} className="h-40 animate-pulse" />
              ))}
            </div>
          ) : filteredProjects.length === 0 ? (
            <EmptyState
              title="No projects found"
              description={searchQuery ? "Try adjusting your search" : "Create your first project to get started"}
              icon={<FolderKanban className="w-8 h-8 text-white/40" />}
              action={
                <GlassButton variant="primary" onClick={() => setShowNewProjectModal(true)}>
                  <Plus className="w-4 h-4" />
                  Create Project
                </GlassButton>
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredProjects.map((project) => (
                <ProjectCard
                  key={project.id}
                  project={project}
                  onClick={() => navigate(`/projects/${project.id}`)}
                  onDelete={() => setConfirmDelete(project.id)}
                  onArchive={() => handleArchive(project.id)}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* New Project Modal */}
      {showNewProjectModal && (
        <NewProjectModal onClose={() => setShowNewProjectModal(false)} onCreated={handleProjectCreated} />
      )}

      {/* Delete Confirmation */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={() => setConfirmDelete(null)}>
          <div className="bg-[#1a1a2e] border border-white/[0.12] rounded-2xl w-full max-w-sm mx-4 shadow-2xl p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-semibold text-white mb-2">Delete Project?</h3>
            <p className="text-sm text-white/50 mb-4">This will permanently delete the project and all associated data. This cannot be undone.</p>
            <div className="flex justify-end gap-2">
              <GlassButton variant="ghost" onClick={() => setConfirmDelete(null)}>Cancel</GlassButton>
              <GlassButton variant="destructive" onClick={() => handleDelete(confirmDelete)}>
                <Trash2 className="w-4 h-4" /> Delete
              </GlassButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
