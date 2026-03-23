import { useRef, useEffect, useCallback, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowDown, Send, SendHorizontal, ArrowLeft, Sparkles } from 'lucide-react';
import { GlassButton, EmptyState, LoadingSpinner, StatusIndicator } from '@/components/common';
import type { TelegramDialog, TelegramChatMessage, ConnectionStatus } from '@/types/telegram';
import { TelegramMessageBubble } from './TelegramMessageBubble';
import { OpenClawAssist } from './OpenClawAssist';
import { useOpenClaw } from '@/lib/use-openclaw';
import { cn } from '@/lib/utils';

// ─── Helpers ────────────────────────────────────────────────────────

function shouldShowAvatar(msgs: TelegramChatMessage[], index: number): boolean {
  if (index === 0) return true;
  const prev = msgs[index - 1];
  const curr = msgs[index];
  if (prev.isOutgoing !== curr.isOutgoing || prev.senderId !== curr.senderId) return true;
  return (curr.date - prev.date) > 120;
}

function getDateLabel(unix: number): string {
  const d = new Date(unix * 1000);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterday = new Date(today.getTime() - 86400000);
  const msgDate = new Date(d.getFullYear(), d.getMonth(), d.getDate());

  if (msgDate.getTime() === today.getTime()) return 'Today';
  if (msgDate.getTime() === yesterday.getTime()) return 'Yesterday';
  return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
}

function shouldShowDateSeparator(msgs: TelegramChatMessage[], index: number): boolean {
  if (index === 0) return true;
  const prev = new Date(msgs[index - 1].date * 1000).toDateString();
  const curr = new Date(msgs[index].date * 1000).toDateString();
  return prev !== curr;
}

// ─── Component ──────────────────────────────────────────────────────

interface TelegramChatViewProps {
  dialog: TelegramDialog | null;
  messages: TelegramChatMessage[];
  connectionStatus: ConnectionStatus;
  isLoadingMessages: boolean;
  isLoadingMore: boolean;
  hasMoreMessages: boolean;
  onSendMessage: (text: string) => Promise<void>;
  onLoadMore: () => Promise<void>;
  onBack: () => void;
  showBackButton?: boolean;
}

