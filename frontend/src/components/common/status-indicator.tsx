import { cn, getStatusColor, getStatusGlow } from '@/lib/utils';

interface StatusIndicatorProps {
  status: string;
  size?: 'sm' | 'md' | 'lg';
  pulse?: boolean;
  showLabel?: boolean;
  className?: string;
}

export function StatusIndicator({
  status,
  size = 'md',
  pulse = false,
  showLabel = false,
  className,
}: StatusIndicatorProps) {
  const sizes = {
    sm: 'w-2 h-2',
    md: 'w-2.5 h-2.5',
    lg: 'w-3 h-3',
  };

  const color = getStatusColor(status);
  const glow = getStatusGlow(status);

  return (
    <div className={cn('flex items-center gap-2', className)}>
      <span
        className={cn(
          'rounded-full',
          sizes[size],
          pulse && 'animate-pulse-glow'
        )}
        style={{
          backgroundColor: color,
          boxShadow: pulse ? `0 0 12px ${glow}` : 'none',
        }}
      />
      {showLabel && (
        <span className="text-sm text-white/70 capitalize">{status}</span>
      )}
    </div>
  );
}
