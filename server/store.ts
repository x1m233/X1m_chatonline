import type { Db } from './db.ts';
import type {
  Attachment,
  BootstrapData,
  ConversationMember,
  ConversationSummary,
  ConversationType,
  DiscoverableChannel,
  MemberRole,
  Message,
  MessageKind,
  MessagesPage,
  ReactionSummary,
  ReplyPreview,
  SearchResult,
  UserMe,
  UserPublic,
} from '../shared/types.ts';

export interface UserRow {
  id: string;
  username: string;
  display_name: string;
  avatar_emoji: string;
  avatar_color: string;
  bio: string;
  status_text: string;
  presence: string;
  last_seen_at: number;
  is_guest: number;
}

export interface UserMeRow extends UserRow {
  theme: string;
  density: string;
  notifications_enabled: number;
  sound_enabled: number;
  created_at: number;
}

export interface ConversationRow {
  id: string;
  type: ConversationType;
  name: string;
  slug: string | null;
  description: string;
  emoji: string;
  accent: string;
  is_private: number;
  dm_key: string | null;
  created_by: string | null;
  created_at: number;
}

export interface AttachmentRow {
  id: string;
  owner_id: string;
  original_name: string;
  mime_type: string;
  size: number;
  storage_name: string;
  kind: 'image' | 'file';
  created_at: number;
}

export interface MessageRow {
  id: string;
  conversation_id: string;
  sender_id: string;
  kind: MessageKind;
  content: string;
  attachment_id: string | null;
  reply_to_id: string | null;
  client_nonce: string | null;
  created_at: number;
  edited_at: number | null;
  recalled_at: number | null;
}

const PUBLIC_USER_FIELDS =
  'id, username, display_name, avatar_emoji, avatar_color, bio, status_text, presence, last_seen_at, is_guest';

function mapUser(row: UserRow): UserPublic {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    avatarEmoji: row.avatar_emoji,
    avatarColor: row.avatar_color,
    bio: row.bio,
    statusText: row.status_text,
    presence: row.presence as UserPublic['presence'],
    lastSeenAt: row.last_seen_at,
    isGuest: Boolean(row.is_guest),
  };
}

function memberToPublic(member: ConversationMember): UserPublic {
  return {
    id: member.id,
    username: member.username,
    displayName: member.displayName,
    avatarEmoji: member.avatarEmoji,
    avatarColor: member.avatarColor,
    bio: member.bio,
    statusText: member.statusText,
    presence: member.presence,
    lastSeenAt: member.lastSeenAt,
    isGuest: member.isGuest,
  };
}

export function getUserPublic(db: Db, id: string): UserPublic | null {
  const row = db.prepare(`SELECT ${PUBLIC_USER_FIELDS} FROM users WHERE id = ?`).get(id) as UserRow | undefined;
  return row ? mapUser(row) : null;
}

export function getUserMe(db: Db, id: string): UserMe | null {
  const row = db
    .prepare(`SELECT ${PUBLIC_USER_FIELDS}, theme, density, notifications_enabled, sound_enabled, created_at FROM users WHERE id = ?`)
    .get(id) as UserMeRow | undefined;
  if (!row) return null;
  return {
    ...mapUser(row),
    theme: row.theme as UserMe['theme'],
    density: row.density as UserMe['density'],
    notificationsEnabled: Boolean(row.notifications_enabled),
    soundEnabled: Boolean(row.sound_enabled),
    createdAt: row.created_at,
  };
}

export function listUsers(db: Db): UserPublic[] {
  const rows = db
    .prepare(
      `SELECT ${PUBLIC_USER_FIELDS} FROM users
       ORDER BY CASE presence WHEN 'online' THEN 0 WHEN 'dnd' THEN 1 WHEN 'away' THEN 2 ELSE 3 END,
                display_name COLLATE NOCASE ASC`,
    )
    .all() as UserRow[];
  return rows.map(mapUser);
}

