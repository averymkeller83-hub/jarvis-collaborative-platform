import type { TelegramChatMessage } from '@/types/telegram';
import { cn } from '@/lib/utils';

function formatTime(unix: number): string {
  const d = new Date(unix * 1000);
  return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
}

interface TelegramMessageBubbleProps {
  message: TelegramChatMessage;
  showAvatar: boolean;
  showSenderName?: boolean;
}

export function TelegramMessageBubble({ message, showAvatar, showSenderName }: TelegramMessageBubbleProps) {
  // Service messages (user joined, pinned message, etc.)
  if (message.isService) {
    return (
      <div className="flex justify-center py-1.5">
        <span className="text-[11px] text-white/30 bg-white/[0.04] px-3 py-1 rounded-full">
          {message.text || 'Service message'}
        </span>
      </div>
    );
  }

  const isOut = message.isOutgoing;

  return (
    <div className={cn(
      'flex items-start gap-2 md:gap-3 group',
      isOut && 'flex-row-reverse',
      !showAvatar && (isOut ? 'pr-10 md:pr-11' : 'pl-10 md:pl-11')
    )}>
      {showAvatar && (
        <div className={cn(
          'w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 text-xs font-semibold',
          isOut
            ? 'bg-sky-500/20 border border-sky-500/30 text-sky-400'
            : 'bg-white/[0.08] border border-white/[0.12] text-white/60'
        )}>
          {(message.senderName || '?')[0].toUpperCase()}
        </div>
      )}

      <div className="max-w-[85%] md:max-w-[75%]">
        {showAvatar && (
          <div className={cn('flex items-center gap-2 mb-1', isOut && 'flex-row-reverse')}>
            {showSenderName && (
              <span className={cn('text-xs font-medium', isOut ? 'text-sky-400' : 'text-white/60')}>
                {message.senderName || 'Unknown'}
              </span>
            )}
            <span className="text-xs text-white/30 opacity-0 group-hover:opacity-100 transition-opacity">
              {formatTime(message.date)}
            </span>
          </div>
        )}
        <div className={cn(
          'rounded-2xl px-3 md:px-4 py-2.5 text-sm leading-relaxed',
          isOut
            ? 'bg-sky-500/90 text-white rounded-br-md'
            : 'backdrop-blur-[20px] bg-white/[0.08] border border-white/[0.12] text-white/90 rounded-bl-md'
        )}>
          {message.mediaLabel && !message.text.replace(message.mediaLabel, '').trim() ? (
            <span className="italic text-white/60">{message.mediaLabel}</span>
          ) : (
            <p className="whitespace-pre-wrap">{message.text}</p>
          )}
        </div>
      </div>
    </div>
  );
}
