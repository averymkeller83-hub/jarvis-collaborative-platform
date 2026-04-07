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
    primary: 'bg-blue-500 hover:bg-blue-600 border-blue-500/40 text-white',
    secondary: 'bg-white/[0.08] hover:bg-white/[0.12] border-white/[0.12] text-white/90',
    ghost: 'bg-transparent hover:bg-white/[0.06] border-transparent text-white/65 hover:text-white/90',
    destructive: 'bg-red-500/80 hover:bg-red-500 border-red-500/40 text-white',
  };

  const sizes = {
    sm: 'px-3 py-1.5 text-sm',
    md: 'px-4 py-2 text-[15px]',
    lg: 'px-6 py-2.5 text-base',
  };

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || loading}
      className={cn(
        'relative inline-flex items-center justify-center gap-2 font-medium rounded-lg border transition-colors duration-150',
        variants[variant],
        sizes[size],
        (disabled || loading) && 'opacity-40 cursor-not-allowed pointer-events-none',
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
