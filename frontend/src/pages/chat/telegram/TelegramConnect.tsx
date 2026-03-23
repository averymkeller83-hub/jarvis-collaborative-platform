import { useState } from 'react';
import { SendHorizontal, Phone, KeyRound, Lock, AlertCircle } from 'lucide-react';
import { GlassPanel, GlassButton } from '@/components/common';
import type { AuthStep } from '@/lib/use-telegram';

interface TelegramConnectProps {
  authStep: AuthStep;
  authError?: string;
  onStartLogin: () => Promise<void>;
  onSubmit: (value: string) => void;
}

export function TelegramConnect({ authStep, authError, onStartLogin, onSubmit }: TelegramConnectProps) {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [isStarting, setIsStarting] = useState(false);

  const handleStart = async () => {
    setIsStarting(true);
    try {
      await onStartLogin();
    } catch {
      // error handled via authStep listener
    } finally {
      setIsStarting(false);
    }
  };

  const handlePhoneSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!phone.trim()) return;
    onSubmit(phone.trim());
  };

  const handleCodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;
    onSubmit(code.trim());
    setCode('');
  };

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim()) return;
    onSubmit(password.trim());
    setPassword('');
  };

  // ─── Idle / Connecting: Show connect button ─────────────────

  if (authStep === 'idle' || authStep === 'connecting') {
    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="text-center max-w-sm">
          <div className="w-16 h-16 rounded-2xl bg-sky-500/20 border border-sky-500/30 flex items-center justify-center mx-auto mb-4">
            <SendHorizontal className="w-8 h-8 text-sky-400" />
          </div>
          <h2 className="text-lg font-semibold text-white mb-2">Connect Telegram</h2>
          <p className="text-sm text-white/50 mb-6">
            Link your Telegram account to see all your conversations here.
          </p>
          <GlassButton
            variant="primary"
            onClick={handleStart}
            loading={authStep === 'connecting' || isStarting}
            className="mx-auto"
          >
            {authStep === 'connecting' || isStarting ? 'Connecting...' : 'Connect Account'}
          </GlassButton>
        </div>
      </div>
    );
  }

  // ─── Phone Number Step ──────────────────────────────────────

  if (authStep === 'phone') {
    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <GlassPanel padding="lg" radius="xl" className="w-full max-w-sm">
          <div className="text-center mb-6">
            <div className="w-12 h-12 rounded-xl bg-sky-500/20 border border-sky-500/30 flex items-center justify-center mx-auto mb-3">
              <Phone className="w-6 h-6 text-sky-400" />
            </div>
            <h2 className="text-lg font-semibold text-white">Phone Number</h2>
            <p className="text-sm text-white/50 mt-1">Enter your Telegram phone number with country code</p>
          </div>

          {authError && (
            <div className="flex items-center gap-2 px-3 py-2 mb-4 rounded-lg bg-red-500/10 border border-red-500/20">
              <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0" />
              <span className="text-xs text-red-400">{authError}</span>
            </div>
          )}

          <form onSubmit={handlePhoneSubmit} className="space-y-4">
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+1 234 567 8900"
              autoFocus
              className="w-full px-4 py-3 bg-white/[0.06] border border-white/[0.1] rounded-xl text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-sky-500/50 focus:bg-white/[0.1] transition-all"
            />
            <GlassButton type="submit" variant="primary" className="w-full" disabled={!phone.trim()}>
              Send Code
            </GlassButton>
          </form>
        </GlassPanel>
      </div>
    );
  }

  // ─── Verification Code Step ─────────────────────────────────

  if (authStep === 'code') {
    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <GlassPanel padding="lg" radius="xl" className="w-full max-w-sm">
          <div className="text-center mb-6">
            <div className="w-12 h-12 rounded-xl bg-sky-500/20 border border-sky-500/30 flex items-center justify-center mx-auto mb-3">
              <KeyRound className="w-6 h-6 text-sky-400" />
            </div>
            <h2 className="text-lg font-semibold text-white">Verification Code</h2>
            <p className="text-sm text-white/50 mt-1">Enter the code sent to your Telegram app</p>
          </div>

          {authError && (
            <div className="flex items-center gap-2 px-3 py-2 mb-4 rounded-lg bg-red-500/10 border border-red-500/20">
              <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0" />
              <span className="text-xs text-red-400">{authError}</span>
            </div>
          )}

          <form onSubmit={handleCodeSubmit} className="space-y-4">
            <input
              type="text"
              inputMode="numeric"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              placeholder="12345"
              autoFocus
              maxLength={6}
              className="w-full px-4 py-3 bg-white/[0.06] border border-white/[0.1] rounded-xl text-sm text-white text-center tracking-[0.5em] font-mono placeholder:text-white/40 placeholder:tracking-normal focus:outline-none focus:border-sky-500/50 focus:bg-white/[0.1] transition-all"
            />
            <GlassButton type="submit" variant="primary" className="w-full" disabled={!code.trim()}>
              Verify
            </GlassButton>
          </form>
        </GlassPanel>
      </div>
    );
  }

  // ─── 2FA Password Step ──────────────────────────────────────

  if (authStep === 'password') {
    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <GlassPanel padding="lg" radius="xl" className="w-full max-w-sm">
          <div className="text-center mb-6">
            <div className="w-12 h-12 rounded-xl bg-sky-500/20 border border-sky-500/30 flex items-center justify-center mx-auto mb-3">
              <Lock className="w-6 h-6 text-sky-400" />
            </div>
            <h2 className="text-lg font-semibold text-white">Two-Factor Auth</h2>
            <p className="text-sm text-white/50 mt-1">Enter your Telegram 2FA password</p>
          </div>

          {authError && (
            <div className="flex items-center gap-2 px-3 py-2 mb-4 rounded-lg bg-red-500/10 border border-red-500/20">
              <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0" />
              <span className="text-xs text-red-400">{authError}</span>
            </div>
          )}

          <form onSubmit={handlePasswordSubmit} className="space-y-4">
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              autoFocus
              className="w-full px-4 py-3 bg-white/[0.06] border border-white/[0.1] rounded-xl text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-sky-500/50 focus:bg-white/[0.1] transition-all"
            />
            <GlassButton type="submit" variant="primary" className="w-full" disabled={!password.trim()}>
              Submit
            </GlassButton>
          </form>
        </GlassPanel>
      </div>
    );
  }

  // ─── Error State ────────────────────────────────────────────

  if (authStep === 'error') {
    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="text-center max-w-sm">
          <div className="w-16 h-16 rounded-2xl bg-red-500/20 border border-red-500/30 flex items-center justify-center mx-auto mb-4">
            <AlertCircle className="w-8 h-8 text-red-400" />
          </div>
          <h2 className="text-lg font-semibold text-white mb-2">Connection Failed</h2>
          <p className="text-sm text-white/50 mb-2">{authError || 'An error occurred during login.'}</p>
          <GlassButton variant="secondary" onClick={handleStart} className="mx-auto mt-4">
            Try Again
          </GlassButton>
        </div>
      </div>
    );
  }

  // ─── Done (shouldn't stay here — parent switches to chat view) ─

  return null;
}