export function mapAttachment(row: AttachmentRow): Attachment {
  return {
    id: row.id,
    originalName: row.original_name,
    mimeType: row.mime_type,
    size: row.size,
    kind: row.kind,
    url: `/api/attachments/${row.id}`,
    createdAt: row.created_at,
  };
}

export function getAttachmentRow(db: Db, id: string): AttachmentRow | undefined {
  return db.prepare('SELECT * FROM attachments WHERE id = ?').get(id) as AttachmentRow | undefined;
}

export function messageSnippet(kind: MessageKind, content: string, recalled = false): string {
  if (recalled) return '消息已撤回';
  if (kind === 'image') return '[图片]';
  if (kind === 'file') return '[文件]';
  if (kind === 'system') return content;
  const singleLine = content.replace(/\s+/g, ' ').trim();
  return singleLine.length > 120 ? `${singleLine.slice(0, 119)}…` : singleLine;
}

function buildReplyPreview(db: Db, replyId: string | null): ReplyPreview | null {
  if (!replyId) return null;
  const row = db
    .prepare('SELECT id, sender_id, kind, content, recalled_at FROM messages WHERE id = ?')
    .get(replyId) as { id: string; sender_id: string; kind: MessageKind; content: string; recalled_at: number | null } | undefined;
  if (!row) return null;
  const sender = getUserPublic(db, row.sender_id);
  return {
    id: row.id,
    senderName: sender?.displayName ?? '未知用户',
    snippet: messageSnippet(row.kind, row.content, row.recalled_at !== null),
    kind: row.kind,
    recalled: row.recalled_at !== null,
  };
}

function buildReactions(db: Db, messageId: string): ReactionSummary[] {
  const rows = db
    .prepare('SELECT emoji, user_id FROM reactions WHERE message_id = ? ORDER BY created_at ASC, emoji ASC')
    .all(messageId) as { emoji: string; user_id: string }[];
  const grouped = new Map<string, string[]>();
  for (const row of rows) {
    const users = grouped.get(row.emoji);
    if (users) users.push(row.user_id);
    else grouped.set(row.emoji, [row.user_id]);
  }
  return Array.from(grouped.entries()).map(([emoji, userIds]) => ({ emoji, count: userIds.length, userIds }));
}

export function serializeMessage(db: Db, messageId: string): Message | null {
  const row = db.prepare('SELECT * FROM messages WHERE id = ?').get(messageId) as MessageRow | undefined;
  if (!row) return null;
  const sender = getUserPublic(db, row.sender_id);
  if (!sender) return null;
  const recalled = row.recalled_at !== null;
  let attachment: Attachment | null = null;
  if (row.attachment_id && !recalled) {
    const attachmentRow = getAttachmentRow(db, row.attachment_id);
    if (attachmentRow) attachment = mapAttachment(attachmentRow);
  }
  return {
    id: row.id,
    conversationId: row.conversation_id,
    senderId: row.sender_id,
    sender,
    kind: row.kind,
    content: recalled ? '' : row.content,
    attachment,
    replyTo: recalled ? null : buildReplyPreview(db, row.reply_to_id),
    reactions: recalled ? [] : buildReactions(db, row.id),
    createdAt: row.created_at,
    editedAt: row.edited_at,
    recalledAt: row.recalled_at,
    clientNonce: row.client_nonce,
  };
}

export function getConversationRow(db: Db, id: string): ConversationRow | undefined {
  return db.prepare('SELECT * FROM conversations WHERE id = ?').get(id) as ConversationRow | undefined;
}

export function getMembership(
  db: Db,
  conversationId: string,
  userId: string,
): { role: MemberRole; joined_at: number; last_read_at: number } | undefined {
  return db
    .prepare('SELECT role, joined_at, last_read_at FROM conversation_members WHERE conversation_id = ? AND user_id = ?')
    .get(conversationId, userId) as { role: MemberRole; joined_at: number; last_read_at: number } | undefined;
}

export function isConversationMember(db: Db, conversationId: string, userId: string): boolean {
  return Boolean(getMembership(db, conversationId, userId));
}

