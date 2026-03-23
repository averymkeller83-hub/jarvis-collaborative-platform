import type { TelegramDialog } from '@/types/telegram';
import { cn } from '@/lib/utils';
import { Users, Megaphone, Bot } from 'lucide-react';

function formatDialogTime(unix: number): string {
  if (!unix) return '';
  const d = new Date(unix * 1000);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const msgDate = new Date(d.getFullYear(), d.getMonth(), d.getDate());

  if (msgDate.getTime() === today.getTime()) {
    return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  }
  const yesterday = new Date(today.getTime() - 86400000);
  if (msgDate.getTime() === yesterday.getTime()) return 'Yesterday';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

interface TelegramDialogItemProps {
  dialog: TelegramDialog;
  isActive: boolean;
  onClick: () => void;
}

export function TelegramDialogItem({ dialog, isActive, onClick }: TelegramDialogItemProps) {
  const isGroup = dialog.type === 'group' || dialog.type === 'supergroup';
  const isChannel = dialog.type === 'channel';
  const isBot = dialog.type === 'bot';

  const initials = dialog.name
    .split(' ')
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  return (
    <button
      onClick={onClick}
      className={cn(
        'w-full text-left flex items-center gap-3 px-3 py-2.5 rounded-lg transition-all',
        isActive
          ? 'bg-sky-500/20 border border-sky-500/30'
          : 'hover:bg-white/[0.06] border border-transparent'
      )}
    >
      {/* Avatar */}
      <div className={cn(
        'w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 text-xs font-semibold',
        isActive
          ? 'bg-sky-500/30 text-sky-300 border border-sky-500/40'
          : 'bg-white/[0.08] text-white/60 border border-white/[0.12]'
      )}>
        {isGroup ? <Users className="w-4 h-4" /> :
         isChannel ? <Megaphone className="w-4 h-4" /> :
         isBot ? <Bot className="w-4 h-4" /> :
         initials}
      </div>

      {/* Content */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <span className={cn(
            'text-sm font-medium truncate',
            isActive ? 'text-white' : 'text-white/80'
          )}>
            {dialog.name}
          </span>
          <span className="text-[11px] text-white/30 flex-shrink-0">
            {formatDialogTime(dialog.lastMessageDate)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 mt-0.5">
          <p className="text-xs text-white/40 truncate">
            {dialog.isOutgoing && <span className="text-white/30">You: </span>}
            {dialog.lastMessage || 'No messages'}
          </p>
          {dialog.unreadCount > 0 && (
            <span className="flex-shrink-0 min-w-[20px] h-5 flex items-center justify-center rounded-full bg-sky-500 text-white text-[11px] font-semibold px-1.5">
              {dialog.unreadCount > 99 ? '99+' : dialog.unreadCount}
            </span>
          )}
        </div>
      </div>
    </button>
  );
}
