import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getMaestroStatus,
  getMaestroSessions,
  getMaestroStats,
  getMaestroSessionDetail,
  getMaestroSessionHistory,
  sendMaestroCommand,
  interruptMaestroSession,
} from '@/lib/maestro-api';

export function useMaestroStatus() {
  return useQuery({
    queryKey: ['maestro', 'status'],
    queryFn: getMaestroStatus,
    refetchInterval: 10_000,
  });
}

export function useMaestroSessions() {
  return useQuery({
    queryKey: ['maestro', 'sessions'],
    queryFn: getMaestroSessions,
    refetchInterval: 5_000,
  });
}

export function useMaestroStats() {
  return useQuery({
    queryKey: ['maestro', 'stats'],
    queryFn: getMaestroStats,
    refetchInterval: 30_000,
  });
}

export function useMaestroSessionDetail(sessionId: string | null) {
  return useQuery({
    queryKey: ['maestro', 'session', sessionId],
    queryFn: () => getMaestroSessionDetail(sessionId!),
    refetchInterval: 3_000,
    enabled: !!sessionId,
  });
}

export function useMaestroSessionHistory(sessionId: string | null) {
  return useQuery({
    queryKey: ['maestro', 'session-history', sessionId],
    queryFn: () => getMaestroSessionHistory(sessionId!),
    refetchInterval: 10_000,
    enabled: !!sessionId,
  });
}

export function useSendMaestroCommand() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ sessionId, command }: { sessionId: string; command: string }) =>
      sendMaestroCommand(sessionId, command),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['maestro', 'session', variables.sessionId] });
    },
  });
}

export function useInterruptMaestroSession() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (sessionId: string) => interruptMaestroSession(sessionId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['maestro', 'sessions'] });
    },
  });
}
