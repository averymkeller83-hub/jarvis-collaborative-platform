// ─── Telegram Types (GramJS Client-Side) ────────────────────────────

export type DialogType = 'user' | 'group' | 'supergroup' | 'channel' | 'bot';

export interface TelegramDialog {
  id: string;
  name: string;
  type: DialogType;
  lastMessage: string;
  lastMessageDate: number; // unix timestamp (seconds)
  unreadCount: number;
  isOutgoing: boolean;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  entity: any; // GramJS entity (User | Chat | Channel)
}

export interface TelegramChatMessage {
  id: number;
  senderId: string;
  senderName: string;
  isOutgoing: boolean;
  text: string;
  date: number; // unix timestamp (seconds)
  isService: boolean;
  /** Media placeholder like [Photo], [Video], etc. */
  mediaLabel?: string;
}

export interface TelegramNewMessageUpdate {
  peerId: string;
  message: TelegramChatMessage;
}

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected';
