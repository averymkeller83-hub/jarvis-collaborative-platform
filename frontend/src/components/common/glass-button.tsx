import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface GlassButtonProps {
  children: ReactNode;
  className?: string;
  variant?: 'primary' | 'secondary' | 'ghost' | 'destructive';
  size?: 'sm' | 'md' | 'lg';
  disabled?: boolean;
  loading?: boolean;
  onClick?: () => void;
  type?: 'button' | 'submit' | 'reset';
}

export function GlassButton({
  children,
  className,
  variant = 'secondary',
  size = 'md',
  disabled = false,
  loading = false,
  onClick,
  type = 'button',
}: GlassButtonProps) {
  const variants = {
    primary: 'bg-blue-500/90 hover:bg-blue-500 border-blue-500/50 text-white shadow-lg shadow-blue-500/25',
    secondary: 'bg-white/[0.1] hover:bg-white/[0.15] border-white/[0.15] text-white/95',
    ghost: 'bg-transparent hover:bg-white/[0.08] border-transparent text-white/70 hover:text-white',
    destructive: 'bg-red-500/90 hover:bg-red-500 border-red-500/50 text-white',
  };

  const sizes = {
    sm: 'px-3 py-1.5 text-sm',
    md: 'px-4 py-2 text-[15px]',
    lg: 'px-6 py-3 text-base',
  };

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || loading}
      className={cn(
        'relative inline-flex items-center justify-center gap-2 font-medium rounded-lg border transition-all duration-200',
        'hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.96]',
        variants[variant],
        sizes[size],
        (disabled || loading) && 'opacity-50 cursor-not-allowed pointer-events-none',
        className
      )}
    >
      {loading && (
        <span className="absolute w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
      )}
      <span className={cn(loading && 'opacity-0')}>{children}</span>
    </button>
  );
}