export function getConversationMemberIds(db: Db, conversationId: string): string[] {
  const rows = db
    .prepare('SELECT user_id FROM conversation_members WHERE conversation_id = ? ORDER BY joined_at ASC')
    .all(conversationId) as { user_id: string }[];
  return rows.map((row) => row.user_id);
}

export function getConversationMembers(db: Db, conversationId: string): ConversationMember[] {
  const rows = db
    .prepare(
      `SELECT u.id, u.username, u.display_name, u.avatar_emoji, u.avatar_color, u.bio, u.status_text,
              u.presence, u.last_seen_at, u.is_guest, cm.role, cm.joined_at, cm.last_read_at
       FROM conversation_members cm
       JOIN users u ON u.id = cm.user_id
       WHERE cm.conversation_id = ?
       ORDER BY CASE cm.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END,
                u.display_name COLLATE NOCASE ASC`,
    )
    .all(conversationId) as (UserRow & { role: MemberRole; joined_at: number; last_read_at: number })[];
  return rows.map((row) => ({
    ...mapUser(row),
    role: row.role,
    joinedAt: row.joined_at,
    lastReadAt: row.last_read_at,
  }));
}

export function getConversationSummary(db: Db, conversationId: string, userId: string): ConversationSummary | null {
  const row = db
    .prepare(
      `SELECT c.*, cm.role, cm.joined_at, cm.last_read_at
       FROM conversations c
       JOIN conversation_members cm ON cm.conversation_id = c.id
       WHERE c.id = ? AND cm.user_id = ?`,
    )
    .get(conversationId, userId) as
    | (ConversationRow & { role: MemberRole; joined_at: number; last_read_at: number })
    | undefined;
  if (!row) return null;

  const members = getConversationMembers(db, conversationId);
  const peer = row.type === 'dm' ? (members.find((member) => member.id !== userId) ?? null) : null;
  const last = db
    .prepare('SELECT id FROM messages WHERE conversation_id = ? ORDER BY created_at DESC, id DESC LIMIT 1')
    .get(conversationId) as { id: string } | undefined;
  const unread = db
    .prepare(
      `SELECT COUNT(*) AS count FROM messages
       WHERE conversation_id = ? AND created_at > ? AND sender_id != ? AND kind != 'system' AND recalled_at IS NULL`,
    )
    .get(conversationId, row.last_read_at, userId) as { count: number };

  const isDm = row.type === 'dm';
  return {
    id: row.id,
    type: row.type,
    name: isDm ? (peer?.displayName ?? '私信') : row.name,
    slug: row.slug,
    description: isDm ? (peer?.bio ?? '') : row.description,
    emoji: isDm ? (peer?.avatarEmoji ?? '💬') : row.emoji,
    accent: isDm ? (peer?.avatarColor ?? 'violet') : row.accent,
    isPrivate: Boolean(row.is_private),
    createdBy: row.created_by,
    createdAt: row.created_at,
    role: row.role,
    memberCount: members.length,
    members,
    lastReadAt: row.last_read_at,
    lastMessage: last ? serializeMessage(db, last.id) : null,
    unreadCount: unread.count,
    peer: peer ? memberToPublic(peer) : null,
  };
}

export function getConversationSummaries(db: Db, userId: string): ConversationSummary[] {
  const rows = db
    .prepare(
      `SELECT c.id FROM conversations c
       JOIN conversation_members cm ON cm.conversation_id = c.id
       WHERE cm.user_id = ? ORDER BY c.created_at ASC`,
    )
    .all(userId) as { id: string }[];
  return rows
    .map((row) => getConversationSummary(db, row.id, userId))
    .filter((item): item is ConversationSummary => item !== null);
}

