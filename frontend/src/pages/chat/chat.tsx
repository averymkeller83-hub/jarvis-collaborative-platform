import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { MessageSquare, Plus, Send, User, ArrowDown, ArrowLeft, SendHorizontal, X, Monitor, Mic, Radio } from 'lucide-react';
import { GlassButton, LoadingSpinner, AutomationActionCard, AutomationConfirmDialog } from '@/components/common';
import { Header } from '@/components/layout';
import {
  getConversations,
  getConversation,
  createConversation,
  getSettings,
  getAgents,
  getProject,
  spawnAgent,
  updateAgent,
} from '@/lib/api';
import type { AppSettings } from '@/lib/api';
import { AGENT_SKILL_PRESETS } from '@/lib/constants';
import { formatRelativeTime, formatDate, cn } from '@/lib/utils';
import type { Conversation, Message, Agent } from '@/types';
import { useTelegram } from '@/lib/use-telegram';
import { useClaudeBridge } from '@/lib/use-claude-bridge';
import { TelegramDialogList, TelegramChatView, TelegramConnect } from './telegram';

// ─── Safe Markdown Rendering ────────────────────────────────────────

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function parseInlineTokens(text: string): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  const regex = /(\*\*.*?\*\*|\*.*?\*|`.*?`)/g;
  let lastIndex = 0;
  let match;
  let keyCounter = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(escapeHtml(text.slice(lastIndex, match.index)));
    }
    const token = match[0];
    const key = `t-${keyCounter++}`;
    if (token.startsWith('**') && token.endsWith('**')) {
      tokens.push(<b key={key}>{escapeHtml(token.slice(2, -2))}</b>);
    } else if (token.startsWith('*') && token.endsWith('*')) {
      tokens.push(<i key={key}>{escapeHtml(token.slice(1, -1))}</i>);
    } else if (token.startsWith('`') && token.endsWith('`')) {
      tokens.push(
        <code key={key} className="px-1.5 py-0.5 rounded bg-white/[0.1] text-sm font-mono">
          {escapeHtml(token.slice(1, -1))}
        </code>
      );
    }
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < text.length) {
    tokens.push(escapeHtml(text.slice(lastIndex)));
  }
  return tokens;
}

function renderMarkdown(text: string) {
  const parts = text.split(/(```[\s\S]*?```)/g);

  return parts.map((part, i) => {
    if (part.startsWith('```') && part.endsWith('```')) {
      const inner = part.slice(3, -3);
      const newlineIdx = inner.indexOf('\n');
      const code = newlineIdx >= 0 ? inner.slice(newlineIdx + 1) : inner;
      return (
        <pre key={i} className="my-2 p-3 rounded-lg bg-black/30 overflow-x-auto text-sm font-mono">
          <code>{escapeHtml(code)}</code>
        </pre>
      );
    }

    const lines = part.split('\n');
    const elements: React.ReactNode[] = [];
    for (let j = 0; j < lines.length; j++) {
      if (lines[j].trim()) {
        elements.push(<span key={`${i}-${j}`}>{parseInlineTokens(lines[j])}</span>);
      }
      if (j < lines.length - 1) {
        elements.push(<br key={`${i}-br-${j}`} />);
      }
    }
    return <span key={i}>{elements}</span>;
  });
}

// ─── Helpers ────────────────────────────────────────────────────────

function shouldShowAvatar(msgs: Array<{ role: string; timestamp: string }>, index: number): boolean {
  if (index === 0) return true;
  const prev = msgs[index - 1];
  const curr = msgs[index];
  if (prev.role !== curr.role) return true;
  const diff = new Date(curr.timestamp).getTime() - new Date(prev.timestamp).getTime();
  return diff > 2 * 60 * 1000;
}

function getDateLabel(timestamp: string): string {
  const d = new Date(timestamp);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterday = new Date(today.getTime() - 86400000);
  const msgDate = new Date(d.getFullYear(), d.getMonth(), d.getDate());

  if (msgDate.getTime() === today.getTime()) return 'Today';
  if (msgDate.getTime() === yesterday.getTime()) return 'Yesterday';
  return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
}

function shouldShowDateSeparator(msgs: Array<{ timestamp: string }>, index: number): boolean {
  if (index === 0) return true;
  const prev = new Date(msgs[index - 1].timestamp).toDateString();
  const curr = new Date(msgs[index].timestamp).toDateString();
  return prev !== curr;
}

// ─── Typing Indicator ───────────────────────────────────────────────

