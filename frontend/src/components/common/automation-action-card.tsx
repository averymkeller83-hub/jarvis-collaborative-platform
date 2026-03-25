import { motion } from 'framer-motion';
import {
  Monitor, Terminal, Keyboard, Mouse, FolderOpen, FileText,
  Camera, AppWindow, CheckCircle2, XCircle, Loader2, AlertTriangle,
  type LucideIcon,
} from 'lucide-react';
import type { AutomationEvent } from '@/lib/use-claude-bridge';

const ACTION_ICONS: Record<string, LucideIcon> = {
  launchApp: AppWindow,
  runTerminalCommand: Terminal,
  typeText: Keyboard,
  pressKey: Keyboard,
  clickAt: Mouse,
  moveFile: FolderOpen,
  listFiles: FolderOpen,
  readFile: FileText,
  writeFile: FileText,
  getActiveApp: Monitor,
  getWindowList: AppWindow,
  focusWindow: AppWindow,
  takeScreenshot: Camera,
};

const STATUS_CONFIG = {
  pending: { color: 'text-white/40', bg: 'bg-white/[0.06]', label: 'Pending' },
  executing: { color: 'text-blue-400', bg: 'bg-blue-500/10', label: 'Executing' },
  done: { color: 'text-emerald-400', bg: 'bg-emerald-500/10', label: 'Done' },
  failed: { color: 'text-red-400', bg: 'bg-red-500/10', label: 'Failed' },
  confirmation_required: { color: 'text-amber-400', bg: 'bg-amber-500/10', label: 'Needs Approval' },
} as const;

function describeAction(action: string, params: Record<string, unknown>): string {
  switch (action) {
    case 'launchApp': return `Open ${params.appName || 'app'}`;
    case 'runTerminalCommand': return `Run: ${String(params.command || '').slice(0, 60)}`;
    case 'typeText': return `Type: "${String(params.text || '').slice(0, 40)}"`;
    case 'pressKey': {
      const mods = (params.modifiers as string[] || []).join('+');
      return `Press ${mods ? mods + '+' : ''}${params.key}`;
    }
    case 'clickAt': return `Click at (${params.x}, ${params.y})`;
    case 'moveFile': return `Move file to ${params.destination || '...'}`;
    case 'listFiles': return `List ${params.directory || '...'}`;
    case 'readFile': return `Read ${params.path || '...'}`;
    case 'writeFile': return `Write ${params.path || '...'}`;
    case 'getActiveApp': return 'Get active application';
    case 'getWindowList': return 'List open windows';
    case 'focusWindow': return `Focus ${params.appName || 'window'}`;
    case 'takeScreenshot': return params.region ? 'Capture region' : 'Take screenshot';
    default: return action;
  }
}

interface AutomationActionCardProps {
  event: AutomationEvent;
  compact?: boolean;
  /** If provided, show inline screenshot for takeScreenshot results */
  screenshotUrl?: string;
}

export function AutomationActionCard({ event, compact = false, screenshotUrl }: AutomationActionCardProps) {
  const Icon = ACTION_ICONS[event.action] || Monitor;
  const config = STATUS_CONFIG[event.status];
  const description = describeAction(event.action, event.params);

  if (compact) {
    return (
      <div className={`flex items-center gap-2 px-3 py-2 rounded-lg ${config.bg} border border-white/[0.06]`}>
        <Icon className={`w-3.5 h-3.5 ${config.color} flex-shrink-0`} />
        <span className="text-xs text-white/70 truncate flex-1">{description}</span>
        {event.status === 'executing' && <Loader2 className="w-3 h-3 text-blue-400 animate-spin flex-shrink-0" />}
        {event.status === 'done' && <CheckCircle2 className="w-3 h-3 text-emerald-400 flex-shrink-0" />}
        {event.status === 'failed' && <XCircle className="w-3 h-3 text-red-400 flex-shrink-0" />}
        {event.status === 'confirmation_required' && <AlertTriangle className="w-3 h-3 text-amber-400 flex-shrink-0" />}
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className={`rounded-xl border border-white/[0.06] ${config.bg} p-3`}
    >
      <div className="flex items-start gap-3">
        <div className={`p-2 rounded-lg ${config.bg}`}>
          <Icon className={`w-4 h-4 ${config.color}`} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-white/85 truncate">{description}</p>
            <span className={`text-[10px] font-medium ${config.color} flex-shrink-0 ml-2`}>
              {config.label}
            </span>
          </div>
          {event.result?.error && (
            <p className="text-xs text-red-400/70 mt-1 truncate">{event.result.error}</p>
          )}
          {event.status === 'executing' && (
            <div className="mt-2 h-1 rounded-full bg-white/[0.06] overflow-hidden">
              <motion.div
                className="h-full bg-blue-500/40 rounded-full"
                initial={{ width: '0%' }}
                animate={{ width: '80%' }}
                transition={{ duration: 3, ease: 'easeOut' }}
              />
            </div>
          )}
        </div>
      </div>
      {screenshotUrl && event.action === 'takeScreenshot' && event.status === 'done' && (
        <div className="mt-3 rounded-lg overflow-hidden border border-white/[0.06]">
          <img src={screenshotUrl} alt="Screenshot" className="w-full max-h-48 object-contain bg-black/40" />
        </div>
      )}
    </motion.div>
  );
}
