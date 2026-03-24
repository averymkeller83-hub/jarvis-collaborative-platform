import { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { FlaskConical, Plus, Rocket, Archive, Eye, X, Trash2, Download, FileText, Printer, Check, AlertCircle, Loader2, ExternalLink, RotateCcw } from 'lucide-react';
import { GlassCard, GlassButton, SearchInput, EmptyState } from '@/components/common';
import { Header } from '@/components/layout';
import {
  getResearchSessions,
  createResearchSession,
  updateResearchSession,
  deleteResearchSession,
} from '@/lib/api';
import { formatRelativeTime } from '@/lib/utils';
import { cn } from '@/lib/utils';
import { exportAsMarkdown, exportAsPdf } from '@/lib/research-export';
import { useClaudeBridge } from '@/lib/use-claude-bridge';
import type { DeployPipelineStep } from '@/lib/use-claude-bridge';
import type { ResearchSession } from '@/types';

// ─── Deploy Step Indicator ───────────────────────────────────────────

function DeployStepIcon({ status }: { status: DeployPipelineStep['status'] }) {
  if (status === 'done') {
    return (
      <span className="flex items-center justify-center w-6 h-6 rounded-full bg-green-500/20 border border-green-500/40">
        <Check className="w-3.5 h-3.5 text-green-400" />
      </span>
    );
  }
  if (status === 'active') {
    return (
      <span className="flex items-center justify-center w-6 h-6 rounded-full bg-blue-500/20 border border-blue-500/40">
        <Loader2 className="w-3.5 h-3.5 text-blue-400 animate-spin" />
      </span>
    );
  }
  if (status === 'error') {
    return (
      <span className="flex items-center justify-center w-6 h-6 rounded-full bg-red-500/20 border border-red-500/40">
        <AlertCircle className="w-3.5 h-3.5 text-red-400" />
      </span>
    );
  }
  return (
    <span className="flex items-center justify-center w-6 h-6 rounded-full bg-white/[0.06] border border-white/[0.1]">
      <span className="w-2 h-2 rounded-full bg-white/20" />
    </span>
  );
}

// ─── Deploy Modal ────────────────────────────────────────────────────

interface DeployModalProps {
  session: ResearchSession;
  onClose: () => void;
  onDeployed: () => void;
}

function DeployModal({ session, onClose, onDeployed }: DeployModalProps) {
  const navigate = useNavigate();
  const { isAvailable, deployPipeline, sendResearchDeploy, resetDeployPipeline } = useClaudeBridge();
  const [phase, setPhase] = useState<'confirm' | 'progress'>('confirm');

  // Reset pipeline state when modal opens
  useEffect(() => {
    resetDeployPipeline();
    return () => resetDeployPipeline();
  }, [resetDeployPipeline]);

  // Notify parent when deploy completes
  useEffect(() => {
    if (deployPipeline.complete) {
      onDeployed();
    }
  }, [deployPipeline.complete, onDeployed]);

  const handleLaunch = () => {
    setPhase('progress');
    sendResearchDeploy(session.id);
  };

  const handleRetry = () => {
    resetDeployPipeline();
    sendResearchDeploy(session.id);
  };

  const handleViewProject = () => {
    if (deployPipeline.projectId) {
      onClose();
      navigate(`/projects/${deployPipeline.projectId}`);
    }
  };

  const canClose = phase === 'confirm' || deployPipeline.complete || deployPipeline.error;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
      onClick={canClose ? onClose : undefined}
    >
      <div
        className="bg-[#1a1a2e] border border-white/[0.12] rounded-2xl w-full max-w-lg mx-4 shadow-2xl max-h-[85vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-2">
            <Rocket className="w-5 h-5 text-blue-400" />
            <h2 className="text-lg font-semibold text-white">
              {phase === 'confirm' ? 'Deploy Research' : 'Deploying...'}
            </h2>
          </div>
          {canClose && (
            <button
              onClick={onClose}
              className="p-1.5 text-white/40 hover:text-white hover:bg-white/[0.08] rounded-lg transition-all"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {phase === 'confirm' ? (
            /* ─── Confirmation View ─────────────────────────────────── */
            <>
              <div>
                <p className="text-xs text-white/40 uppercase tracking-wider mb-1">Research Title</p>
                <p className="text-sm font-medium text-white">{session.title}</p>
              </div>

              {session.summary && (
                <div>
                  <p className="text-xs text-white/40 uppercase tracking-wider mb-1">Summary</p>
                  <p className="text-sm text-white/70">{session.summary}</p>
                </div>
              )}

              <div className="bg-white/[0.04] border border-white/[0.08] rounded-xl p-3">
                <p className="text-xs text-white/40 mb-1.5">This will:</p>
                <ul className="text-xs text-white/60 space-y-1">
                  <li className="flex items-center gap-2"><span className="w-1 h-1 rounded-full bg-blue-400" />Create a new project from this research</li>
                  <li className="flex items-center gap-2"><span className="w-1 h-1 rounded-full bg-blue-400" />Generate an AI-powered team plan (3-5 agents)</li>
                  <li className="flex items-center gap-2"><span className="w-1 h-1 rounded-full bg-blue-400" />Spawn and initialize the agent team</li>
                  <li className="flex items-center gap-2"><span className="w-1 h-1 rounded-full bg-blue-400" />Start the swarm and begin work</li>
                </ul>
              </div>

              {!isAvailable && (
                <div className="bg-yellow-500/10 border border-yellow-500/20 rounded-xl p-3">
                  <p className="text-xs text-yellow-300">Bridge is not connected. Deploy requires an active bridge connection.</p>
                </div>
              )}
            </>
          ) : (
            /* ─── Progress Stepper View ─────────────────────────────── */
            <div className="space-y-1">
              {deployPipeline.steps.map((step, i) => (
                <div key={step.step} className="flex items-start gap-3 relative">
                  {/* Vertical connector line */}
                  {i < deployPipeline.steps.length - 1 && (
                    <span
                      className={cn(
                        'absolute left-[11px] top-7 w-px h-[calc(100%+4px-28px)]',
                        step.status === 'done' ? 'bg-green-500/30' : 'bg-white/[0.08]'
                      )}
                    />
                  )}
                  <div className="flex-shrink-0 pt-0.5">
                    <DeployStepIcon status={step.status} />
                  </div>
                  <div className="flex-1 pb-4">
                    <p
                      className={cn(
                        'text-sm font-medium',
                        step.status === 'done' && 'text-green-300',
                        step.status === 'active' && 'text-blue-300',
                        step.status === 'error' && 'text-red-300',
                        step.status === 'pending' && 'text-white/40'
                      )}
                    >
                      {step.label}
                    </p>
                    {step.message && step.status !== 'pending' && (
                      <p className={cn(
                        'text-xs mt-0.5',
                        step.status === 'error' ? 'text-red-300/70' : 'text-white/40'
                      )}>
                        {step.message}
                      </p>
                    )}
                  </div>
                </div>
              ))}

              {/* Roles preview */}
              {deployPipeline.roles.length > 0 && (
                <div className="mt-2 bg-white/[0.04] border border-white/[0.08] rounded-xl p-3">
                  <p className="text-xs text-white/40 mb-1.5">Agent Team</p>
                  <div className="flex flex-wrap gap-1.5">
                    {deployPipeline.roles.map((role) => (
                      <span key={role} className="px-2 py-0.5 text-xs font-medium bg-purple-500/15 text-purple-300 border border-purple-500/20 rounded-md">
                        {role}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-2 px-6 py-4 border-t border-white/[0.08]">
          {phase === 'confirm' ? (
            <>
              <GlassButton variant="ghost" onClick={onClose}>Cancel</GlassButton>
              <GlassButton variant="primary" onClick={handleLaunch} disabled={!isAvailable}>
                <Rocket className="w-4 h-4" />
                Launch Agent Team
              </GlassButton>
            </>
          ) : deployPipeline.complete ? (
            <>
              <GlassButton variant="ghost" onClick={onClose}>Close</GlassButton>
              {deployPipeline.projectId && (
                <GlassButton variant="primary" onClick={handleViewProject}>
                  <ExternalLink className="w-4 h-4" />
                  View Project
                </GlassButton>
              )}
            </>
          ) : deployPipeline.error ? (
            <>
              <GlassButton variant="ghost" onClick={onClose}>Close</GlassButton>
              <GlassButton variant="primary" onClick={handleRetry}>
                <RotateCcw className="w-4 h-4" />
                Retry
              </GlassButton>
            </>
          ) : (
            <p className="text-xs text-white/40">Deploying — please wait...</p>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── New Research Modal ──────────────────────────────────────────────

function NewResearchModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [content, setContent] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async () => {
    if (!title.trim()) return;
    setSaving(true);
    try {
      const tags = tagsInput.split(',').map((t) => t.trim()).filter(Boolean);
      await createResearchSession({ title: title.trim(), summary: summary.trim(), content: content.trim(), tags });
      onCreated();
      onClose();
    } catch (err) {
      console.error('Create research error:', err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-[#1a1a2e] border border-white/[0.12] rounded-2xl w-full max-w-lg mx-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08]">
          <h2 className="text-lg font-semibold text-white">Add Research</h2>
          <button onClick={onClose} className="p-1.5 text-white/40 hover:text-white hover:bg-white/[0.08] rounded-lg transition-all">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-6 py-4 space-y-4">
          <div>
            <label className="block text-sm font-medium text-white/70 mb-1.5">Title</label>
            <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Research title" autoFocus
              className="w-full bg-white/[0.06] border border-white/[0.1] rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-blue-500/50 transition-all" />
          </div>
          <div>
            <label className="block text-sm font-medium text-white/70 mb-1.5">Summary</label>
            <textarea value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="Brief summary of findings..." rows={2}
              className="w-full bg-white/[0.06] border border-white/[0.1] rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-blue-500/50 transition-all resize-none" />
          </div>
          <div>
            <label className="block text-sm font-medium text-white/70 mb-1.5">Content</label>
            <textarea value={content} onChange={(e) => setContent(e.target.value)} placeholder="Full research content..." rows={5}
              className="w-full bg-white/[0.06] border border-white/[0.1] rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-blue-500/50 transition-all resize-none" />
          </div>
          <div>
            <label className="block text-sm font-medium text-white/70 mb-1.5">Tags <span className="text-white/30">(comma-separated)</span></label>
            <input type="text" value={tagsInput} onChange={(e) => setTagsInput(e.target.value)} placeholder="ai, agents, automation"
              className="w-full bg-white/[0.06] border border-white/[0.1] rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-blue-500/50 transition-all" />
          </div>
        </div>
        <div className="flex justify-end gap-2 px-6 py-4 border-t border-white/[0.08]">
          <GlassButton variant="ghost" onClick={onClose}>Cancel</GlassButton>
          <GlassButton variant="primary" onClick={handleSubmit} disabled={!title.trim() || saving} loading={saving}>
            <Plus className="w-4 h-4" /> Create
          </GlassButton>
        </div>
      </div>
    </div>
  );
}

// ─── View Modal ──────────────────────────────────────────────────────

function ViewModal({ session, onClose }: { session: ResearchSession; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-[#1a1a2e] border border-white/[0.12] rounded-2xl w-full max-w-2xl mx-4 shadow-2xl max-h-[85vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-3 min-w-0">
            <h2 className="text-lg font-semibold text-white truncate">{session.title}</h2>
            <SourceBadge source={session.source} />
          </div>
          <button onClick={onClose} className="p-1.5 text-white/40 hover:text-white hover:bg-white/[0.08] rounded-lg transition-all flex-shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {session.summary && (
            <div>
              <p className="text-xs text-white/40 uppercase tracking-wider mb-1">Summary</p>
              <p className="text-sm text-white/80">{session.summary}</p>
            </div>
          )}
          {session.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {session.tags.map((tag) => (
                <span key={tag} className="px-2.5 py-0.5 text-xs font-medium bg-blue-500/15 text-blue-300 border border-blue-500/20 rounded-md">{tag}</span>
              ))}
            </div>
          )}
          <div>
            <p className="text-xs text-white/40 uppercase tracking-wider mb-1">Content</p>
            <div className="text-sm text-white/70 whitespace-pre-wrap leading-relaxed">{session.content || 'No content'}</div>
          </div>
          <div className="flex items-center gap-4 text-xs text-white/30 pt-2 border-t border-white/[0.06]">
            <span>Created {formatRelativeTime(session.created_at)}</span>
            <span>Updated {formatRelativeTime(session.updated_at)}</span>
            {session.kimi_message_id && <span>Kimi ID: {session.kimi_message_id}</span>}
          </div>
        </div>
        <div className="flex items-center justify-between px-6 py-4 border-t border-white/[0.08]">
          <div className="flex items-center gap-2">
            <GlassButton variant="ghost" size="sm" onClick={() => exportAsMarkdown(session)}>
              <FileText className="w-3.5 h-3.5" />
              Export MD
            </GlassButton>
            <GlassButton variant="ghost" size="sm" onClick={() => exportAsPdf(session)}>
              <Printer className="w-3.5 h-3.5" />
              Export PDF
            </GlassButton>
          </div>
          <GlassButton variant="ghost" onClick={onClose}>Close</GlassButton>
        </div>
      </div>
    </div>
  );
}

// ─── Small Helpers ───────────────────────────────────────────────────

function SourceBadge({ source }: { source: string }) {
  if (source === 'telegram') {
    return (
      <span className="px-2 py-0.5 text-[10px] font-semibold bg-purple-500/15 text-purple-300 border border-purple-500/20 rounded-md uppercase tracking-wider">
        Telegram
      </span>
    );
  }
  return (
    <span className="px-2 py-0.5 text-[10px] font-semibold bg-white/[0.06] text-white/40 border border-white/[0.08] rounded-md uppercase tracking-wider">
      Manual
    </span>
  );
}

function StatusDot({ status }: { status: string }) {
  const colors: Record<string, string> = {
    new: 'bg-blue-400',
    reviewed: 'bg-yellow-400',
    deployed: 'bg-green-400',
    archived: 'bg-white/30',
  };
  return <span className={`w-2 h-2 rounded-full ${colors[status] || 'bg-white/30'}`} />;
}

// ─── Export Dropdown ─────────────────────────────────────────────────

function ExportDropdown({ session }: { session: ResearchSession }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <GlassButton variant="ghost" size="sm" onClick={() => setOpen(!open)}>
        <Download className="w-3.5 h-3.5" />
      </GlassButton>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute bottom-full mb-1 right-0 z-50 bg-[#1a1a2e] border border-white/[0.12] rounded-lg shadow-xl py-1 min-w-[130px]">
            <button
              onClick={() => { exportAsMarkdown(session); setOpen(false); }}
              className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-white/70 hover:bg-white/[0.08] hover:text-white transition-all"
            >
              <FileText className="w-3.5 h-3.5" />
              Markdown
            </button>
            <button
              onClick={() => { exportAsPdf(session); setOpen(false); }}
              className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-white/70 hover:bg-white/[0.08] hover:text-white transition-all"
            >
              <Printer className="w-3.5 h-3.5" />
              PDF
            </button>
          </div>
        </>
      )}
    </div>
  );
}

// ─── Research Card ───────────────────────────────────────────────────

function ResearchCard({ session, onView, onDeploy, onArchive, onDelete }: {
  session: ResearchSession;
  onView: (s: ResearchSession) => void;
  onDeploy: (s: ResearchSession) => void;
  onArchive: (s: ResearchSession) => void;
  onDelete: (s: ResearchSession) => void;
}) {
  return (
    <GlassCard className="p-4 flex flex-col">
      <div className="flex items-start justify-between mb-2">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <h3 className="font-semibold text-white text-sm truncate cursor-pointer hover:text-blue-300 transition-colors" onClick={() => onView(session)}>
            {session.title}
          </h3>
          <SourceBadge source={session.source} />
        </div>
        {session.status === 'deployed' && (
          <span className="px-2 py-0.5 text-[10px] font-semibold bg-green-500/15 text-green-300 border border-green-500/20 rounded-md flex-shrink-0">
            Deployed
          </span>
        )}
      </div>

      {session.summary && <p className="text-xs text-white/60 line-clamp-2 mb-2">{session.summary}</p>}

      {session.tags.length > 0 && (
        <div className="flex flex-wrap gap-1 mb-2">
          {session.tags.map((tag) => (
            <span key={tag} className="px-1.5 py-0.5 text-[10px] font-medium bg-blue-500/10 text-blue-300/70 border border-blue-500/15 rounded-md">{tag}</span>
          ))}
        </div>
      )}

      <div className="flex items-center gap-2 text-xs text-white/40 mb-3 mt-auto">
        <StatusDot status={session.status} />
        <span className="capitalize">{session.status}</span>
        <span className="text-white/20">·</span>
        <span>{formatRelativeTime(session.created_at)}</span>
      </div>

      <div className="flex items-center gap-1.5">
        <GlassButton variant="ghost" size="sm" onClick={() => onView(session)}>
          <Eye className="w-3.5 h-3.5" />
          View
        </GlassButton>
        {session.status !== 'deployed' && session.status !== 'archived' && (
          <GlassButton variant="primary" size="sm" onClick={() => onDeploy(session)}>
            <Rocket className="w-3.5 h-3.5" />
            Deploy
          </GlassButton>
        )}
        {session.status !== 'archived' && (
          <GlassButton variant="ghost" size="sm" onClick={() => onArchive(session)}>
            <Archive className="w-3.5 h-3.5" />
          </GlassButton>
        )}
        <ExportDropdown session={session} />
        <GlassButton variant="ghost" size="sm" onClick={() => onDelete(session)}>
          <Trash2 className="w-3.5 h-3.5" />
        </GlassButton>
      </div>
    </GlassCard>
  );
}

// ─── Research Feed Panel ─────────────────────────────────────────────

function ResearchFeedPanel({ className }: { className?: string }) {
  const queryClient = useQueryClient();
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string | null>(null);
  const [showNewModal, setShowNewModal] = useState(false);
  const [deploySession, setDeploySession] = useState<ResearchSession | null>(null);
  const [viewSession, setViewSession] = useState<ResearchSession | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['research', statusFilter, searchQuery],
    queryFn: () =>
      getResearchSessions({
        status: statusFilter || undefined,
        search: searchQuery || undefined,
      }),
    refetchInterval: 15000,
  });

  const sessions = data?.sessions ?? [];
  const total = data?.total ?? 0;

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['research'] });
  };

  const handleArchive = async (session: ResearchSession) => {
    await updateResearchSession(session.id, { status: 'archived' });
    refresh();
  };

  const handleDelete = async (session: ResearchSession) => {
    await deleteResearchSession(session.id);
    refresh();
  };

  const statusCounts = {
    all: total,
    new: sessions.filter((s) => s.status === 'new').length,
    reviewed: sessions.filter((s) => s.status === 'reviewed').length,
    deployed: sessions.filter((s) => s.status === 'deployed').length,
    archived: sessions.filter((s) => s.status === 'archived').length,
  };

  return (
    <div className={cn('flex flex-col min-h-0', className)}>
      <div className="flex-1 overflow-auto p-4">
        {/* Header */}
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-lg font-bold text-white">Research Feed</h2>
            <p className="text-xs text-white/40">Sessions & findings from Kimi Claw</p>
          </div>
          <GlassButton variant="primary" size="sm" onClick={() => setShowNewModal(true)}>
            <Plus className="w-3.5 h-3.5" />
            Add
          </GlassButton>
        </div>

        {/* Filters */}
        <div className="space-y-3 mb-4">
          <SearchInput value={searchQuery} onChange={setSearchQuery} placeholder="Search research..." />
          <div className="flex flex-wrap items-center gap-1.5">
            {(['all', 'new', 'reviewed', 'deployed', 'archived'] as const).map((status) => (
              <button
                key={status}
                onClick={() => setStatusFilter(status === 'all' ? null : status)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-all ${
                  (status === 'all' && !statusFilter) || statusFilter === status
                    ? 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                    : 'bg-white/[0.06] text-white/60 hover:bg-white/[0.1]'
                }`}
              >
                {status.charAt(0).toUpperCase() + status.slice(1)}
                {!statusFilter && <span className="ml-1 text-white/40">{statusCounts[status]}</span>}
              </button>
            ))}
          </div>
        </div>

        {/* Cards */}
        {isLoading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <GlassCard key={i} className="h-36 animate-pulse" />
            ))}
          </div>
        ) : sessions.length === 0 ? (
          <EmptyState
            title="No research found"
            description={searchQuery || statusFilter ? 'Try adjusting your filters' : 'Research from Kimi Claw will appear here'}
            icon={<FlaskConical className="w-8 h-8 text-white/40" />}
            action={
              <GlassButton variant="primary" size="sm" onClick={() => setShowNewModal(true)}>
                <Plus className="w-3.5 h-3.5" /> Add Research
              </GlassButton>
            }
          />
        ) : (
          <div className="space-y-3">
            {sessions.map((session) => (
              <ResearchCard
                key={session.id}
                session={session}
                onView={setViewSession}
                onDeploy={setDeploySession}
                onArchive={handleArchive}
                onDelete={handleDelete}
              />
            ))}
          </div>
        )}
      </div>

      {/* Modals */}
      {showNewModal && <NewResearchModal onClose={() => setShowNewModal(false)} onCreated={refresh} />}
      {deploySession && <DeployModal session={deploySession} onClose={() => setDeploySession(null)} onDeployed={refresh} />}
      {viewSession && <ViewModal session={viewSession} onClose={() => setViewSession(null)} />}
    </div>
  );
}

// ─── Research Page ────────────────────────────────────────────────────

export function Research() {
  return (
    <div className="flex-1 flex flex-col min-h-0">
      <Header />
      <ResearchFeedPanel className="flex-1" />
    </div>
  );
}