function TypingIndicator() {
  return (
    <div className="flex items-start gap-2.5">
      <div className="flex-shrink-0 mt-0.5">
        <JarvisAvatar size={24} />
      </div>
      <div className="flex items-center gap-1 px-3 py-2.5 rounded-xl bg-white/[0.05]">
        {[0, 1, 2].map((i) => (
          <motion.div
            key={i}
            className="w-1.5 h-1.5 rounded-full bg-sky-400/50"
            animate={{ opacity: [0.2, 0.8, 0.2] }}
            transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.2 }}
          />
        ))}
      </div>
    </div>
  );
}

// ─── JARVIS Avatar (Arc Reactor) ─────────────────────────────────

function JarvisAvatar({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className="flex-shrink-0">
      <circle cx="12" cy="12" r="11" stroke="rgba(56,189,248,0.3)" strokeWidth="1" />
      <circle cx="12" cy="12" r="8" stroke="rgba(56,189,248,0.5)" strokeWidth="1.5" />
      <circle cx="12" cy="12" r="4" fill="rgba(56,189,248,0.15)" stroke="rgba(56,189,248,0.8)" strokeWidth="1" />
      <circle cx="12" cy="12" r="2" fill="rgba(56,189,248,0.6)" />
      {/* Radial lines */}
      <line x1="12" y1="4" x2="12" y2="1" stroke="rgba(56,189,248,0.4)" strokeWidth="0.8" />
      <line x1="12" y1="23" x2="12" y2="20" stroke="rgba(56,189,248,0.4)" strokeWidth="0.8" />
      <line x1="4" y1="12" x2="1" y2="12" stroke="rgba(56,189,248,0.4)" strokeWidth="0.8" />
      <line x1="23" y1="12" x2="20" y2="12" stroke="rgba(56,189,248,0.4)" strokeWidth="0.8" />
    </svg>
  );
}

// ─── Connected Channels Status Bar ──────────────────────────────

function ConnectedChannels({ bridgeConnected, openClawConnected, voiceActive }: {
  bridgeConnected: boolean;
  openClawConnected: boolean;
  voiceActive: boolean;
}) {
  return (
    <div className="flex items-center gap-3 px-4 py-1.5 border-b border-white/[0.04] bg-white/[0.01]">
      <span className="text-[10px] text-white/25 uppercase tracking-wider font-medium">Channels</span>
      <div className="flex items-center gap-2">
        <div className="flex items-center gap-1">
          <div className={cn('w-1.5 h-1.5 rounded-full', bridgeConnected ? 'bg-emerald-400' : 'bg-white/20')} />
          <Monitor className="w-3 h-3 text-white/40" />
          <span className="text-[10px] text-white/40">Dashboard</span>
        </div>
        <div className="flex items-center gap-1">
          <div className={cn('w-1.5 h-1.5 rounded-full', voiceActive ? 'bg-emerald-400' : 'bg-white/15')} />
          <Mic className="w-3 h-3 text-white/30" />
          <span className="text-[10px] text-white/30">Voice</span>
        </div>
        <div className="flex items-center gap-1">
          <div className={cn('w-1.5 h-1.5 rounded-full', openClawConnected ? 'bg-sky-400' : 'bg-white/15')} />
          <SendHorizontal className="w-3 h-3 text-white/30" />
          <span className="text-[10px] text-white/30">Telegram</span>
        </div>
      </div>
    </div>
  );
}

// ─── Channel Indicator Badge ─────────────────────────────────────

const CHANNEL_PATTERNS = [
  /\b(?:on Telegram|from Telegram|via Telegram|Telegram earlier|Telegram chat)\b/i,
  /\b(?:voice chat|in voice|from our voice|during voice)\b/i,
  /\b(?:on the dashboard|from the dashboard|dashboard session|dashboard earlier)\b/i,
];
const CHANNEL_LABELS = ['Telegram', 'Voice', 'Dashboard'];

function ChannelBadge({ content }: { content: string }) {
  const channels: string[] = [];
  CHANNEL_PATTERNS.forEach((pat, i) => {
    if (pat.test(content)) channels.push(CHANNEL_LABELS[i]);
  });
  if (channels.length === 0) return null;
  return (
    <div className="flex gap-1 mt-1">
      {channels.map((ch) => (
        <span key={ch} className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-medium bg-sky-500/10 text-sky-400/70 border border-sky-500/15">
          <Radio className="w-2 h-2" />
          {ch}
        </span>
      ))}
    </div>
  );
}

// ─── Telegram Notification Toast ─────────────────────────────────