export function TelegramChatView({
  dialog,
  messages,
  connectionStatus,
  isLoadingMessages,
  isLoadingMore,
  hasMoreMessages,
  onSendMessage,
  onLoadMore,
  onBack,
  showBackButton,
}: TelegramChatViewProps) {
  const [input, setInput] = useState('');
  const [showScrollBtn, setShowScrollBtn] = useState(false);
  const [isAtBottom, setIsAtBottom] = useState(true);
  const [showAssist, setShowAssist] = useState(false);
  const openClaw = useOpenClaw();
  const messagesEndRef = useRef<HTMLDivElement>(null!);
  const scrollContainerRef = useRef<HTMLDivElement>(null!);
  const inputRef = useRef<HTMLTextAreaElement>(null!);

  const isGroup = dialog?.type === 'group' || dialog?.type === 'supergroup';

  // Auto-scroll when at bottom and new messages arrive
  useEffect(() => {
    if (isAtBottom) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isAtBottom]);

  // Scroll to bottom when switching dialogs
  useEffect(() => {
    if (dialog) {
      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'auto' });
      }, 50);
    }
  }, [dialog?.id]);

  // Focus input when dialog selected
  useEffect(() => {
    if (dialog) inputRef.current?.focus();
  }, [dialog?.id]);

  const handleScroll = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const fromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBtn(fromBottom > 200);
    setIsAtBottom(fromBottom < 50);

    // Load more when scrolled to top
    if (el.scrollTop < 100 && hasMoreMessages && !isLoadingMore) {
      onLoadMore();
    }
  }, [hasMoreMessages, isLoadingMore, onLoadMore]);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  const handleSend = useCallback(async () => {
    const text = input.trim();
    if (!text) return;
    setInput('');
    await onSendMessage(text);
    setIsAtBottom(true);
  }, [input, onSendMessage]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  // ─── No Active Dialog ──────────────────────────────────────────

  if (!dialog) {
    return (
      <div className="flex-1 flex flex-col min-w-0">
        {showBackButton && (
          <div className="md:hidden flex items-center gap-2 px-3 py-2 border-b border-white/[0.06]">
            <button onClick={onBack} className="p-1.5 text-white/60 hover:text-white hover:bg-white/[0.08] rounded-lg transition-all">
              <ArrowLeft className="w-4 h-4" />
            </button>
            <span className="text-sm text-white/60">Telegram</span>
          </div>
        )}
        <div className="flex-1 flex items-center justify-center">
          <EmptyState
            title="Select a conversation"
            description="Choose a chat from the sidebar to start messaging"
            icon={<SendHorizontal className="w-8 h-8 text-sky-400" />}
          />
        </div>
      </div>
    );
  }

  // ─── Active Dialog ─────────────────────────────────────────────

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 relative">
      {/* Header */}
      <div className="px-4 py-2.5 border-b border-white/[0.06] flex items-center gap-3 flex-shrink-0">
        {showBackButton && (
          <button onClick={onBack} className="p-1.5 text-white/60 hover:text-white hover:bg-white/[0.08] rounded-lg transition-all">
            <ArrowLeft className="w-4 h-4" />
          </button>
        )}
        <div className={cn(
          'w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 text-xs font-semibold',
          'bg-sky-500/20 text-sky-400 border border-sky-500/30'
        )}>
          {dialog.name[0]?.toUpperCase() || '?'}
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="text-sm font-medium text-white truncate">{dialog.name}</h3>
          <div className="flex items-center gap-1.5">
            <StatusIndicator
              status={connectionStatus === 'connected' ? 'working' : connectionStatus === 'connecting' ? 'spawning' : 'blocked'}
              pulse={connectionStatus === 'connected'}
              size="sm"
            />
            <span className="text-[11px] text-white/40">
              {connectionStatus === 'connected' ? dialog.type : connectionStatus === 'connecting' ? 'Connecting...' : 'Disconnected'}
            </span>
          </div>
        </div>
        {openClaw.isAvailable && (
          <button
            onClick={() => setShowAssist((v) => !v)}
            className={cn(
              'p-2 rounded-lg transition-all',
              showAssist
                ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                : 'text-white/40 hover:text-purple-300 hover:bg-white/[0.08]'
            )}
            title="Ask OpenClaw"
          >
            <Sparkles className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* OpenClaw Assist */}
      <AnimatePresence>
        {showAssist && openClaw.isAvailable && (
          <OpenClawAssist
            messages={messages}
            dialogName={dialog.name}
            onInsertReply={(text) => {
              setInput(text);
              setShowAssist(false);
              inputRef.current?.focus();
            }}
            onClose={() => setShowAssist(false)}
          />
        )}
      </AnimatePresence>

      {/* Messages */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto px-3 md:px-6 py-4 space-y-1"
      >
        {isLoadingMore && (
          <div className="flex justify-center py-2">
            <LoadingSpinner size="sm" />
          </div>
        )}

        {isLoadingMessages ? (
          <div className="flex justify-center py-12">
            <LoadingSpinner />
          </div>
        ) : messages.length === 0 ? (
          <div className="flex items-center justify-center h-full">
            <EmptyState
              title="No messages yet"
              description="Send a message to start the conversation"
              icon={<SendHorizontal className="w-8 h-8 text-sky-400" />}
            />
          </div>
        ) : (
          messages.map((msg, idx) => (
            <div key={msg.id}>
              {shouldShowDateSeparator(messages, idx) && (
                <div className="flex items-center gap-3 py-3">
                  <div className="flex-1 h-px bg-white/[0.06]" />
                  <span className="text-[11px] font-medium text-white/30 uppercase">
                    {getDateLabel(msg.date)}
                  </span>
                  <div className="flex-1 h-px bg-white/[0.06]" />
                </div>
              )}
              <TelegramMessageBubble
                message={msg}
                showAvatar={shouldShowAvatar(messages, idx)}
                showSenderName={isGroup}
              />
            </div>
          ))
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Scroll to bottom */}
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

      {/* Input */}
      <div className="border-t border-white/[0.08] p-3 md:p-4 flex-shrink-0">
        <div className="flex gap-2 md:gap-3 items-end max-w-4xl mx-auto">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={`Message ${dialog.name}...`}
            rows={1}
            className="flex-1 resize-none bg-white/[0.06] border border-white/[0.1] rounded-xl px-3 md:px-4 py-3 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-sky-500/50 focus:bg-white/[0.1] transition-all max-h-32"
            style={{ minHeight: '44px' }}
            onInput={(e) => {
              const target = e.target as HTMLTextAreaElement;
              target.style.height = 'auto';
              target.style.height = Math.min(target.scrollHeight, 128) + 'px';
            }}
          />
          <GlassButton variant="primary" onClick={handleSend} disabled={!input.trim()}>
            <Send className="w-4 h-4" />
          </GlassButton>
        </div>
      </div>
    </div>
  );
}
