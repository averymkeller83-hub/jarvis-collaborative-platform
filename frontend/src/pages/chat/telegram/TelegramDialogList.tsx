import type { TelegramDialog, ConnectionStatus } from '@/types/telegram';
import { SearchInput, StatusIndicator, LoadingSpinner } from '@/components/common';
import { TelegramDialogItem } from './TelegramDialogItem';

interface TelegramDialogListProps {
  dialogs: TelegramDialog[];
  activeDialogId: string | null;
  connectionStatus: ConnectionStatus;
  isLoading: boolean;
  error: string | null;
  searchFilter: string;
  onSearchChange: (q: string) => void;
  onSelectDialog: (dialog: TelegramDialog) => void;
}

export function TelegramDialogList({
  dialogs,
  activeDialogId,
  connectionStatus,
  isLoading,
  error,
  searchFilter,
  onSearchChange,
  onSelectDialog,
}: TelegramDialogListProps) {
  return (
    <>
      {/* Connection status + search (sticky at top via parent layout) */}
      <div className="px-3 pt-2 pb-1">
        <div className="flex items-center gap-2 mb-2">
          <StatusIndicator
            status={
              connectionStatus === 'connected' ? 'working' :
              connectionStatus === 'connecting' ? 'spawning' : 'blocked'
            }
            pulse={connectionStatus === 'connected'}
            size="sm"
          />
          <span className="text-sm text-white/70">
            {connectionStatus === 'connected' && 'Connected'}
            {connectionStatus === 'connecting' && 'Connecting...'}
            {connectionStatus === 'disconnected' && 'Disconnected'}
          </span>
        </div>
        <SearchInput
          value={searchFilter}
          onChange={onSearchChange}
          placeholder="Search chats..."
        />
      </div>

      {/* Error display */}
      {error && (
        <div className="mx-3 mb-2 px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/20 text-xs text-red-400">
          {error}
        </div>
      )}

      {/* Dialog items (rendered flat — parent handles scrolling) */}
      {isLoading ? (
        <div className="flex justify-center py-8">
          <LoadingSpinner size="sm" />
        </div>
      ) : dialogs.length === 0 ? (
        <p className="text-center text-white/40 text-sm py-8">
          {searchFilter ? 'No matching chats' : connectionStatus === 'connecting' ? 'Connecting...' : 'No conversations yet'}
        </p>
      ) : (
        dialogs.map((dialog) => (
          <TelegramDialogItem
            key={dialog.id}
            dialog={dialog}
            isActive={dialog.id === activeDialogId}
            onClick={() => onSelectDialog(dialog)}
          />
        ))
      )}
    </>
  );
}
