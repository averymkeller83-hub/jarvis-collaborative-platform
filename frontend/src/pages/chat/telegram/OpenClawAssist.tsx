import { useState, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { Sparkles, Send, X, ClipboardCopy, Check } from 'lucide-react';
import { GlassButton } from '@/components/common';
import { useOpenClaw } from '@/lib/use-openclaw';
import type { TelegramChatMessage } from '@/types/telegram';

interface OpenClawAssistProps {
  messages: TelegramChatMessage[];
  dialogName: string;
  onInsertReply: (text: string) => void;
  onClose: () => void;
}

function formatContext(messages: TelegramChatMessage[], dialogName: string): string {
  const recent = messages.slice(-10);
  if (recent.length === 0) return '(no recent messages)';
  return recent
    .map((m) => {
      const who = m.isOutgoing ? 'Me' : m.senderName || dialogName;
      return `${who}: ${m.text}`;
    })
    .join('\n');
}

export function OpenClawAssist({ messages, dialogName, onInsertReply, onClose }: OpenClawAssistProps) {
  const openClaw = useOpenClaw();
  const [prompt, setPrompt] = useState('');
  const [copied, setCopied] = useState(false);
  const responseRef = useRef<HTMLDivElement>(null);

  // Pre-fill prompt on mount
  useEffect(() => {
    const context = formatContext(messages, dialogName);
    setPrompt(
      `I'm chatting with ${dialogName}. Here are the recent messages:\n\n${context}\n\nHelp me draft a reply.`
    );
  }, [messages, dialogName]);

  // Auto-scroll response
  useEffect(() => {
    if (responseRef.current) {
      responseRef.current.scrollTop = responseRef.current.scrollHeight;
    }
  }, [openClaw.response]);

  const handleAsk = () => {
    if (!prompt.trim() || !openClaw.isAvailable) return;
    openClaw.sendMessage(prompt.trim());
  };

  const handleInsert = () => {
    if (openClaw.response) {
      onInsertReply(openClaw.response);
    }
  };

  const handleCopy = () => {
    if (openClaw.response) {
      navigator.clipboard.writeText(openClaw.response);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      handleAsk();
    }
  };

  return (
    <motion.div
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: 'auto', opacity: 1 }}
      exit={{ height: 0, opacity: 0 }}
      transition={{ duration: 0.25, ease: 'easeOut' }}
      className="overflow-hidden border-b border-white/[0.06]"
    >
      <div className="bg-white/[0.03] backdrop-blur-xl p-3 md:p-4 space-y-3">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-medium text-purple-300">
            <Sparkles className="w-4 h-4" />
            <span>Ask OpenClaw</span>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-white/40 hover:text-white/80 hover:bg-white/[0.08] rounded-lg transition-all"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Prompt */}
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={handleKeyDown}
          rows={3}
          className="w-full resize-none bg-white/[0.06] border border-white/[0.1] rounded-xl px-3 py-2.5 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-purple-500/50 focus:bg-white/[0.08] transition-all"
          placeholder="Ask OpenClaw for help..."
        />

        <div className="flex items-center gap-2">
          <GlassButton
            onClick={handleAsk}
            disabled={!prompt.trim() || openClaw.isStreaming || !openClaw.isAvailable}
          >
            <Send className="w-3.5 h-3.5" />
            <span className="text-xs">{openClaw.isStreaming ? 'Thinking...' : 'Ask'}</span>
          </GlassButton>
          <span className="text-[11px] text-white/30">
            {openClaw.isAvailable ? '⌘+Enter to send' : 'OpenClaw not connected'}
          </span>
        </div>

        {/* Response */}
        {(openClaw.response || openClaw.isStreaming) && (
          <div className="space-y-2">
            <div
              ref={responseRef}
              className="bg-black/20 border border-white/[0.08] rounded-xl p-3 text-sm text-white/90 max-h-48 overflow-y-auto whitespace-pre-wrap leading-relaxed"
            >
              {openClaw.response}
              {openClaw.isStreaming && (
                <span className="inline-block w-1.5 h-4 ml-0.5 bg-purple-400 animate-pulse rounded-sm" />
              )}
            </div>

            {!openClaw.isStreaming && openClaw.response && (
              <div className="flex items-center gap-2">
                <GlassButton variant="primary" onClick={handleInsert}>
                  <span className="text-xs">Insert as Reply</span>
                </GlassButton>
                <GlassButton onClick={handleCopy}>
                  {copied ? <Check className="w-3.5 h-3.5 text-green-400" /> : <ClipboardCopy className="w-3.5 h-3.5" />}
                  <span className="text-xs">{copied ? 'Copied' : 'Copy'}</span>
                </GlassButton>
              </div>
            )}
          </div>
        )}

        {/* Error */}
        {openClaw.error && (
          <div className="text-xs text-red-400/80 flex items-center gap-2">
            <span>{openClaw.error}</span>
            <button
              onClick={openClaw.retry}
              className="text-purple-400 hover:text-purple-300 underline transition-colors"
            >
              Retry
            </button>
          </div>
        )}
      </div>
    </motion.div>
  );
}
