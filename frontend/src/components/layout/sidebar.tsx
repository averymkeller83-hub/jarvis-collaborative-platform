import { NavLink } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  LayoutDashboard,
  FolderKanban,
  Bot,
  MessageSquare,
  AudioLines,
  FlaskConical,
  Sparkles,
  Network,
  Activity,
  Terminal,
  Wand2,
  Settings,
  Plus
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useMobileSidebar } from './layout';

const navItems = [
  { path: '/', icon: LayoutDashboard, label: 'Dashboard' },
  { path: '/projects', icon: FolderKanban, label: 'Projects' },
  { path: '/agents', icon: Bot, label: 'Agents' },
  { path: '/chat', icon: MessageSquare, label: 'Chat' },
  { path: '/voice', icon: AudioLines, label: 'Voice' },
  { path: '/research', icon: FlaskConical, label: 'Research' },
  { path: '/kimi', icon: Sparkles, label: 'Kimi' },
  { path: '/swarm', icon: Network, label: 'Swarm' },
  { path: '/maestro', icon: Wand2, label: 'Maestro' },
  { path: '/activity', icon: Activity, label: 'Activity' },
  { path: '/commands', icon: Terminal, label: 'Commands' },
];

const systemItems = [
  { path: '/settings', icon: Settings, label: 'Settings' },
];

function SidebarContent({ onNavClick }: { onNavClick?: () => void }) {
  return (
    <>
      {/* Header */}
      <div className="h-14 flex items-center px-4 border-b border-white/[0.06]">
        <div className="flex items-center gap-3">
          <div className="w-7 h-7 rounded-lg bg-blue-500/20 flex items-center justify-center">
            <span className="text-blue-400 font-semibold text-xs">J</span>
          </div>
          <span className="font-semibold text-white/90 text-[15px]">Jarvis</span>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 py-4 px-3 overflow-y-auto">
        <div className="mb-6">
          <p className="px-3 text-[11px] font-semibold text-white/25 uppercase tracking-wider mb-2">
            Workspace
          </p>
          <ul className="space-y-0.5">
            {navItems.map((item) => (
              <li key={item.path}>
                <NavLink
                  to={item.path}
                  onClick={onNavClick}
                  className={({ isActive }) =>
                    cn(
                      "flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors duration-150",
                      isActive
                        ? "bg-white/[0.08] text-white"
                        : "text-white/50 hover:bg-white/[0.05] hover:text-white/80"
                    )
                  }
                >
                  <item.icon className="w-[18px] h-[18px]" />
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <p className="px-3 text-[11px] font-semibold text-white/25 uppercase tracking-wider mb-2">
            System
          </p>
          <ul className="space-y-0.5">
            {systemItems.map((item) => (
              <li key={item.path}>
                <NavLink
                  to={item.path}
                  onClick={onNavClick}
                  className={({ isActive }) =>
                    cn(
                      "flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors duration-150",
                      isActive
                        ? "bg-white/[0.08] text-white"
                        : "text-white/50 hover:bg-white/[0.05] hover:text-white/80"
                    )
                  }
                >
                  <item.icon className="w-[18px] h-[18px]" />
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      </nav>

      {/* New Project Button */}
      <div className="p-3 border-t border-white/[0.06]">
        <button className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-blue-500 hover:bg-blue-600 text-white rounded-lg text-sm font-medium transition-colors duration-150">
          <Plus className="w-4 h-4" />
          New Project
        </button>
      </div>
    </>
  );
}

export function Sidebar() {
  const { isOpen, close } = useMobileSidebar();

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden md:flex w-[240px] h-full flex-col bg-[#111113] border-r border-white/[0.06]">
        <SidebarContent />
      </aside>

      {/* Mobile overlay sidebar */}
      <AnimatePresence>
        {isOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              onClick={close}
              className="fixed inset-0 bg-black/60 z-40 md:hidden"
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', damping: 30, stiffness: 350 }}
              className="fixed inset-y-0 left-0 w-[240px] flex flex-col bg-[#111113] border-r border-white/[0.06] z-50 md:hidden"
            >
              <SidebarContent onNavClick={close} />
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
