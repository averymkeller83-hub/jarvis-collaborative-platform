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
}: GlassPanelProps) {
  const variants = {
    default: 'bg-white/[0.04]',
    deep: 'bg-[#111113]/90 backdrop-blur-[16px]',
    subtle: 'bg-white/[0.02]',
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
    lg: 'rounded-xl',
    xl: 'rounded-2xl',
  };

  return (
    <div
      className={cn(
        variants[variant],
        paddings[padding],
        radii[radius],
        border && 'border border-white/[0.08]',
        className
      )}
    >
      {children}
    </div>
  );
}
