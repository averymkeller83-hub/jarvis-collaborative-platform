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
        'relative flex flex-col bg-white/[0.06] border border-white/[0.1] rounded-2xl overflow-hidden transition-all duration-250',
        hover && 'hover:-translate-y-1 hover:shadow-xl hover:bg-white/[0.08]',
        clickable && 'cursor-pointer active:scale-[0.98]',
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
