import { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Mic, MicOff, Send, Volume2, VolumeX, Loader2, Radio, ChevronDown, Brain, ChevronRight } from 'lucide-react';
import { useClaudeBridge } from '@/lib/use-claude-bridge';
import { useSpeech } from '@/lib/use-speech';
import { useFishTTS } from '@/lib/use-fish-tts';
import { NOVA_VOICE_PROMPT } from '@/lib/constants';
import { getConversations, getConversation, createConversation } from '@/lib/api';
import { Header } from '@/components/layout';
import { AutomationActionCard, AutomationConfirmDialog } from '@/components/common';
import { toast } from '@/lib/use-toast';
import type { Conversation, Message } from '@/types';

interface VoiceMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

export function Voice() {
  const bridge = useClaudeBridge();
  const speech = useSpeech();
  const tts = useFishTTS();

  const [messages, setMessages] = useState<VoiceMessage[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [handsFree, setHandsFree] = useState(false);
  const [textInput, setTextInput] = useState('');
  const [showConvSwitcher, setShowConvSwitcher] = useState(false);
  const [showMemoryContext, setShowMemoryContext] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const assistantIdRef = useRef<string | null>(null);
  const prevStreamingRef = useRef(false);
  const handsFreeRef = useRef(false);

  // Keep ref in sync so callbacks see latest value
  useEffect(() => { handsFreeRef.current = handsFree; }, [handsFree]);

  // Flash toast when JARVIS saves a new memory
  useEffect(() => {
    if (bridge.memorySaved) {
      toast.success('Memory saved', bridge.memorySaved.key || 'New memory stored');
    }
  }, [bridge.memorySaved]);

  // Load conversations on mount — auto-select most recent, fallback to creating one
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const convos = await getConversations();
        if (cancelled) return;
        if (convos.length > 0) {
          // Sort by last_message_at descending
          const sorted = [...convos].sort(
            (a, b) => new Date(b.last_message_at).getTime() - new Date(a.last_message_at).getTime(),
          );
          setConversations(sorted);
          const latest = sorted[0];
          setConversationId(latest.id);

          // Load existing messages
          try {
            const { messages: existing } = await getConversation(latest.id, 50);
            if (!cancelled) {
              setMessages(
                existing.map((m: Message) => ({
                  id: m.id,
                  role: m.role as 'user' | 'assistant',
                  content: m.content,
                })),
              );
            }
          } catch {}
        } else {
          // No conversations — create one as fallback
          const conv = await createConversation({ title: 'Voice Session' });
          if (!cancelled) {
            setConversationId(conv.id);
            setConversations([conv]);
          }
        }
      } catch {
        // API error — try creating a fallback conversation
        try {
          const conv = await createConversation({ title: 'Voice Session' });
          if (!cancelled) {
            setConversationId(conv.id);
            setConversations([conv]);
          }
        } catch {}
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // Switch to a different conversation
  const switchConversation = useCallback(async (id: string) => {
    setConversationId(id);
    setShowConvSwitcher(false);
    setMessages([]);
    try {
      const { messages: existing } = await getConversation(id, 50);
      setMessages(
        existing.map((m: Message) => ({
          id: m.id,
          role: m.role as 'user' | 'assistant',
          content: m.content,
        })),
      );
    } catch {}
  }, []);

  // Auto-start listening when hands-free is turned on
  useEffect(() => {
    if (handsFree && !speech.isListening && !isProcessing && !tts.isSpeaking) {
      speech.startListening();
    }
  }, [handsFree]); // eslint-disable-line react-hooks/exhaustive-deps

  // Watch finalTranscript from STT → send to bridge
  useEffect(() => {
    if (!speech.finalTranscript || !conversationId) return;

    const text = speech.finalTranscript.trim();
    if (!text) return;

    const userMsg: VoiceMessage = { id: crypto.randomUUID(), role: 'user', content: text };
    setMessages((prev) => [...prev, userMsg]);

    // Create placeholder for assistant response
    const assistantId = crypto.randomUUID();
    assistantIdRef.current = assistantId;
    setMessages((prev) => [...prev, { id: assistantId, role: 'assistant', content: '' }]);
    setIsProcessing(true);

    bridge.sendMessage(conversationId, text, NOVA_VOICE_PROMPT);
  }, [speech.finalTranscript]); // eslint-disable-line react-hooks/exhaustive-deps

  // Update assistant message with streaming text
  useEffect(() => {
    if (!assistantIdRef.current || !bridge.streamingText) return;
    const id = assistantIdRef.current;
    setMessages((prev) =>
      prev.map((m) => (m.id === id ? { ...m, content: bridge.streamingText } : m)),
    );
  }, [bridge.streamingText]);

  // Detect stream end → TTS → auto-resume listening
  useEffect(() => {
    if (prevStreamingRef.current && !bridge.isStreaming) {
      setIsProcessing(false);
      if (autoSpeak && bridge.streamingText) {
        tts.speak(bridge.streamingText, () => {
          // After TTS finishes, auto-resume listening if hands-free
          if (handsFreeRef.current) {
            speech.startListening();
          }
        });
      } else if (handsFreeRef.current) {
        // No TTS, but hands-free — resume listening immediately
        speech.startListening();
      }
      assistantIdRef.current = null;
    }
    prevStreamingRef.current = bridge.isStreaming;
  }, [bridge.isStreaming]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-scroll
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, bridge.streamingText, speech.interimTranscript]);

  // Send text input
  const handleSendText = useCallback(() => {
    const text = textInput.trim();
    if (!text || !conversationId) return;
    setTextInput('');

    const userMsg: VoiceMessage = { id: crypto.randomUUID(), role: 'user', content: text };
    setMessages((prev) => [...prev, userMsg]);

    const assistantId = crypto.randomUUID();
    assistantIdRef.current = assistantId;
    setMessages((prev) => [...prev, { id: assistantId, role: 'assistant', content: '' }]);
    setIsProcessing(true);

    bridge.sendMessage(conversationId, text, NOVA_VOICE_PROMPT);
  }, [textInput, conversationId, bridge]);

  // Mic toggle
  const handleMicToggle = useCallback(() => {
    if (speech.isListening) {
      speech.stopListening();
      setHandsFree(false);
    } else {
      tts.cancel();
      speech.startListening();
    }
  }, [speech, tts]);

  // Hands-free toggle
  const handleHandsFreeToggle = useCallback(() => {
    setHandsFree((v) => {
      if (v) {
        // Turning off — stop listening if active
        speech.stopListening();
        tts.cancel();
      }
      return !v;
    });
  }, [speech, tts]);

  const isConnected = bridge.status === 'connected';

  return (
    <>
      <Header />
      <div className="flex-1 flex flex-col min-h-0">
        {/* Status bar */}
        <div className="flex items-center justify-between px-4 py-2 border-b border-white/[0.06]">
          <div className="flex items-center gap-2">
            <div
              className={`w-2 h-2 rounded-full ${
                isConnected
                  ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.5)]'
                  : 'bg-red-400 shadow-[0_0_6px_rgba(248,113,113,0.5)]'
              }`}
            />
            <span className="text-xs text-white/50">Nova Voice</span>
            {!isConnected && (
              <span className="text-[10px] text-red-400/70 ml-1">Bridge disconnected</span>
            )}
            {/* Conversation switcher */}
            {conversations.length > 0 && (
              <div className="relative ml-2">
                <button
                  onClick={() => setShowConvSwitcher((v) => !v)}
                  className="flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] text-white/40 hover:text-white/70 hover:bg-white/[0.06] transition-colors max-w-[160px]"
                >
                  <span className="truncate">
                    {conversations.find((c) => c.id === conversationId)?.title || 'Conversation'}
                  </span>
                  <ChevronDown className="w-3 h-3 flex-shrink-0" />
                </button>
                {showConvSwitcher && (
                  <>
                    <div className="fixed inset-0 z-10" onClick={() => setShowConvSwitcher(false)} />
                    <div className="absolute top-full left-0 mt-1 z-20 w-56 max-h-60 overflow-y-auto rounded-lg backdrop-blur-[20px] bg-[#1a1a2e]/95 border border-white/[0.08] shadow-xl">
                      {conversations.map((c) => (
                        <button
                          key={c.id}
                          onClick={() => switchConversation(c.id)}
                          className={`w-full text-left px-3 py-2 text-xs transition-colors hover:bg-white/[0.06] ${
                            c.id === conversationId ? 'text-blue-400 bg-blue-500/10' : 'text-white/60'
                          }`}
                        >
                          <div className="truncate">{c.title || 'Untitled'}</div>
                          <div className="text-[9px] text-white/30 mt-0.5">
                            {new Date(c.last_message_at).toLocaleDateString()}
                          </div>
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
          <div className="flex items-center gap-1">
            {isConnected && (
              <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg text-[10px] text-emerald-400/70">
                <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_4px_rgba(52,211,153,0.5)]" />
                <Brain className="w-3 h-3" />
                <span>Memory Active</span>
              </div>
            )}
            <button
              onClick={handleHandsFreeToggle}
              className={`flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs transition-colors ${
                handsFree
                  ? 'bg-emerald-500/20 text-emerald-400'
                  : 'text-white/40 hover:text-white/70 hover:bg-white/[0.06]'
              }`}
              title={handsFree ? 'Hands-free on' : 'Hands-free off'}
            >
              <Radio className="w-3.5 h-3.5" />
              <span className="text-[10px]">Hands-free</span>
            </button>
            <button
              onClick={() => setAutoSpeak((v) => !v)}
              className="flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs text-white/40 hover:text-white/70 hover:bg-white/[0.06] transition-colors"
              title={autoSpeak ? 'Auto-speak on' : 'Auto-speak off'}
            >
              {autoSpeak ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span className="text-[10px]">{autoSpeak ? 'Auto-speak' : 'Muted'}</span>
            </button>
          </div>
        </div>

        {/* Transcript area */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3">
          {messages.length === 0 && !speech.interimTranscript && (
            <div className="flex-1 flex flex-col items-center justify-center pt-20 text-center">
              <div className="w-16 h-16 rounded-full backdrop-blur-[20px] bg-white/[0.06] border border-white/[0.08] flex items-center justify-center mb-4">
                <Mic className="w-7 h-7 text-white/30" />
              </div>
              <h2 className="text-lg font-medium text-white/80 mb-2">Nova Voice</h2>
              <p className="text-sm text-white/40 max-w-sm">
                {!isConnected
                  ? 'Voice requires the local Claude bridge running on your machine. Start the bridge to enable voice interaction.'
                  : speech.speechSupported
                    ? 'Tap the mic to talk, or enable hands-free for continuous conversation.'
                    : 'Your browser doesn\'t support speech recognition. Use the text input below.'}
              </p>
            </div>
          )}

          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-blue-500/20 border border-blue-500/20 text-white/90'
                    : 'backdrop-blur-[20px] bg-white/[0.06] border border-white/[0.08] text-white/80'
                }`}
              >
                {msg.content || (
                  <span className="inline-flex items-center gap-1.5 text-white/30">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Thinking...
                  </span>
                )}
              </div>
            </div>
          ))}

          {/* Interim transcript while listening */}
          {speech.interimTranscript && (
            <div className="flex justify-end">
              <div className="max-w-[80%] rounded-2xl px-4 py-2.5 text-sm italic text-white/30 bg-blue-500/10 border border-blue-500/10">
                {speech.interimTranscript}
              </div>
            </div>
          )}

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

          {/* JARVIS remembers... collapsible memory context */}
          {bridge.memoryContext && (
            <div className="mt-4 rounded-xl border border-white/[0.06] backdrop-blur-[20px] bg-white/[0.03]">
              <button
                onClick={() => setShowMemoryContext((v) => !v)}
                className="flex items-center gap-2 w-full px-4 py-2.5 text-xs text-white/40 hover:text-white/60 transition-colors"
              >
                <motion.div animate={{ rotate: showMemoryContext ? 90 : 0 }} transition={{ duration: 0.15 }}>
                  <ChevronRight className="w-3.5 h-3.5" />
                </motion.div>
                <Brain className="w-3.5 h-3.5" />
                <span>JARVIS remembers...</span>
              </button>
              <AnimatePresence>
                {showMemoryContext && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="overflow-hidden"
                  >
                    <div className="px-4 pb-3 text-xs text-white/30 leading-relaxed whitespace-pre-wrap border-t border-white/[0.04] pt-2">
                      {bridge.memoryContext}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}
        </div>

        {/* Controls */}
        <div className="border-t border-white/[0.06] p-4 space-y-3">
          {/* Mic button */}
          <div className="flex justify-center">
            {speech.speechSupported ? (
              <button
                onClick={handleMicToggle}
                disabled={!isConnected && !speech.isListening}
                className="relative"
              >
                {/* Pulse ring when listening */}
                <AnimatePresence>
                  {speech.isListening && (
                    <motion.div
                      initial={{ scale: 1, opacity: 0.5 }}
                      animate={{ scale: 1.5, opacity: 0 }}
                      transition={{ duration: 1, repeat: Infinity }}
                      className="absolute inset-0 rounded-full bg-red-500/30"
                    />
                  )}
                </AnimatePresence>
                {/* Hands-free glow ring */}
                {handsFree && !speech.isListening && !isProcessing && (
                  <div className="absolute inset-0 rounded-full border-2 border-emerald-400/30 animate-pulse" />
                )}
                <div
                  className={`w-16 h-16 rounded-full flex items-center justify-center transition-all ${
                    isProcessing
                      ? 'backdrop-blur-[20px] bg-white/[0.06] border border-white/[0.08] cursor-wait'
                      : speech.isListening
                        ? 'bg-red-500/30 border-2 border-red-400 shadow-[0_0_20px_rgba(239,68,68,0.3)]'
                        : handsFree
                          ? 'backdrop-blur-[20px] bg-emerald-500/10 border border-emerald-500/20 hover:bg-emerald-500/20'
                          : 'backdrop-blur-[20px] bg-white/[0.06] border border-white/[0.08] hover:bg-white/[0.1]'
                  } ${!isConnected && !speech.isListening ? 'opacity-40 cursor-not-allowed' : ''}`}
                >
                  {isProcessing ? (
                    <Loader2 className="w-7 h-7 text-white/50 animate-spin" />
                  ) : speech.isListening ? (
                    <MicOff className="w-7 h-7 text-red-400" />
                  ) : (
                    <Mic className={`w-7 h-7 ${handsFree ? 'text-emerald-400/70' : 'text-white/60'}`} />
                  )}
                </div>
              </button>
            ) : (
              <p className="text-[10px] text-white/30">Speech recognition not supported in this browser</p>
            )}
          </div>

          {/* Text input fallback */}
          <div className="flex items-center gap-2">
            <input
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && handleSendText()}
              placeholder={isConnected ? 'Type a message...' : 'Bridge disconnected...'}
              disabled={!isConnected || isProcessing}
              className="flex-1 bg-white/[0.04] border border-white/[0.08] rounded-xl px-4 py-2.5 text-sm text-white/70 placeholder-white/20 focus:outline-none focus:border-white/[0.15] disabled:opacity-40 transition-colors"
            />
            <button
              onClick={handleSendText}
              disabled={!isConnected || isProcessing || !textInput.trim()}
              className="p-2.5 rounded-xl bg-blue-500/20 text-blue-400 hover:bg-blue-500/30 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            >
              <Send className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>

      {/* Automation Confirmation Dialog */}
      <AutomationConfirmDialog
        confirmation={bridge.automationPendingConfirmation}
        onApprove={(id) => bridge.sendConfirmationResponse(id, true)}
        onDeny={(id) => bridge.sendConfirmationResponse(id, false)}
      />
    </>
  );
}
