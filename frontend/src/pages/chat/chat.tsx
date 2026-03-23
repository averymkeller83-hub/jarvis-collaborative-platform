import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { MessageSquare, Plus, Send, Bot, User, ArrowDown, ArrowLeft, PanelLeftOpen, SendHorizontal, X, Pencil } from 'lucide-react';
import { GlassPanel, GlassButton, SearchInput, EmptyState, LoadingSpinner } from '@/components/common';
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
        <pre key={i} className="my-2 p-3 rounded-lg bg-black/40 border border-white/[0.08] overflow-x-auto text-sm font-mono">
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
    <div className="flex items-start gap-3">
      <div className="w-8 h-8 rounded-lg bg-white/[0.08] border border-white/[0.12] flex items-center justify-center flex-shrink-0">
        <Bot className="w-4 h-4 text-white/60" />
      </div>
      <GlassPanel variant="subtle" padding="sm" radius="md">
        <div className="flex items-center gap-1.5 px-2 py-1">
          {[0, 1, 2].map((i) => (
            <motion.div
              key={i}
              className="w-1.5 h-1.5 rounded-full bg-white/40"
              animate={{ opacity: [0.3, 1, 0.3], scale: [0.8, 1, 0.8] }}
              transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.2 }}
            />
          ))}
        </div>
      </GlassPanel>
    </div>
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
  const [viewMode, setViewMode] = useState<ViewMode>('telegram');
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [activeAgent, setActiveAgent] = useState<Agent | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [search, setSearch] = useState('');
  const [showScrollBtn, setShowScrollBtn] = useState(false);
  const [isAtBottom, setIsAtBottom] = useState(true);
  const [showChatSidebar, setShowChatSidebar] = useState(true);
  const [showNewChatModal, setShowNewChatModal] = useState(false);
  const [showEditAgentModal, setShowEditAgentModal] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null!);
  const scrollContainerRef = useRef<HTMLDivElement>(null!);
  const inputRef = useRef<HTMLTextAreaElement>(null!);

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
      bridge.sendMessage(convId, userContent, systemPrompt, teamsEnabled, activeAgent?.id);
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
  }, [input, activeConvId, isStreaming, viewMode, queryClient, bridge, activeAgent, activeProject]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const filtered = conversations.filter((c: Conversation) => {
    if (!search) return true;
    const q = search.toLowerCase();
    const agent = agentMap.get(c.agent_id);
    const agentName = agent?.name || '';
    return (c.title || '').toLowerCase().includes(q) || agentName.toLowerCase().includes(q) || c.agent_id.toLowerCase().includes(q);
  });

  // Settings for avatar
  const { data: appSettings } = useQuery<AppSettings>({
    queryKey: ['settings'],
    queryFn: getSettings,
    staleTime: 30000,
  });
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
          "w-full md:w-[260px] flex-shrink-0 border-r border-white/[0.08] flex flex-col min-h-0",
          "md:flex",
          showChatSidebar ? "flex" : "hidden md:flex"
        )}>
          <div className="p-3 space-y-2">
            <div className="flex gap-1 p-1 bg-white/[0.04] rounded-lg">
              <button
                onClick={() => setViewMode('telegram')}
                className={cn(
                  'flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all',
                  viewMode === 'telegram'
                    ? 'bg-sky-500/20 text-sky-400 border border-sky-500/30'
                    : 'text-white/50 hover:text-white/70'
                )}
              >
                <SendHorizontal className="w-3.5 h-3.5" />
                Telegram
              </button>
              <button
                onClick={() => setViewMode('conversations')}
                className={cn(
                  'flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all',
                  viewMode === 'conversations'
                    ? 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                    : 'text-white/50 hover:text-white/70'
                )}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                Claude
              </button>
            </div>

            {viewMode === 'conversations' && (
              <>
                <GlassButton variant="primary" size="sm" className="w-full" onClick={() => setShowNewChatModal(true)} disabled={!bridge.isAvailable}>
                  <Plus className="w-4 h-4" /> New Chat
                </GlassButton>
                <div className="flex items-center gap-2 px-1">
                  <div className={cn(
                    'w-2 h-2 rounded-full',
                    bridge.isAvailable ? 'bg-emerald-400' : 'bg-white/20'
                  )} />
                  <span className="text-[11px] text-white/40">
                    {bridge.isAvailable ? 'Claude bridge connected' : 'Bridge offline'}
                  </span>
                </div>
                <SearchInput value={search} onChange={setSearch} placeholder="Search chats..." />
              </>
            )}
          </div>

          <div className="flex-1 overflow-y-auto px-2 pb-2 space-y-1">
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
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-sm text-white/70">Not connected</span>
                  </div>
                  <p className="text-xs text-white/40 mb-3">
                    Connect your Telegram account to see your chats.
                  </p>
                  <GlassButton
                    variant="primary"
                    size="sm"
                    className="w-full"
                    onClick={() => setShowChatSidebar(false)}
                    loading={telegram.authStep === 'connecting'}
                  >
                    <SendHorizontal className="w-3.5 h-3.5" />
                    Connect Telegram
                  </GlassButton>
                </div>
              )
            ) : loadingConvs ? (
              <div className="flex justify-center py-8"><LoadingSpinner size="sm" /></div>
            ) : filtered.length === 0 ? (
              <p className="text-center text-white/40 text-sm py-8">No conversations</p>
            ) : (
              filtered.map((conv: Conversation) => (
                <button
                  key={conv.id}
                  onClick={() => handleSelectConversation(conv.id)}
                  className={cn(
                    'w-full text-left px-3 py-2.5 rounded-lg transition-all text-sm',
                    activeConvId === conv.id
                      ? 'bg-blue-500/20 border border-blue-500/30 text-white'
                      : 'hover:bg-white/[0.06] text-white/70 hover:text-white border border-transparent'
                  )}
                >
                  <div className="flex items-center gap-2">
                    <Bot className="w-3.5 h-3.5 text-purple-400 flex-shrink-0" />
                    <div className="font-medium truncate">{getConversationLabel(conv)}</div>
                  </div>
                  <div className="text-xs text-white/40 mt-0.5 pl-5.5">
                    <span>{formatRelativeTime(conv.last_message_at)}</span>
                    {conv.message_count > 0 && <span className="ml-2">{conv.message_count} msgs</span>}
                  </div>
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

          {/* Agent header bar — shows when an agent is active */}
          {viewMode === 'conversations' && activeAgent && activeConvId && (
            <div className="flex items-center gap-3 px-4 py-2.5 border-b border-white/[0.08] bg-white/[0.02]">
              <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-purple-500 to-pink-500 flex items-center justify-center flex-shrink-0">
                <Bot className="w-3.5 h-3.5 text-white" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-white truncate">{activeAgent.name}</span>
                  <button
                    onClick={() => setShowEditAgentModal(true)}
                    className="p-1 text-white/30 hover:text-white/70 hover:bg-white/[0.08] rounded transition-all"
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                </div>
                {activeAgent.skills && activeAgent.skills.length > 0 && (
                  <div className="flex gap-1 mt-0.5">
                    {activeAgent.skills.map((skillId) => {
                      const preset = AGENT_SKILL_PRESETS.find((s) => s.id === skillId);
                      return (
                        <span key={skillId} className="px-1.5 py-0.5 text-[9px] font-medium bg-purple-500/15 text-purple-300 border border-purple-500/20 rounded">
                          {preset?.label || skillId}
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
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
            <div className="flex-1 flex items-center justify-center">
              <EmptyState
                title={bridge.isAvailable ? 'Select or start a conversation' : 'Claude bridge offline'}
                description={bridge.isAvailable
                  ? 'Choose a chat from the sidebar or create a new one'
                  : 'Start the bridge server locally: cd bridge && bun run server.ts'}
                icon={<MessageSquare className="w-8 h-8 text-white/40" />}
                action={
                  <div className="flex gap-2">
                    {bridge.isAvailable ? (
                      <GlassButton variant="primary" onClick={() => setShowNewChatModal(true)}>
                        <Plus className="w-4 h-4" /> New Chat
                      </GlassButton>
                    ) : (
                      <GlassButton variant="ghost" onClick={bridge.retry}>
                        Retry Connection
                      </GlassButton>
                    )}
                    <GlassButton variant="ghost" className="md:hidden" onClick={() => setShowChatSidebar(true)}>
                      <PanelLeftOpen className="w-4 h-4" /> Chats
                    </GlassButton>
                  </div>
                }
              />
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
                  <div className="flex items-center justify-center h-full">
                    <EmptyState
                      title="Start the conversation"
                      description={activeAgent ? `Send a message to chat with ${activeAgent.name}` : 'Send a message to begin chatting with Claude'}
                      icon={<Bot className="w-8 h-8 text-white/40" />}
                      action={
                        <div className="flex flex-wrap gap-2 justify-center mt-2">
                          {suggestedPrompts.map((q) => (
                            <button
                              key={q}
                              onClick={() => { setInput(q); inputRef.current?.focus(); }}
                              className="px-3 py-1.5 text-xs bg-white/[0.06] border border-white/[0.1] rounded-lg text-white/60 hover:text-white hover:bg-white/[0.1] transition-all"
                            >
                              {q}
                            </button>
                          ))}
                        </div>
                      }
                    />
                  </div>
                ) : (
                  <>
                    {messages.map((msg, idx) => (
                      <div key={msg.id}>
                        {shouldShowDateSeparator(messages, idx) && (
                          <div className="flex items-center gap-3 py-3">
                            <div className="flex-1 h-px bg-white/[0.06]" />
                            <span className="text-[11px] font-medium text-white/30 uppercase">{getDateLabel(msg.timestamp)}</span>
                            <div className="flex-1 h-px bg-white/[0.06]" />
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
                  </>
                )}
                <div ref={messagesEndRef} />
              </div>

              <AnimatePresence>
                {showScrollBtn && (
                  <motion.button
                    initial={{ opacity: 0, scale: 0.8 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.8 }}
                    onClick={scrollToBottom}
                    className="absolute bottom-20 right-4 md:right-6 p-2.5 rounded-full bg-white/[0.1] border border-white/[0.15] backdrop-blur-lg hover:bg-white/[0.15] transition-colors shadow-lg z-10"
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
    <div className="border-t border-white/[0.08] p-3 md:p-4">
      <div className="flex gap-2 md:gap-3 items-end max-w-4xl mx-auto">
        <textarea
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={agentName ? `Message ${agentName}...` : 'Message Claude...'}
          rows={1}
          className="flex-1 resize-none bg-white/[0.06] border border-white/[0.1] rounded-xl px-3 md:px-4 py-3 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-blue-500/50 focus:bg-white/[0.1] transition-all max-h-32"
          style={{ minHeight: '44px' }}
          onInput={(e) => {
            const target = e.target as HTMLTextAreaElement;
            target.style.height = 'auto';
            target.style.height = Math.min(target.scrollHeight, 128) + 'px';
          }}
        />
        <GlassButton variant="primary" onClick={handleSend} disabled={!input.trim() || isStreaming} loading={isStreaming}>
          <Send className="w-4 h-4" />
        </GlassButton>
      </div>
    </div>
  );
}

// ─── Conversation Message Bubble ────────────────────────────────────

function MessageBubble({ message, showAvatar, isStreaming, userAvatarUrl, userName, agentName }: { message: Message; showAvatar: boolean; isStreaming?: boolean; userAvatarUrl?: string | null; userName?: string; agentName?: string }) {
  const isUser = message.role === 'user';

  return (
    <div className={cn('flex items-start gap-2 md:gap-3 group', isUser && 'flex-row-reverse', !showAvatar && (isUser ? 'pr-10 md:pr-11' : 'pl-10 md:pl-11'))}>
      {showAvatar && (
        isUser && userAvatarUrl ? (
          <img src={userAvatarUrl} alt="" className="w-8 h-8 rounded-lg flex-shrink-0" />
        ) : (
          <div className={cn(
            'w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0',
            isUser ? 'bg-blue-500/20 border border-blue-500/30' : 'bg-white/[0.08] border border-white/[0.12]'
          )}>
            {isUser ? <User className="w-4 h-4 text-blue-400" /> : <Bot className="w-4 h-4 text-white/60" />}
          </div>
        )
      )}

      <div className="max-w-[85%] md:max-w-[75%]">
        {showAvatar && (
          <div className={cn('flex items-center gap-2 mb-1', isUser && 'flex-row-reverse')}>
            <span className={cn('text-xs font-medium', isUser ? 'text-blue-400' : 'text-white/60')}>
              {isUser ? (userName || 'You') : (agentName || 'Claude')}
            </span>
            <span className="text-xs text-white/30 opacity-0 group-hover:opacity-100 transition-opacity">{formatDate(message.timestamp)}</span>
          </div>
        )}
        <div className={cn(
          'rounded-2xl px-3 md:px-4 py-2.5 text-sm leading-relaxed',
          isUser
            ? 'bg-blue-500/90 text-white rounded-br-md'
            : 'backdrop-blur-[20px] bg-white/[0.08] border border-white/[0.12] text-white/90 rounded-bl-md'
        )}>
          {isUser ? (
            <p className="whitespace-pre-wrap">{message.content}</p>
          ) : (
            <div className="prose-invert">{renderMarkdown(message.content)}</div>
          )}
          {isStreaming && <span className="inline-block w-1.5 h-4 bg-blue-400 ml-0.5 animate-pulse rounded-sm" />}
        </div>
      </div>
    </div>
  );
}
