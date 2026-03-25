import { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Settings as SettingsIcon, Link, Unlink, Save, User, ExternalLink, CheckCircle, SendHorizontal, Bot, Key, Sparkles,
  Monitor, Terminal, Keyboard, Mouse, FolderOpen, FileText, Camera, AppWindow, ShieldCheck, ShieldAlert, Shield,
} from 'lucide-react';
import { GlassPanel, GlassButton } from '@/components/common';
import { Header } from '@/components/layout';
import { getSettings, updateSetting, deleteSetting, getDiscordAuthUrl, disconnectDiscord, getKimiBalance } from '@/lib/api';
import type { AppSettings } from '@/lib/api';

export function Settings() {
  const queryClient = useQueryClient();
  const [webhookUrl, setWebhookUrl] = useState('');
  const [webhookSaved, setWebhookSaved] = useState(false);
  const [webhookError, setWebhookError] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [showConnectedBanner, setShowConnectedBanner] = useState(false);
  const [moonshotKey, setMoonshotKey] = useState('');
  const [moonshotSaved, setMoonshotSaved] = useState(false);
  const [moonshotError, setMoonshotError] = useState('');
  const [moonshotTesting, setMoonshotTesting] = useState(false);
  const [moonshotTestResult, setMoonshotTestResult] = useState('');

  const { data: settings, isLoading } = useQuery<AppSettings>({
    queryKey: ['settings'],
    queryFn: getSettings,
  });

  // Sync webhook URL and moonshot key from settings
  useEffect(() => {
    if (settings?.discord_webhook_url) {
      setWebhookUrl(settings.discord_webhook_url);
    }
    if (settings && (settings as any).moonshot_api_key) {
      setMoonshotKey((settings as any).moonshot_api_key);
    }
  }, [settings]);

  // Detect ?discord=connected from OAuth callback redirect
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('discord') === 'connected') {
      setShowConnectedBanner(true);
      queryClient.invalidateQueries({ queryKey: ['settings'] });
      // Clean up URL
      window.history.replaceState({}, '', '/settings');
      setTimeout(() => setShowConnectedBanner(false), 5000);
    }
  }, [queryClient]);

  const discordUser = settings?.discord_user;
  const avatarUrl = discordUser?.avatar
    ? `https://cdn.discordapp.com/avatars/${discordUser.id}/${discordUser.avatar}.png?size=64`
    : null;

  const handleConnectDiscord = async () => {
    setConnecting(true);
    try {
      const { url } = await getDiscordAuthUrl();
      window.location.href = url;
    } catch {
      setConnecting(false);
    }
  };

  const handleDisconnectDiscord = async () => {
    setDisconnecting(true);
    try {
      await disconnectDiscord();
      queryClient.invalidateQueries({ queryKey: ['settings'] });
    } finally {
      setDisconnecting(false);
    }
  };

  const handleSaveMoonshot = async () => {
    setMoonshotError('');
    setMoonshotSaved(false);
    try {
      if (moonshotKey) {
        await updateSetting('moonshot_api_key', moonshotKey);
      } else {
        await deleteSetting('moonshot_api_key');
      }
      setMoonshotSaved(true);
      queryClient.invalidateQueries({ queryKey: ['settings'] });
      setTimeout(() => setMoonshotSaved(false), 3000);
    } catch {
      setMoonshotError('Failed to save API key');
    }
  };

  const handleTestMoonshot = async () => {
    setMoonshotTesting(true);
    setMoonshotTestResult('');
    setMoonshotError('');
    try {
      const balance = await getKimiBalance();
      setMoonshotTestResult(`Balance: $${balance.available_balance.toFixed(2)} (Cash: $${balance.cash_balance.toFixed(2)}, Voucher: $${balance.voucher_balance.toFixed(2)})`);
    } catch {
      setMoonshotError('Failed to connect — check your API key');
    } finally {
      setMoonshotTesting(false);
    }
  };

  const handleSaveWebhook = async () => {
    setWebhookError('');
    setWebhookSaved(false);

    if (webhookUrl && !webhookUrl.startsWith('https://discord.com/api/webhooks/')) {
      setWebhookError('URL must start with https://discord.com/api/webhooks/');
      return;
    }

    try {
      if (webhookUrl) {
        await updateSetting('discord_webhook_url', webhookUrl);
      } else {
        await deleteSetting('discord_webhook_url');
      }
      setWebhookSaved(true);
      queryClient.invalidateQueries({ queryKey: ['settings'] });
      setTimeout(() => setWebhookSaved(false), 3000);
    } catch {
      setWebhookError('Failed to save webhook URL');
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <Header />
      <div className="flex-1 overflow-auto p-6">
        <div className="max-w-2xl mx-auto space-y-6">
          <div className="mb-6">
            <h1 className="text-2xl font-bold text-white">Settings</h1>
            <p className="text-white/50">Configure your Jarvis environment</p>
          </div>

          {/* Success banner */}
          {showConnectedBanner && (
            <div className="flex items-center gap-2 px-4 py-3 rounded-lg bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 text-sm">
              <CheckCircle className="w-4 h-4 flex-shrink-0" />
              Discord account connected successfully!
            </div>
          )}

          {/* Discord Connection */}
          <GlassPanel className="p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2 rounded-lg bg-[#5865F2]/20 border border-[#5865F2]/30">
                <svg className="w-5 h-5 text-[#5865F2]" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M20.317 4.37a19.791 19.791 0 00-4.885-1.515.074.074 0 00-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 00-5.487 0 12.64 12.64 0 00-.617-1.25.077.077 0 00-.079-.037A19.736 19.736 0 003.677 4.37a.07.07 0 00-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 00.031.057 19.9 19.9 0 005.993 3.03.078.078 0 00.084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 00-.041-.106 13.107 13.107 0 01-1.872-.892.077.077 0 01-.008-.128 10.2 10.2 0 00.372-.292.074.074 0 01.077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 01.078.01c.12.098.246.198.373.292a.077.077 0 01-.006.127 12.299 12.299 0 01-1.873.892.077.077 0 00-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 00.084.028 19.839 19.839 0 006.002-3.03.077.077 0 00.032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 00-.031-.03z" />
                </svg>
              </div>
              <div>
                <h2 className="text-lg font-semibold text-white">Discord Connection</h2>
                <p className="text-sm text-white/50">Link your Discord account so messages appear as you</p>
              </div>
            </div>

            {isLoading ? (
              <div className="py-4 text-sm text-white/40">Loading...</div>
            ) : discordUser ? (
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  {avatarUrl ? (
                    <img src={avatarUrl} alt="" className="w-10 h-10 rounded-full" />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-[#5865F2]/30 flex items-center justify-center">
                      <User className="w-5 h-5 text-[#5865F2]" />
                    </div>
                  )}
                  <div>
                    <p className="text-sm font-medium text-white">{discordUser.global_name || discordUser.username}</p>
                    <p className="text-xs text-white/40">@{discordUser.username}</p>
                  </div>
                </div>
                <GlassButton
                  variant="ghost"
                  size="sm"
                  onClick={handleDisconnectDiscord}
                  loading={disconnecting}
                  className="text-red-400 hover:text-red-300"
                >
                  <Unlink className="w-4 h-4" />
                  Disconnect
                </GlassButton>
              </div>
            ) : (
              <GlassButton
                variant="primary"
                onClick={handleConnectDiscord}
                loading={connecting}
              >
                <ExternalLink className="w-4 h-4" />
                Connect Discord
              </GlassButton>
            )}
          </GlassPanel>

          {/* Telegram Connection */}
          <GlassPanel className="p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2 rounded-lg bg-sky-500/20 border border-sky-500/30">
                <SendHorizontal className="w-5 h-5 text-sky-400" />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-white">Telegram Connection</h2>
                <p className="text-sm text-white/50">Nova responds via Telegram bot</p>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-sky-500/20 flex items-center justify-center">
                  <Bot className="w-5 h-5 text-sky-400" />
                </div>
                <div>
                  <p className="text-sm font-medium text-white flex items-center gap-2">
                    Bot Connected
                    <span className="inline-block w-2 h-2 rounded-full bg-emerald-400" />
                  </p>
                  <p className="text-xs text-white/40">Chat ID: 7902061632</p>
                </div>
              </div>
            </div>
          </GlassPanel>

          {/* Kimi / Moonshot AI */}
          <GlassPanel className="p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2 rounded-lg bg-rose-500/20 border border-rose-500/30">
                <Sparkles className="w-5 h-5 text-rose-400" />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-white">Kimi / Moonshot AI</h2>
                <p className="text-sm text-white/50">API key for Kimi balance tracking and usage monitoring</p>
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex gap-2">
                <input
                  type="password"
                  value={moonshotKey}
                  onChange={(e) => { setMoonshotKey(e.target.value); setMoonshotError(''); setMoonshotSaved(false); setMoonshotTestResult(''); }}
                  placeholder="sk-..."
                  className="flex-1 bg-white/[0.06] border border-white/[0.1] rounded-lg px-3 py-2.5 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-rose-500/50 focus:bg-white/[0.1] transition-all"
                />
                <GlassButton variant="primary" size="sm" onClick={handleSaveMoonshot}>
                  <Save className="w-4 h-4" />
                  Save
                </GlassButton>
                <GlassButton variant="ghost" size="sm" onClick={handleTestMoonshot} loading={moonshotTesting}>
                  <Key className="w-4 h-4" />
                  Test
                </GlassButton>
              </div>

              {moonshotError && (
                <p className="text-xs text-red-400">{moonshotError}</p>
              )}
              {moonshotSaved && (
                <p className="text-xs text-emerald-400 flex items-center gap-1">
                  <CheckCircle className="w-3 h-3" /> API key saved
                </p>
              )}
              {moonshotTestResult && (
                <p className="text-xs text-emerald-400 flex items-center gap-1">
                  <CheckCircle className="w-3 h-3" /> {moonshotTestResult}
                </p>
              )}

              <p className="text-xs text-white/30">
                Get your API key from platform.moonshot.ai/console/api-keys
              </p>
            </div>
          </GlassPanel>

          {/* Webhook URL */}
          <GlassPanel className="p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2 rounded-lg bg-white/[0.06] border border-white/[0.12]">
                <Link className="w-5 h-5 text-white/60" />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-white">Webhook URL</h2>
                <p className="text-sm text-white/50">Discord channel webhook for sending messages as yourself</p>
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex gap-2">
                <input
                  type="url"
                  value={webhookUrl}
                  onChange={(e) => { setWebhookUrl(e.target.value); setWebhookError(''); setWebhookSaved(false); }}
                  placeholder="https://discord.com/api/webhooks/..."
                  className="flex-1 bg-white/[0.06] border border-white/[0.1] rounded-lg px-3 py-2.5 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-blue-500/50 focus:bg-white/[0.1] transition-all"
                />
                <GlassButton variant="primary" size="sm" onClick={handleSaveWebhook}>
                  <Save className="w-4 h-4" />
                  Save
                </GlassButton>
              </div>

              {webhookError && (
                <p className="text-xs text-red-400">{webhookError}</p>
              )}
              {webhookSaved && (
                <p className="text-xs text-emerald-400 flex items-center gap-1">
                  <CheckCircle className="w-3 h-3" /> Webhook URL saved
                </p>
              )}

              <p className="text-xs text-white/30">
                Create a webhook in Discord: Channel Settings → Integrations → Webhooks → New Webhook. Copy the URL and paste it here.
              </p>
            </div>
          </GlassPanel>

          {/* JARVIS Capabilities */}
          <GlassPanel className="p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2 rounded-lg bg-blue-500/20 border border-blue-500/30">
                <Monitor className="w-5 h-5 text-blue-400" />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-white">JARVIS Capabilities</h2>
                <p className="text-sm text-white/50">Desktop automation actions and their permission status</p>
              </div>
            </div>

            <div className="space-y-1">
              {[
                { icon: AppWindow, name: 'Launch App', desc: 'Open applications by name', permission: 'allowed' as 'allowed' | 'requires-confirmation' | 'blocked' },
                { icon: Terminal, name: 'Run Terminal Command', desc: 'Execute shell commands', permission: 'requires-confirmation' as 'allowed' | 'requires-confirmation' | 'blocked' },
                { icon: Keyboard, name: 'Type Text', desc: 'Simulate keyboard text input', permission: 'allowed' as const },
                { icon: Keyboard, name: 'Press Key', desc: 'Keyboard shortcuts (Cmd+S, etc.)', permission: 'allowed' as const },
                { icon: Mouse, name: 'Click At', desc: 'Click at screen coordinates', permission: 'allowed' as const },
                { icon: FolderOpen, name: 'Move File', desc: 'Move or rename files', permission: 'allowed' as const },
                { icon: FolderOpen, name: 'List Files', desc: 'List directory contents', permission: 'allowed' as const },
                { icon: FileText, name: 'Read File', desc: 'Read file contents (max 1MB)', permission: 'allowed' as const },
                { icon: FileText, name: 'Write File', desc: 'Write content to a file', permission: 'allowed' as const },
                { icon: Monitor, name: 'Get Active App', desc: 'Identify focused application', permission: 'allowed' as const },
                { icon: AppWindow, name: 'Get Window List', desc: 'List all open windows', permission: 'allowed' as const },
                { icon: AppWindow, name: 'Focus Window', desc: 'Bring a window to front', permission: 'allowed' as const },
                { icon: Camera, name: 'Take Screenshot', desc: 'Capture screen or region', permission: 'allowed' as const },
              ].map((cap) => (
                <div key={cap.name} className="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-white/[0.03] transition-colors">
                  <cap.icon className="w-4 h-4 text-white/40 flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-white/80">{cap.name}</p>
                    <p className="text-xs text-white/35">{cap.desc}</p>
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    {cap.permission === 'allowed' && (
                      <span className="flex items-center gap-1 text-[10px] font-medium text-emerald-400/80">
                        <ShieldCheck className="w-3 h-3" /> Allowed
                      </span>
                    )}
                    {cap.permission === 'requires-confirmation' && (
                      <span className="flex items-center gap-1 text-[10px] font-medium text-amber-400/80">
                        <ShieldAlert className="w-3 h-3" /> Confirm
                      </span>
                    )}
                    {cap.permission === 'blocked' && (
                      <span className="flex items-center gap-1 text-[10px] font-medium text-red-400/80">
                        <Shield className="w-3 h-3" /> Blocked
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <p className="text-xs text-white/30 mt-3 px-3">
              Dangerous commands (rm -rf, sudo, shutdown, etc.) always require confirmation before execution.
            </p>
          </GlassPanel>

          {/* Info */}
          <GlassPanel className="p-6">
            <div className="flex items-center gap-3 mb-3">
              <div className="p-2 rounded-lg bg-white/[0.06] border border-white/[0.12]">
                <SettingsIcon className="w-5 h-5 text-white/60" />
              </div>
              <h2 className="text-lg font-semibold text-white">How it works</h2>
            </div>
            <ul className="space-y-2 text-sm text-white/60">
              <li className="flex items-start gap-2">
                <span className="text-white/30 mt-0.5">1.</span>
                <span>Connect your Discord account to capture your name and avatar</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-white/30 mt-0.5">2.</span>
                <span>Add a webhook URL from your Discord channel</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-white/30 mt-0.5">3.</span>
                <span>Messages you send from Jarvis will appear as you in Discord</span>
              </li>
            </ul>
          </GlassPanel>
        </div>
      </div>
    </div>
  );
}
