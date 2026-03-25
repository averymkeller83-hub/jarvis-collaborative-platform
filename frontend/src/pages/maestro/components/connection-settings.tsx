import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  XCircle,
  Loader2,
  Wifi,
  Server,
  Globe,
  FolderOpen,
} from 'lucide-react';
import { GlassPanel } from '@/components/common';
import { getMaestroStatus } from '@/lib/maestro-api';
import type { MaestroStatus } from '@/types/maestro';

const BRIDGE_URL =
  import.meta.env.VITE_MAESTRO_BRIDGE_URL || 'http://localhost:18790';

interface ConnectionSettingsProps {
  status: MaestroStatus | undefined;
}

export function ConnectionSettings({ status }: ConnectionSettingsProps) {
  const [expanded, setExpanded] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<
    { success: boolean; message: string } | null
  >(null);

  const isRunning = status?.running ?? false;
  const bridgeOnline = status !== undefined;

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const result = await getMaestroStatus();
      if (result.running) {
        setTestResult({
          success: true,
          message: `Connected — ${result.sessionCount} session${result.sessionCount !== 1 ? 's' : ''} active`,
        });
      } else {
        setTestResult({
          success: false,
          message: 'Bridge reachable but Maestro is not running',
        });
      }
    } catch {
      setTestResult({
        success: false,
        message: 'Cannot reach bridge server',
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <GlassPanel variant="subtle" padding="none" className="mt-4">
      {/* Toggle Header */}
      <button
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-white/[0.02] transition-colors rounded-xl"
      >
        <div className="flex items-center gap-2">
          <Wifi className="w-3.5 h-3.5 text-white/30" />
          <span className="text-xs font-medium text-white/40">Connection Settings</span>
        </div>
        {expanded ? (
          <ChevronUp className="w-3.5 h-3.5 text-white/30" />
        ) : (
          <ChevronDown className="w-3.5 h-3.5 text-white/30" />
        )}
      </button>

      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden"
          >
            <div className="px-4 pb-4 space-y-3 border-t border-white/[0.06]">
              {/* Status Rows */}
              <div className="pt-3 space-y-2.5">
                {/* Bridge URL */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Server className="w-3.5 h-3.5 text-white/25" />
                    <span className="text-xs text-white/40">Bridge URL</span>
                  </div>
                  <code className="text-xs text-white/50 bg-white/[0.04] px-2 py-0.5 rounded">
                    {BRIDGE_URL}
                  </code>
                </div>

                {/* Maestro Web Server */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Globe className="w-3.5 h-3.5 text-white/25" />
                    <span className="text-xs text-white/40">Maestro Web Server</span>
                  </div>
                  {status?.webServerUrl ? (
                    <code className="text-xs text-emerald-400/70 bg-emerald-500/[0.08] px-2 py-0.5 rounded">
                      {status.webServerUrl}
                    </code>
                  ) : (
                    <span className="text-xs text-white/30 italic">Not found</span>
                  )}
                </div>

                {/* Data Directory */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <FolderOpen className="w-3.5 h-3.5 text-white/25" />
                    <span className="text-xs text-white/40">Data Directory</span>
                  </div>
                  <code className="text-xs text-white/50 bg-white/[0.04] px-2 py-0.5 rounded">
                    ~/.maestro
                  </code>
                </div>
              </div>

              {/* Helpful Messages */}
              {!bridgeOnline && (
                <div className="rounded-lg bg-red-500/[0.06] border border-red-500/[0.12] px-3 py-2.5">
                  <p className="text-xs text-red-400/80 font-medium mb-1">Bridge server is offline</p>
                  <p className="text-[11px] text-red-400/50">
                    Start the bridge with:{' '}
                    <code className="bg-red-500/[0.08] px-1.5 py-0.5 rounded text-red-400/70">
                      cd bridge && bun run server.ts
                    </code>
                  </p>
                </div>
              )}

              {bridgeOnline && !isRunning && (
                <div className="rounded-lg bg-amber-500/[0.06] border border-amber-500/[0.12] px-3 py-2.5">
                  <p className="text-xs text-amber-400/80 font-medium mb-1">
                    Maestro doesn&apos;t appear to be running
                  </p>
                  <p className="text-[11px] text-amber-400/50">
                    Start Maestro to see your sessions here.
                  </p>
                </div>
              )}

              {/* Test Connection Button */}
              <div className="flex items-center gap-3">
                <button
                  onClick={handleTestConnection}
                  disabled={testing}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.06] border border-white/[0.08] text-xs text-white/50 hover:text-white/80 hover:bg-white/[0.1] transition-colors disabled:opacity-40"
                >
                  {testing ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Wifi className="w-3 h-3" />
                  )}
                  Test Connection
                </button>

                {/* Test Result */}
                <AnimatePresence>
                  {testResult && (
                    <motion.div
                      initial={{ opacity: 0, x: -8 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0 }}
                      className="flex items-center gap-1.5"
                    >
                      {testResult.success ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5 text-red-400" />
                      )}
                      <span
                        className={`text-xs ${testResult.success ? 'text-emerald-400/70' : 'text-red-400/70'}`}
                      >
                        {testResult.message}
                      </span>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </GlassPanel>
  );
}
