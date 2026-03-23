import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface MainContentProps {
  children: ReactNode;
  className?: string;
}

export function MainContent({ children, className }: MainContentProps) {
  return (
    <div className={cn("flex-1 flex flex-col min-w-0 min-h-0 bg-black", className)}>
      {children}
    </div>
  );
}
