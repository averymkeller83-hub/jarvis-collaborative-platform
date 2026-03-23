import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface GlassPanelProps {
  children: ReactNode;
  className?: string;
  variant?: 'default' | 'deep' | 'subtle';
  blur?: number;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  radius?: 'none' | 'sm' | 'md' | 'lg' | 'xl';
  border?: boolean;
  highlight?: boolean;
}

export function GlassPanel({
  children,
  className,
  variant = 'default',
  padding = 'md',
  radius = 'lg',
  border = true,
  highlight = false,
}: GlassPanelProps) {
  const variants = {
    default: 'backdrop-blur-[20px] saturate-[180%] bg-white/[0.08]',
    deep: 'backdrop-blur-[40px] saturate-[150%] bg-black/40',
    subtle: 'backdrop-blur-[10px] saturate-[120%] bg-white/[0.04]',
  };

  const paddings = {
    none: '',
    sm: 'p-3',
    md: 'p-4',
    lg: 'p-6',
  };

  const radii = {
    none: '',
    sm: 'rounded-lg',
    md: 'rounded-xl',
    lg: 'rounded-2xl',
    xl: 'rounded-3xl',
  };

  return (
    <div
      className={cn(
        variants[variant],
        paddings[padding],
        radii[radius],
        border && 'border border-white/[0.12]',
        highlight && 'before:absolute before:inset-0 before:rounded-inherit before:p-[1px] before:bg-gradient-to-b before:from-white/[0.15] before:to-transparent before:pointer-events-none',
        className
      )}
    >
      {children}
    </div>
  );
}
