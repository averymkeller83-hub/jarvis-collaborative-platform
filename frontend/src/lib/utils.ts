// Utility functions
import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDate(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function formatRelativeTime(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  const now = new Date();
  const diff = now.getTime() - d.getTime();

  const seconds = Math.floor(diff / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (seconds < 60) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  if (hours < 24) return `${hours}h ago`;
  if (days < 7) return `${days}d ago`;

  return formatDate(d);
}

export function getStatusColor(status: string): string {
  const colors: Record<string, string> = {
    idle: '#FFD60A',
    working: '#30D158',
    blocked: '#FF453A',
    complete: '#007AFF',
    spawning: '#FF9F0A',
    error: '#FF453A',
    terminated: '#8E8E93',
    stale: '#8E8E93',
    active: '#30D158',
    pending: '#FF9F0A',
  };
  return colors[status] || '#8E8E93';
}

export function getStatusGlow(status: string): string {
  const glows: Record<string, string> = {
    idle: 'rgba(142, 142, 147, 0.3)',
    working: 'rgba(48, 209, 88, 0.4)',
    blocked: 'rgba(255, 69, 58, 0.4)',
    complete: 'rgba(0, 122, 255, 0.4)',
    spawning: 'rgba(255, 159, 10, 0.4)',
    error: 'rgba(255, 69, 58, 0.4)',
    stale: 'rgba(142, 142, 147, 0.3)',
    active: 'rgba(48, 209, 88, 0.4)',
    pending: 'rgba(255, 159, 10, 0.4)',
  };
  return glows[status] || 'rgba(142, 142, 147, 0.3)';
}

export function truncate(str: string, length: number): string {
  if (str.length <= length) return str;
  return str.slice(0, length) + '...';
}

export function generateAvatarSeed(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    const char = name.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  return Math.abs(hash).toString(36);
}
