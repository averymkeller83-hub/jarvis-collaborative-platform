import { Search, User, Menu } from 'lucide-react';
import { useMobileSidebar } from './layout';
import { NotificationPanel } from './NotificationPanel';

export function Header() {
  const { toggle } = useMobileSidebar();

  return (
    <header className="h-14 flex-shrink-0 flex items-center justify-between px-4 border-b border-white/[0.06] glass">
      <div className="flex items-center gap-3 flex-1">
        {/* Hamburger — mobile only */}
        <button
          onClick={toggle}
          className="md:hidden p-2 -ml-2 text-white/60 hover:text-white hover:bg-white/[0.08] rounded-lg transition-all"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="relative w-full md:w-64">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/40" />
          <input
            type="text"
            placeholder="Search..."
            className="w-full pl-10 pr-4 py-1.5 bg-white/[0.06] border border-white/[0.1] rounded-lg text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-blue-500/50 focus:bg-white/[0.1] transition-all"
          />
        </div>
      </div>

      <div className="flex items-center gap-3">
        <NotificationPanel />
        <button className="p-2 text-white/60 hover:text-white hover:bg-white/[0.08] rounded-lg transition-all">
          <User className="w-5 h-5" />
        </button>
      </div>
    </header>
  );
}
