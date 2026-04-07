import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Wallet, Zap, Hash, Clock } from 'lucide-react';
import { GlassPanel, GlassCard } from '@/components/common';
import { Header } from '@/components/layout';
import { getKimiBalance, getKimiUsageTotals, getKimiUsageHistory } from '@/lib/api';
import type { KimiUsageRecord } from '@/lib/api';
import { formatRelativeTime } from '@/lib/utils';

const container = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.08 } },
};

const item = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { duration: 0.4, ease: [0.25, 0.46, 0.45, 0.94] } },
};

function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export function Kimi() {
  const { data: balance, isError: balanceError } = useQuery({
    queryKey: ['kimi-balance'],
    queryFn: getKimiBalance,
    refetchInterval: 60000,
    retry: false,
  });

  const { data: usage24h } = useQuery({
    queryKey: ['kimi-usage-24h'],
    queryFn: () => getKimiUsageTotals(1),
    refetchInterval: 30000,
  });

  const { data: usage7d } = useQuery({
    queryKey: ['kimi-usage-7d'],
    queryFn: () => getKimiUsageTotals(7),
    refetchInterval: 30000,
  });

  const { data: history = [] } = useQuery({
    queryKey: ['kimi-usage-history'],
    queryFn: () => getKimiUsageHistory(7),
    refetchInterval: 30000,
  });

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <Header />

      <div className="flex-1 overflow-auto p-4 md:p-6">
        <motion.div
          variants={container}
          initial="hidden"
          animate="show"
          className="max-w-7xl mx-auto space-y-4 md:space-y-6"
        >
          {/* Page Header */}
          <motion.div variants={item}>
            <h1 className="text-xl md:text-2xl font-bold text-white">Kimi Console</h1>
            <p className="text-sm text-white/50 mt-1">Monitor your Moonshot AI API balance and usage</p>
          </motion.div>

          {/* Balance + Usage Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Available Balance */}
            <motion.div variants={item}>
              <GlassCard className="p-5">
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <p className="text-sm text-white/50 mb-1">Available Balance</p>
                    <p className="text-3xl font-bold text-white">
                      {balance ? `$${balance.available_balance.toFixed(2)}` : balanceError ? '---' : '...'}
                    </p>
                    {balance && (
                      <p className="text-xs text-white/40 mt-1">
                        Cash: ${balance.cash_balance.toFixed(2)} / Voucher: ${balance.voucher_balance.toFixed(2)}
                      </p>
                    )}
                    {balanceError && (
                      <p className="text-xs text-white/40 mt-1">Configure API key in Settings</p>
                    )}
                  </div>
                  <div className="p-2.5 rounded-xl bg-rose-500/20">
                    <Wallet className="w-5 h-5 text-rose-400" />
                  </div>
                </div>
              </GlassCard>
            </motion.div>

            {/* 24h Usage */}
            <motion.div variants={item}>
              <GlassCard className="p-5">
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <p className="text-sm text-white/50 mb-1">Tokens (24h)</p>
                    <p className="text-3xl font-bold text-white">
                      {usage24h ? formatTokens(usage24h.total_tokens) : '0'}
                    </p>
                    <p className="text-xs text-white/40 mt-1">
                      {usage24h?.total_calls || 0} calls
                    </p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-yellow-500/20">
                    <Zap className="w-5 h-5 text-yellow-400" />
                  </div>
                </div>
              </GlassCard>
            </motion.div>

            {/* 7d Usage */}
            <motion.div variants={item}>
              <GlassCard className="p-5">
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <p className="text-sm text-white/50 mb-1">Tokens (7d)</p>
                    <p className="text-3xl font-bold text-white">
                      {usage7d ? formatTokens(usage7d.total_tokens) : '0'}
                    </p>
                    <p className="text-xs text-white/40 mt-1">
                      {usage7d?.total_calls || 0} calls
                    </p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-blue-500/20">
                    <Hash className="w-5 h-5 text-blue-400" />
                  </div>
                </div>
              </GlassCard>
            </motion.div>

            {/* Avg per call */}
            <motion.div variants={item}>
              <GlassCard className="p-5">
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <p className="text-sm text-white/50 mb-1">Avg Tokens/Call (7d)</p>
                    <p className="text-3xl font-bold text-white">
                      {usage7d && usage7d.total_calls > 0
                        ? formatTokens(Math.round(usage7d.total_tokens / usage7d.total_calls))
                        : '0'}
                    </p>
                    <p className="text-xs text-white/40 mt-1">per API call</p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-purple-500/20">
                    <Clock className="w-5 h-5 text-purple-400" />
                  </div>
                </div>
              </GlassCard>
            </motion.div>
          </div>

          {/* Usage History */}
          <motion.div variants={item}>
            <GlassPanel padding="none">
              <div className="p-4 border-b border-white/[0.06]">
                <h2 className="text-lg font-semibold text-white">Usage History (7d)</h2>
              </div>
              <div className="p-4">
                {history.length === 0 ? (
                  <p className="text-center text-white/50 py-8">No Kimi API usage logged yet</p>
                ) : (
                  <div className="space-y-2">
                    {history.map((record: KimiUsageRecord) => (
                      <div key={record.id} className="flex items-center gap-3 p-3 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] transition-colors">
                        <div className="p-1.5 rounded-md bg-rose-500/15">
                          <Zap className="w-3.5 h-3.5 text-rose-400" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-medium text-white">{record.model}</span>
                            <span className="text-xs text-white/40">{formatRelativeTime(record.timestamp)}</span>
                          </div>
                          <div className="flex items-center gap-3 text-xs text-white/50 mt-0.5">
                            <span>In: {formatTokens(record.input_tokens)}</span>
                            <span>Out: {formatTokens(record.output_tokens)}</span>
                            <span>Total: {formatTokens(record.input_tokens + record.output_tokens)}</span>
                            {record.conversation_id && (
                              <span className="text-white/30 truncate max-w-[120px]">{record.conversation_id}</span>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </GlassPanel>
          </motion.div>

          {/* Embedded Console */}
          <motion.div variants={item}>
            <GlassPanel padding="none">
              <div className="p-4 border-b border-white/[0.06]">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-semibold text-white">Kimi Console</h2>
                  <p className="text-xs text-white/30">Requires being logged into kimi.com</p>
                </div>
              </div>
              <div className="p-2">
                <iframe
                  src="https://www.kimi.com/code/console"
                  title="Kimi Console"
                  className="w-full rounded-lg border border-white/[0.06]"
                  style={{ height: '600px' }}
                  sandbox="allow-same-origin allow-scripts allow-forms allow-popups"
                />
              </div>
            </GlassPanel>
          </motion.div>
        </motion.div>
      </div>
    </div>
  );
}