function TelegramNotificationBar({ notifications, onDismiss }: {
  notifications: Array<{ from?: string; text: string; timestamp: string }>;
  onDismiss: () => void;
}) {
  const latest = notifications[notifications.length - 1];
  if (!latest) return null;
  return (
    <motion.div
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      className="absolute top-0 left-0 right-0 z-20 mx-4 mt-2"
    >
      <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-sky-500/10 border border-sky-500/20 backdrop-blur-sm">
        <SendHorizontal className="w-3.5 h-3.5 text-sky-400 flex-shrink-0" />
        <div className="flex-1 min-w-0">
          <span className="text-[10px] text-sky-400/70 font-medium">Telegram{latest.from ? ` — ${latest.from}` : ''}</span>
          <p className="text-xs text-white/60 truncate">{latest.text}</p>
        </div>
        {notifications.length > 1 && (
          <span className="text-[10px] text-sky-400/50 flex-shrink-0">+{notifications.length - 1}</span>
        )}
        <button onClick={onDismiss} className="p-0.5 text-white/30 hover:text-white/60 transition-colors flex-shrink-0">
          <X className="w-3 h-3" />
        </button>
      </div>
    </motion.div>
  );
}

// ─── New Chat Modal ─────────────────────────────────────────────────

function NewChatModal({ onClose, onCreate }: { onClose: () => void; onCreate: (agent: Agent) => void }) {
  const [name, setName] = useState('');
  const [systemPrompt, setSystemPrompt] = useState('');
  const [selectedSkills, setSelectedSkills] = useState<string[]>([]);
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
      const agent = await spawnAgent({
        name: name.trim(),
        system_prompt: combinedPrompt,
        skills: selectedSkills,
      });
      onCreate(agent);
      onClose();
    } catch (err) {
      console.error('Create agent error:', err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-[#1a1a2e] border border-white/[0.12] rounded-2xl w-full max-w-md mx-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08]">
          <h2 className="text-lg font-semibold text-white">New Chat</h2>
          <button onClick={onClose} className="p-1.5 text-white/40 hover:text-white hover:bg-white/[0.08] rounded-lg transition-all">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-4 space-y-4">
          <div>
            <label className="block text-sm font-medium text-white/70 mb-1.5">Agent Name</label>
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
            <label className="block text-sm font-medium text-white/70 mb-1.5">System Prompt <span className="text-white/30">(optional)</span></label>
            <textarea
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              placeholder="Custom instructions..."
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
            Create Chat
          </GlassButton>
        </div>
      </div>
    </div>
  );
}

// ─── Edit Agent Modal (inline for chat) ─────────────────────────────

function EditAgentModal({ agent, onClose, onSaved }: { agent: Agent; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(agent.name);
  const [systemPrompt, setSystemPrompt] = useState(agent.system_prompt || '');
  const [selectedSkills, setSelectedSkills] = useState<string[]>(agent.skills || []);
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
      await updateAgent(agent.id, {
        name: name.trim(),
        system_prompt: combinedPrompt,
        skills: selectedSkills,
      });
      onSaved();
      onClose();
    } catch (err) {
      console.error('Update agent error:', err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-[#1a1a2e] border border-white/[0.12] rounded-2xl w-full max-w-md mx-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08]">
          <h2 className="text-lg font-semibold text-white">Edit Agent</h2>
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
              className="w-full bg-white/[0.06] border border-white/[0.1] rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-blue-500/50 transition-all"
              autoFocus
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-white/70 mb-1.5">System Prompt</label>
            <textarea
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              placeholder="Custom instructions..."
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
            Save Changes
          </GlassButton>
        </div>
      </div>
    </div>
  );
}

// ─── Main Chat Component ────────────────────────────────────────────

type ViewMode = 'telegram' | 'conversations';

export function Chat() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    return (localStorage.getItem('jarvis_chat_viewMode') as ViewMode) || 'telegram';
  });
  const [activeConvId, setActiveConvId] = useState<string | null>(() => {
    return localStorage.getItem('jarvis_chat_activeConvId') || null;
  });
  const [activeAgent, setActiveAgent] = useState<Agent | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [showScrollBtn, setShowScrollBtn] = useState(false);
  const [isAtBottom, setIsAtBottom] = useState(true);
  const [showChatSidebar, setShowChatSidebar] = useState(true);
  const [showNewChatModal, setShowNewChatModal] = useState(false);
  const [showEditAgentModal, setShowEditAgentModal] = useState(false);
  const [rufloEnabled, setRufloEnabled] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null!);
  const scrollContainerRef = useRef<HTMLDivElement>(null!);
  const inputRef = useRef<HTMLTextAreaElement>(null!);

  // Persist active conversation and view mode across navigation
  useEffect(() => {
    if (activeConvId) {
      localStorage.setItem('jarvis_chat_activeConvId', activeConvId);
    } else {
      localStorage.removeItem('jarvis_chat_activeConvId');
    }
  }, [activeConvId]);

  useEffect(() => {
    localStorage.setItem('jarvis_chat_viewMode', viewMode);
  }, [viewMode]);

  // Conversation list
  const { data: conversations = [], isLoading: loadingConvs } = useQuery({
    queryKey: ['conversations'],
    queryFn: () => getConversations(),
    refetchInterval: 10000,
  });

  // Agents list for mapping conversations → agent names
  const { data: agents = [] } = useQuery({
    queryKey: ['agents'],
    queryFn: () => getAgents(),
    refetchInterval: 5000,
  });

  // Build agent lookup map
  const agentMap = useMemo(() => {
    const map = new Map<string, Agent>();
    for (const a of agents) map.set(a.id, a);
    return map;
  }, [agents]);

  // Restore active agent when returning to chat page
  useEffect(() => {
    if (activeConvId && !activeAgent && conversations.length > 0) {
      const conv = conversations.find((c: Conversation) => c.id === activeConvId);
      if (conv?.agent_id) {
        const agent = agentMap.get(conv.agent_id);
        if (agent) setActiveAgent(agent);
      }
    }
  }, [activeConvId, activeAgent, conversations, agentMap]);

  // Telegram — full messenger via GramJS (lazy-loaded, only connects when tab active)
  const telegram = useTelegram(viewMode === 'telegram');

  // Claude CLI bridge — local WebSocket for conversations mode
  const bridge = useClaudeBridge();

  // Handle ?agentId= query param from Agents page
  useEffect(() => {
    const agentId = searchParams.get('agentId');
    if (!agentId || conversations.length === 0) return;

    // Find existing conversation for this agent
    const existingConv = conversations.find((c: Conversation) => c.agent_id === agentId);
    if (existingConv) {
      setActiveConvId(existingConv.id);
      const agent = agentMap.get(agentId);
      if (agent) setActiveAgent(agent);
    } else {
      // Create new conversation for this agent
      createConversation({ agent_id: agentId }).then((conv) => {
        queryClient.invalidateQueries({ queryKey: ['conversations'] });
        setActiveConvId(conv.id);
        const agent = agentMap.get(agentId);
        if (agent) setActiveAgent(agent);
      });
    }
    // Clear the query param
    setSearchParams({}, { replace: true });
    setShowChatSidebar(false);
    setViewMode('conversations');
  }, [searchParams, conversations, agentMap]);

  // Sync bridge streaming state into local state
  useEffect(() => {
    if (viewMode !== 'conversations') return;
    if (bridge.isStreaming) {
      setIsStreaming(true);
      setStreamingText(bridge.streamingText);
    } else if (isStreaming && !bridge.isStreaming && bridge.streamingText) {
      // Bridge finished streaming — add assistant message to local state
      const fullText = bridge.streamingText;
      setMessages((prev) => [
        ...prev,
        {
          id: `msg-${Date.now()}`,
          conversation_id: activeConvId || '',
          role: 'assistant',
          content: fullText,
          timestamp: new Date().toISOString(),
          metadata: {},
        },
      ]);
      setIsStreaming(false);
      setStreamingText('');
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
    }
  }, [bridge.isStreaming, bridge.streamingText, viewMode]);

  // Active conversation
  const { data: activeConvData, isLoading: loadingMessages } = useQuery({
    queryKey: ['conversation', activeConvId],
    queryFn: () => activeConvId ? getConversation(activeConvId, 100) : null,
    enabled: !!activeConvId && viewMode === 'conversations',
    refetchInterval: 5000,
  });

  // Active project — for teams_enabled flag
  const activeProjectId = activeConvData?.conversation?.project_id;
  const { data: activeProject } = useQuery({
    queryKey: ['project', activeProjectId],
    queryFn: () => activeProjectId ? getProject(activeProjectId) : null,
    enabled: !!activeProjectId,
    staleTime: 30000,
  });

  useEffect(() => {
    if (activeConvData?.messages) setMessages(activeConvData.messages);
  }, [activeConvData]);

  // When active conversation changes, update active agent
  useEffect(() => {
    if (!activeConvId || !activeConvData?.conversation) return;
    const conv = activeConvData.conversation;
    const agent = agentMap.get(conv.agent_id);
    if (agent) setActiveAgent(agent);
    else setActiveAgent(null);
  }, [activeConvId, activeConvData, agentMap]);

  // Auto-scroll only when at bottom
  useEffect(() => {
    if (isAtBottom) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, streamingText, isAtBottom]);

  // Scroll tracking
  const handleScroll = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const fromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBtn(fromBottom > 200);
    setIsAtBottom(fromBottom < 50);
  }, []);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  // New Chat via modal — creates agent + conversation
  const handleNewChatCreated = useCallback(async (agent: Agent) => {
    const conv = await createConversation({ agent_id: agent.id });
    queryClient.invalidateQueries({ queryKey: ['conversations'] });
    queryClient.invalidateQueries({ queryKey: ['agents'] });
    setActiveConvId(conv.id);
    setActiveAgent(agent);
    setMessages([]);
    setStreamingText('');
    setViewMode('conversations');
    setShowChatSidebar(false);
    inputRef.current?.focus();
  }, [queryClient]);

  // Send message via Claude bridge — includes system prompt
  const handleSend = useCallback(async () => {
    if (!input.trim() || isStreaming) return;
    if (viewMode !== 'conversations') return;
    if (!bridge.isAvailable) return;

    const userContent = input.trim();
    setInput('');
    setIsAtBottom(true);

    let convId = activeConvId;

    try {
      // Create conversation if needed
      if (!convId) {
        const conv = await createConversation({});
        convId = conv.id;
        setActiveConvId(conv.id);
        queryClient.invalidateQueries({ queryKey: ['conversations'] });
      }

      const userMessage: Message = {
        id: `temp-${Date.now()}`,
        conversation_id: convId,
        role: 'user',
        content: userContent,
        timestamp: new Date().toISOString(),
        metadata: {},
      };
      setMessages((prev) => [...prev, userMessage]);

      // Send via bridge — include system prompt from active agent + agentId for memories
      const systemPrompt = activeAgent?.system_prompt || undefined;
      const teamsEnabled = activeProject?.teams_enabled === 1 || undefined;
      bridge.sendMessage(convId, userContent, systemPrompt, teamsEnabled, activeAgent?.id, rufloEnabled || undefined);
    } catch (err) {
      console.error('Chat send error:', err);
      setInput(userContent);
      setMessages((prev) => [...prev, {
        id: `err-${Date.now()}`,
        conversation_id: 'error',
        role: 'assistant',
        content: `Failed to send: ${err instanceof Error ? err.message : 'Unknown error'}`,
        timestamp: new Date().toISOString(),
        metadata: {},
      }]);
    }
  }, [input, activeConvId, isStreaming, viewMode, queryClient, bridge, activeAgent, activeProject, rufloEnabled]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const filtered = conversations;

  // Settings for avatar + ruflo
  const { data: appSettings } = useQuery<AppSettings>({
    queryKey: ['settings'],
    queryFn: getSettings,
    staleTime: 30000,
  });

  // Sync ruflo toggle from settings on load
  useEffect(() => {
    if (appSettings?.ruflo_enabled !== undefined) {
      setRufloEnabled(appSettings.ruflo_enabled);
    }
  }, [appSettings?.ruflo_enabled]);

  const discordUser = appSettings?.discord_user;
  const sendingAsName = discordUser?.global_name || discordUser?.username;
  const userAvatarUrl = discordUser?.avatar
    ? `https://cdn.discordapp.com/avatars/${discordUser.id}/${discordUser.avatar}.png?size=64`
    : null;

  const suggestedPrompts = ['What can you help me with?', 'Summarize my projects', 'Help me debug an issue'];

  // On mobile, selecting a conversation hides the sidebar
  const handleSelectConversation = (convId: string) => {
    setActiveConvId(convId);
    setStreamingText('');
    setShowChatSidebar(false);
  };

  // Get display name for a conversation sidebar item
  const getConversationLabel = (conv: Conversation) => {
    const agent = agentMap.get(conv.agent_id);
    if (agent) return agent.name;
    return conv.title || `Chat ${conv.id.slice(-6)}`;
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <Header />
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left sidebar */}
        <div className={cn(
          "w-full md:w-[240px] flex-shrink-0 border-r border-white/[0.05] flex flex-col min-h-0",
          "md:flex",
          showChatSidebar ? "flex" : "hidden md:flex"
        )}>
          <div className="p-2.5 space-y-2">
            <div className="flex gap-1 p-0.5 bg-white/[0.03] rounded-lg">
              <button
                onClick={() => setViewMode('telegram')}
                className={cn(
                  'flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all',
                  viewMode === 'telegram'
                    ? 'bg-sky-500/15 text-sky-400'
                    : 'text-white/40 hover:text-white/60'
                )}
              >
                <SendHorizontal className="w-3 h-3" />
                Telegram
              </button>
              <button
                onClick={() => setViewMode('conversations')}
                className={cn(
                  'flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all',
                  viewMode === 'conversations'
                    ? 'bg-blue-500/15 text-blue-400'
                    : 'text-white/40 hover:text-white/60'
                )}
              >
                <MessageSquare className="w-3 h-3" />
                Claude
              </button>
            </div>

            {viewMode === 'conversations' && (
              <button
                onClick={() => setShowNewChatModal(true)}
                disabled={!bridge.isAvailable}
                className="w-full flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white/60 hover:text-white hover:bg-white/[0.06] rounded-lg transition-all border border-white/[0.06] hover:border-white/[0.12]"
              >
                <Plus className="w-3.5 h-3.5" /> New Chat
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto px-2 pb-2 space-y-0.5">
            {viewMode === 'telegram' ? (
              telegram.isAuthenticated ? (
                <TelegramDialogList
                  dialogs={telegram.filteredDialogs}
                  activeDialogId={telegram.activeDialog?.id || null}
                  connectionStatus={telegram.connectionStatus}
                  isLoading={telegram.isLoadingDialogs}
                  error={telegram.error}
                  searchFilter={telegram.searchFilter}
                  onSearchChange={telegram.setSearchFilter}
                  onSelectDialog={(d) => { telegram.selectDialog(d); setShowChatSidebar(false); }}
                />
              ) : (
                <div className="px-3 py-4">
                  <p className="text-xs text-white/40 mb-3">Connect your Telegram account to see chats.</p>
                  <GlassButton
                    variant="primary"
                    size="sm"
                    className="w-full"
                    onClick={() => setShowChatSidebar(false)}
                    loading={telegram.authStep === 'connecting'}
                  >
                    <SendHorizontal className="w-3.5 h-3.5" />
                    Connect
                  </GlassButton>
                </div>
              )
            ) : loadingConvs ? (
              <div className="flex justify-center py-8"><LoadingSpinner size="sm" /></div>
            ) : filtered.length === 0 ? (
              <p className="text-center text-white/30 text-xs py-8">No conversations yet</p>
            ) : (
              filtered.map((conv: Conversation) => (
                <button
                  key={conv.id}
                  onClick={() => handleSelectConversation(conv.id)}
                  className={cn(
                    'w-full text-left px-2.5 py-2 rounded-lg transition-all',
                    activeConvId === conv.id
                      ? 'bg-white/[0.08] text-white'
                      : 'hover:bg-white/[0.04] text-white/60 hover:text-white/80'
                  )}
                >
                  <div className="text-sm font-medium truncate">{getConversationLabel(conv)}</div>
                  <div className="text-[11px] text-white/30 mt-0.5">{formatRelativeTime(conv.last_message_at)}</div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Main chat area */}
        <div className={cn(
          "flex-1 flex flex-col min-w-0 min-h-0 relative",
          showChatSidebar ? "hidden md:flex" : "flex"
        )}>
          {/* Mobile back button */}
          <div className="md:hidden flex items-center gap-2 px-3 py-2 border-b border-white/[0.06]">
            <button
              onClick={() => setShowChatSidebar(true)}
              className="p-1.5 text-white/60 hover:text-white hover:bg-white/[0.08] rounded-lg transition-all"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <span className="text-sm text-white/60 truncate">
              {viewMode === 'telegram' ? (telegram.activeDialog?.name || 'Telegram') : activeAgent?.name || 'Claude Chat'}
            </span>
          </div>

          {/* JARVIS header + connected channels */}
          {viewMode === 'conversations' && activeConvId && (
            <>
              <div className="flex items-center gap-2.5 px-4 py-2 border-b border-white/[0.06]">
                <JarvisAvatar size={24} />
                <span className="text-sm font-medium text-white truncate">{activeAgent?.name || 'JARVIS'}</span>
                <div className={cn('w-1.5 h-1.5 rounded-full', bridge.isAvailable ? 'bg-emerald-400' : 'bg-white/20')} />
              </div>
              <ConnectedChannels
                bridgeConnected={bridge.isAvailable}
                openClawConnected={bridge.openClawConnected}
                voiceActive={false}
              />
            </>
          )}

          {viewMode === 'telegram' ? (
            telegram.isAuthenticated ? (
              <TelegramChatView
                dialog={telegram.activeDialog}
                messages={telegram.messages}
                connectionStatus={telegram.connectionStatus}
                isLoadingMessages={telegram.isLoadingMessages}
                isLoadingMore={telegram.isLoadingMore}
                hasMoreMessages={telegram.hasMoreMessages}
                onSendMessage={telegram.sendMessage}
                onLoadMore={telegram.loadMoreMessages}
                onBack={() => setShowChatSidebar(true)}
                showBackButton={!showChatSidebar}
              />
            ) : (
              <TelegramConnect
                authStep={telegram.authStep}
                authError={telegram.authError}
                onStartLogin={telegram.startLogin}
                onSubmit={telegram.submitAuthInput}
              />
            )
          ) : !activeConvId ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-3 px-4">
              <JarvisAvatar size={40} />
              <p className="text-sm text-white/30">
                {bridge.isAvailable ? 'Select a chat or start a new one' : 'Bridge offline'}
              </p>
              {bridge.isAvailable ? (
                <button
                  onClick={() => setShowNewChatModal(true)}
                  className="flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white/60 hover:text-white bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] rounded-lg transition-all"
                >
                  <Plus className="w-3.5 h-3.5" /> New Chat
                </button>
              ) : (
                <button onClick={bridge.retry} className="text-xs text-white/40 hover:text-white/60 transition-all">
                  Retry connection
                </button>
              )}
            </div>
          ) : (
            <>
              <div
                ref={scrollContainerRef}
                onScroll={handleScroll}
                className="flex-1 overflow-y-auto px-3 md:px-6 py-4 space-y-1"
              >
                {loadingMessages ? (
                  <div className="flex justify-center py-12"><LoadingSpinner /></div>
                ) : messages.length === 0 && !streamingText ? (
                  <div className="flex flex-col items-center justify-center h-full gap-4 px-4">
                    <JarvisAvatar size={40} />
                    <p className="text-sm text-white/30 text-center">
                      {activeAgent ? `Chat with ${activeAgent.name}` : 'At your service, sir.'}
                    </p>
                    <div className="flex flex-wrap gap-2 justify-center">
                      {suggestedPrompts.map((q) => (
                        <button
                          key={q}
                          onClick={() => { setInput(q); inputRef.current?.focus(); }}
                          className="px-3 py-1.5 text-xs bg-white/[0.04] border border-white/[0.06] rounded-lg text-white/40 hover:text-white/70 hover:bg-white/[0.06] transition-all"
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <>
                    {messages.map((msg, idx) => (
                      <div key={msg.id}>
                        {shouldShowDateSeparator(messages, idx) && (
                          <div className="flex items-center gap-3 py-2">
                            <div className="flex-1 h-px bg-white/[0.04]" />
                            <span className="text-[10px] text-white/20">{getDateLabel(msg.timestamp)}</span>
                            <div className="flex-1 h-px bg-white/[0.04]" />
                          </div>
                        )}
                        <MessageBubble
                          message={msg}
                          showAvatar={shouldShowAvatar(messages, idx)}
                          userAvatarUrl={userAvatarUrl}
                          userName={sendingAsName}
                          agentName={activeAgent?.name}
                        />
                      </div>
                    ))}
                    {isStreaming && streamingText && (
                      <MessageBubble
                        message={{ id: 'streaming', conversation_id: activeConvId, role: 'assistant', content: streamingText, timestamp: new Date().toISOString(), metadata: {} }}
                        showAvatar
                        userAvatarUrl={userAvatarUrl}
                        userName={sendingAsName}
                        agentName={activeAgent?.name}
                        isStreaming
                      />
                    )}
                    {isStreaming && !streamingText && <TypingIndicator />}
                    {/* Automation action cards */}
                    {bridge.automationEvents.length > 0 && (
                      <div className="space-y-1.5 mt-2">
                        {bridge.automationEvents
                          .filter((e) => e.status === 'executing' || e.status === 'confirmation_required' ||
                            (Date.now() - new Date(e.timestamp).getTime() < 30000))
                          .map((event) => (
                            <AutomationActionCard
                              key={event.id}
                              event={event}
                              compact
                              screenshotUrl={
                                event.action === 'takeScreenshot' && event.status === 'done' && event.result?.result
                                  ? String(event.result.result)
                                  : undefined
                              }
                            />
                          ))}
                      </div>
                    )}
                  </>
                )}
                <div ref={messagesEndRef} />
              </div>

              <AnimatePresence>
                {bridge.telegramNotifications.length > 0 && (
                  <TelegramNotificationBar
                    notifications={bridge.telegramNotifications}
                    onDismiss={bridge.clearTelegramNotifications}
                  />
                )}
              </AnimatePresence>

              <AnimatePresence>
                {showScrollBtn && (
                  <motion.button
                    initial={{ opacity: 0, scale: 0.8 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.8 }}
                    onClick={scrollToBottom}
                    className="absolute bottom-16 right-4 p-2 rounded-full bg-white/[0.06] border border-white/[0.08] hover:bg-white/[0.1] transition-colors z-10"
                  >
                    <ArrowDown className="w-4 h-4 text-white/80" />
                  </motion.button>
                )}
              </AnimatePresence>

              <ChatInput inputRef={inputRef} input={input} setInput={setInput} handleKeyDown={handleKeyDown} handleSend={handleSend} isStreaming={isStreaming} agentName={activeAgent?.name} />
            </>
          )}
        </div>
      </div>

      {/* New Chat Modal */}
      {showNewChatModal && (
        <NewChatModal onClose={() => setShowNewChatModal(false)} onCreate={handleNewChatCreated} />
      )}

      {/* Edit Agent Modal */}
      {showEditAgentModal && activeAgent && (
        <EditAgentModal
          agent={activeAgent}
          onClose={() => setShowEditAgentModal(false)}
          onSaved={() => {
            queryClient.invalidateQueries({ queryKey: ['agents'] });
            // Refresh active agent
            if (activeAgent) {
              getAgents().then((allAgents) => {
                const updated = allAgents.find((a) => a.id === activeAgent.id);
                if (updated) setActiveAgent(updated);
              });
            }
          }}
        />
      )}

      {/* Automation Confirmation Dialog */}
      <AutomationConfirmDialog
        confirmation={bridge.automationPendingConfirmation}
        onApprove={(id) => bridge.sendConfirmationResponse(id, true)}
        onDeny={(id) => bridge.sendConfirmationResponse(id, false)}
      />
    </div>
  );
}

// ─── Chat Input Bar ─────────────────────────────────────────────────

function ChatInput({
  inputRef, input, setInput, handleKeyDown, handleSend, isStreaming, agentName,
}: {
  inputRef: React.RefObject<HTMLTextAreaElement>;
  input: string;
  setInput: (v: string) => void;
  handleKeyDown: (e: React.KeyboardEvent) => void;
  handleSend: () => void;
  isStreaming: boolean;
  agentName?: string;
}) {
  return (
    <div className="border-t border-white/[0.06] px-3 md:px-4 py-2.5">
      <div className="flex gap-2 items-end max-w-3xl mx-auto">
        <textarea
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={agentName ? `Message ${agentName}...` : 'Message Claude...'}
          rows={1}
          className="flex-1 resize-none bg-white/[0.04] border border-white/[0.08] rounded-xl px-3.5 py-2.5 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-white/[0.15] focus:bg-white/[0.06] transition-all max-h-32"
          style={{ minHeight: '40px' }}
          onInput={(e) => {
            const target = e.target as HTMLTextAreaElement;
            target.style.height = 'auto';
            target.style.height = Math.min(target.scrollHeight, 128) + 'px';
          }}
        />
        <button
          onClick={handleSend}
          disabled={!input.trim() || isStreaming}
          className="p-2.5 rounded-xl bg-blue-500/80 hover:bg-blue-500 disabled:opacity-30 disabled:hover:bg-blue-500/80 text-white transition-all flex-shrink-0"
        >
          <Send className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

// ─── Conversation Message Bubble ────────────────────────────────────

function MessageBubble({ message, showAvatar, isStreaming, userAvatarUrl, userName, agentName }: { message: Message; showAvatar: boolean; isStreaming?: boolean; userAvatarUrl?: string | null; userName?: string; agentName?: string }) {
  const isUser = message.role === 'user';

  return (
    <div className={cn('flex items-start gap-2.5 group', isUser && 'flex-row-reverse', !showAvatar && (isUser ? 'pr-9' : 'pl-9'))}>
      {showAvatar && (
        isUser && userAvatarUrl ? (
          <img src={userAvatarUrl} alt="" className="w-6 h-6 rounded-md flex-shrink-0 mt-0.5" />
        ) : isUser ? (
          <div className="w-6 h-6 rounded-md flex items-center justify-center flex-shrink-0 mt-0.5 bg-blue-500/20">
            <User className="w-3 h-3 text-blue-400" />
          </div>
        ) : (
          <div className="flex-shrink-0 mt-0.5">
            <JarvisAvatar size={24} />
          </div>
        )
      )}

      <div className="max-w-[85%] md:max-w-[70%]">
        {showAvatar && (
          <div className={cn('flex items-center gap-2 mb-0.5', isUser && 'flex-row-reverse')}>
            <span className={cn('text-[11px] font-medium', isUser ? 'text-blue-400/80' : 'text-sky-400/60')}>
              {isUser ? (userName || 'You') : (agentName || 'JARVIS')}
            </span>
            <span className="text-[11px] text-white/20 opacity-0 group-hover:opacity-100 transition-opacity">{formatDate(message.timestamp)}</span>
          </div>
        )}
        <div className={cn(
          'rounded-xl px-3 py-2 text-sm leading-relaxed',
          isUser
            ? 'bg-blue-500/80 text-white rounded-br-sm'
            : 'bg-white/[0.05] text-white/85 rounded-bl-sm'
        )}>
          {isUser ? (
            <p className="whitespace-pre-wrap">{message.content}</p>
          ) : (
            <div className="prose-invert">{renderMarkdown(message.content)}</div>
          )}
          {isStreaming && <span className="inline-block w-1 h-4 bg-sky-400 ml-0.5 animate-pulse rounded-sm" />}
        </div>
        {!isUser && <ChannelBadge content={message.content} />}
      </div>
    </div>
  );
}
