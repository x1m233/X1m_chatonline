export type Presence = 'online' | 'away' | 'dnd' | 'offline';
export type ThemeId = 'aurora' | 'midnight' | 'sakura' | 'moss' | 'neon' | 'clay';
export type Density = 'comfortable' | 'compact';
export type ConversationType = 'channel' | 'dm';
export type MemberRole = 'owner' | 'admin' | 'member';
export type MessageKind = 'text' | 'image' | 'file' | 'system';

export interface UserPublic {
  id: string;
  username: string;
  displayName: string;
  avatarEmoji: string;
  avatarColor: string;
  bio: string;
  statusText: string;
  presence: Presence;
  lastSeenAt: number;
  isGuest: boolean;
}

export interface UserMe extends UserPublic {
  theme: ThemeId;
  density: Density;
  notificationsEnabled: boolean;
  soundEnabled: boolean;
  createdAt: number;
}

export interface ConversationMember extends UserPublic {
  role: MemberRole;
  joinedAt: number;
  lastReadAt: number;
}

export interface Attachment {
  id: string;
  originalName: string;
  mimeType: string;
  size: number;
  kind: 'image' | 'file';
  url: string;
  createdAt: number;
}

export interface ReactionSummary {
  emoji: string;
  count: number;
  userIds: string[];
}

export interface ReplyPreview {
  id: string;
  senderName: string;
  snippet: string;
  kind: MessageKind;
  recalled: boolean;
}

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  sender: UserPublic;
  kind: MessageKind;
  content: string;
  attachment: Attachment | null;
  replyTo: ReplyPreview | null;
  reactions: ReactionSummary[];
  createdAt: number;
  editedAt: number | null;
  recalledAt: number | null;
  clientNonce: string | null;
}

export interface LocalMessage extends Message {
  localStatus?: 'sending' | 'queued' | 'failed';
  localError?: string;
}

export interface ConversationSummary {
  id: string;
  type: ConversationType;
  name: string;
  slug: string | null;
  description: string;
  emoji: string;
  accent: string;
  isPrivate: boolean;
  createdBy: string | null;
  createdAt: number;
  role: MemberRole;
  memberCount: number;
  members: ConversationMember[];
  lastReadAt: number;
  lastMessage: Message | null;
  unreadCount: number;
  peer: UserPublic | null;
}

export interface DiscoverableChannel {
  id: string;
  name: string;
  description: string;
  emoji: string;
  accent: string;
  memberCount: number;
  createdAt: number;
  ownerName: string;
}

export interface BootstrapData {
  user: UserMe;
  conversations: ConversationSummary[];
  users: UserPublic[];
  discoverable: DiscoverableChannel[];
  serverTime: number;
}

export interface MessagesPage {
  messages: Message[];
  hasMore: boolean;
  nextCursor: string | null;
}

export interface SearchResult {
  message: Message;
  conversationId: string;
  conversationName: string;
  conversationEmoji: string;
  conversationType: ConversationType;
}

export interface AckError {
  code: string;
  message: string;
}

export type AckResponse<T> = { ok: true; data: T } | { ok: false; error: AckError };

export interface SendMessageInput {
  conversationId: string;
  content: string;
  attachmentId?: string | null;
  replyToId?: string | null;
  clientNonce: string;
}

export interface EditMessageInput {
  messageId: string;
  content: string;
}

export interface RecallMessageInput {
  messageId: string;
}

export interface ReactionToggleInput {
  messageId: string;
  emoji: string;
}

export interface ReadConversationInput {
  conversationId: string;
}

export interface TypingInput {
  conversationId: string;
}

export interface TypingUpdate {
  conversationId: string;
  userId: string;
  displayName: string;
  typing: boolean;
}

export interface ReadUpdate {
  conversationId: string;
  userId: string;
  lastReadAt: number;
}

export interface PresenceSetInput {
  presence: 'online' | 'away' | 'dnd';
}

export interface CreateDmPayload {
  type: 'dm';
  userId: string;
}

export interface CreateChannelPayload {
  type: 'channel';
  name: string;
  description: string;
  emoji: string;
  accent: string;
  isPrivate: boolean;
  memberIds: string[];
}

export type CreateConversationPayload = CreateDmPayload | CreateChannelPayload;

export interface UpdateChannelPayload {
  name?: string;
  description?: string;
  emoji?: string;
  accent?: string;
}

export interface UpdateMePayload {
  displayName?: string;
  avatarEmoji?: string;
  avatarColor?: string;
  bio?: string;
  statusText?: string;
  theme?: ThemeId;
  density?: Density;
  notificationsEnabled?: boolean;
  soundEnabled?: boolean;
  presence?: 'online' | 'away' | 'dnd';
}
