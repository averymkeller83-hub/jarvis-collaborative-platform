import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface GlassCardProps {
  children?: ReactNode;
  className?: string;
  header?: ReactNode;
  footer?: ReactNode;
  hover?: boolean;
  clickable?: boolean;
  onClick?: () => void;
}

export function GlassCard({
  children,
  className,
  header,
  footer,
  hover = false,
  clickable = false,
  onClick,
}: GlassCardProps) {
  return (
    <div
      onClick={onClick}
      className={cn(
        'relative flex flex-col bg-white/[0.04] border border-white/[0.08] rounded-xl overflow-hidden transition-colors duration-150',
        hover && 'hover:bg-white/[0.07] hover:border-white/[0.12]',
        clickable && 'cursor-pointer',
        className
      )}
    >
      {header && (
        <div className="px-5 pt-4">{header}</div>
      )}
      <div className="flex-1 p-5">{children}</div>
      {footer && (
        <div className="px-5 pb-4 border-t border-white/[0.06]">{footer}</div>
      )}
    </div>
  );
}