export function getDiscoverableChannels(db: Db, userId: string): DiscoverableChannel[] {
  const rows = db
    .prepare(
      `SELECT c.id, c.name, c.description, c.emoji, c.accent, c.created_at,
              (SELECT COUNT(*) FROM conversation_members cm2 WHERE cm2.conversation_id = c.id) AS member_count,
              COALESCE(u.display_name, 'X1M 向导') AS owner_name
       FROM conversations c
       LEFT JOIN users u ON u.id = c.created_by
       WHERE c.type = 'channel' AND c.is_private = 0
         AND NOT EXISTS (
           SELECT 1 FROM conversation_members cm WHERE cm.conversation_id = c.id AND cm.user_id = ?
         )
       ORDER BY c.created_at DESC`,
    )
    .all(userId) as {
    id: string;
    name: string;
    description: string;
    emoji: string;
    accent: string;
    created_at: number;
    member_count: number;
    owner_name: string;
  }[];
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    emoji: row.emoji,
    accent: row.accent,
    memberCount: row.member_count,
    createdAt: row.created_at,
    ownerName: row.owner_name,
  }));
}

export function getBootstrap(db: Db, userId: string): BootstrapData {
  const user = getUserMe(db, userId);
  if (!user) throw new Error('User not found');
  return {
    user,
    conversations: getConversationSummaries(db, userId),
    users: listUsers(db),
    discoverable: getDiscoverableChannels(db, userId),
    serverTime: Date.now(),
  };
}

export function getMessagesPage(
  db: Db,
  conversationId: string,
  cursor: string | null,
  limit = 40,
): MessagesPage {
  const safeLimit = Math.max(1, Math.min(60, Math.floor(limit)));
  let rows: { id: string; created_at: number }[];
  if (cursor) {
    const separator = cursor.indexOf('_');
    const createdAt = Number(cursor.slice(0, separator));
    const cursorId = separator >= 0 ? cursor.slice(separator + 1) : '';
    if (!Number.isFinite(createdAt) || !cursorId) {
      rows = db
        .prepare(
          `SELECT id, created_at FROM messages WHERE conversation_id = ?
           ORDER BY created_at DESC, id DESC LIMIT ?`,
        )
        .all(conversationId, safeLimit + 1) as { id: string; created_at: number }[];
    } else {
      rows = db
        .prepare(
          `SELECT id, created_at FROM messages
           WHERE conversation_id = ? AND (created_at < ? OR (created_at = ? AND id < ?))
           ORDER BY created_at DESC, id DESC LIMIT ?`,
        )
        .all(conversationId, createdAt, createdAt, cursorId, safeLimit + 1) as { id: string; created_at: number }[];
    }
  } else {
    rows = db
      .prepare(
        `SELECT id, created_at FROM messages WHERE conversation_id = ?
         ORDER BY created_at DESC, id DESC LIMIT ?`,
      )
      .all(conversationId, safeLimit + 1) as { id: string; created_at: number }[];
  }

  const hasMore = rows.length > safeLimit;
  const pageRows = rows.slice(0, safeLimit);
  const messages = pageRows
    .map((row) => serializeMessage(db, row.id))
    .filter((message): message is Message => message !== null)
    .reverse();
  const oldest = pageRows[pageRows.length - 1];
  return {
    messages,
    hasMore,
    nextCursor: hasMore && oldest ? `${oldest.created_at}_${oldest.id}` : null,
  };
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

export function searchMessages(db: Db, userId: string, query: string): SearchResult[] {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];
  const rows = db
    .prepare(
      `SELECT m.id, m.conversation_id
       FROM messages m
       JOIN conversation_members cm ON cm.conversation_id = m.conversation_id AND cm.user_id = ?
       WHERE m.recalled_at IS NULL AND m.kind != 'system' AND m.content LIKE ? ESCAPE '\\'
       ORDER BY m.created_at DESC, m.id DESC LIMIT 30`,
    )
    .all(userId, `%${escapeLike(trimmed)}%`) as { id: string; conversation_id: string }[];
  const summaries = new Map(getConversationSummaries(db, userId).map((summary) => [summary.id, summary]));
  const results: SearchResult[] = [];
  for (const row of rows) {
    const summary = summaries.get(row.conversation_id);
    const message = serializeMessage(db, row.id);
    if (!summary || !message) continue;
    results.push({
      message,
      conversationId: summary.id,
      conversationName: summary.name,
      conversationEmoji: summary.emoji,
      conversationType: summary.type,
    });
  }
  return results;
}
