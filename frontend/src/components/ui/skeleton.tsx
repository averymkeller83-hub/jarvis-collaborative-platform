import { cn } from '@/lib/utils';

/**
 * Base skeleton element with pulse animation.
 * Matches the glass-morphism design system.
 */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'bg-white/[0.06] animate-pulse rounded-xl',
        className,
      )}
    />
  );
}

/**
 * Card-shaped skeleton matching GlassCard dimensions.
 * Use as a placeholder while card content is loading.
 */
export function SkeletonCard({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'h-40 bg-white/[0.06] animate-pulse rounded-2xl border border-white/[0.1]',
        className,
      )}
    />
  );
}

/**
 * Multi-line text skeleton with staggered widths.
 * Default: 3 lines at 100%, 80%, 60% width.
 */
export function SkeletonText({
  lines = 3,
  className,
}: {
  lines?: number;
  className?: string;
}) {
  const widths = ['100%', '80%', '60%', '90%', '70%', '50%'];

  return (
    <div className={cn('space-y-2', className)}>
      {Array.from({ length: lines }).map((_, i) => (
        <div
          key={i}
          className="h-3 bg-white/[0.06] animate-pulse rounded-xl"
          style={{ width: widths[i % widths.length] }}
        />
      ))}
    </div>
  );
}
