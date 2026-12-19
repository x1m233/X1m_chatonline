import { randomUUID } from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import { ZodError } from 'zod';
import type { Db } from './db.ts';
import { resolveSocketSession } from './auth.ts';
import { HttpError } from './errors.ts';
import {
  getAttachmentRow,
  getConversationMemberIds,
  getConversationRow,
  getConversationSummaries,
  getMembership,
  getUserPublic,
  isConversationMember,
  serializeMessage,
} from './store.ts';
import {
  editMessageSchema,
  firstIssueMessage,
  presenceSetSchema,
  reactionToggleSchema,
  readConversationSchema,
  recallMessageSchema,
  sendMessageSchema,
  typingSchema,
} from './validation.ts';
import {
  MESSAGE_MAX_LENGTH,
  RECALL_WINDOW_MS,
  SOCKET_EVENTS,
} from '../shared/constants.ts';
import type {
  AckResponse,
  Message,
  ReadUpdate,
  TypingUpdate,
  UserPublic,
} from '../shared/types.ts';

type AckCallback<T> = (response: AckResponse<T>) => void;

interface SocketData {
  userId: string;
  sessionHash: string;
  sendTimestamps: number[];
}

type ChatEvents = Record<string, (...args: any[]) => void>;
type ChatSocket = Socket<ChatEvents, ChatEvents, Record<string, never>, SocketData>;

export interface Realtime {
  syncUser(userId: string): void;
  syncConversationMembers(conversationId: string): void;
  joinUserToConversation(userId: string, conversationId: string): void;
  leaveUserFromConversation(userId: string, conversationId: string): void;
  removeConversationForUsers(userIds: string[], conversationId: string): void;
  broadcastUserUpdate(userId: string): void;
  disconnectSession(userId: string, sessionHash: string): void;
  disconnectAll(): void;
  connectedUserIds(): string[];
}

const userRoom = (userId: string) => `user:${userId}`;
export const conversationRoom = (conversationId: string) => `conversation:${conversationId}`;

async function runAck<T>(ack: AckCallback<T> | undefined, task: () => T | Promise<T>): Promise<void> {
  try {
    const data = await task();
    if (typeof ack === 'function') ack({ ok: true, data });
  } catch (error) {
    let payload: AckResponse<never>;
    if (error instanceof HttpError) {
      payload = { ok: false, error: { code: error.code, message: error.message } };
    } else if (error instanceof ZodError) {
      payload = { ok: false, error: { code: 'VALIDATION_ERROR', message: firstIssueMessage(error) } };
    } else {
      console.error('[socket] unhandled error:', error);
      payload = { ok: false, error: { code: 'INTERNAL_ERROR', message: '服务器开小差了，请稍后再试' } };
    }
    if (typeof ack === 'function') ack(payload);
  }
}

function normalizeContent(raw: string): string {
  const content = raw.replace(/\r\n/g, '\n').trim();
  if (Array.from(content).length > MESSAGE_MAX_LENGTH) {
    throw new HttpError(400, 'MESSAGE_TOO_LONG', `消息最多 ${MESSAGE_MAX_LENGTH} 个字符`);
  }
  return content;
}

export function createRealtime(db: Db, io: Server): Realtime {
  const socketsById = new Map<string, ChatSocket>();
  const socketIdsByUser = new Map<string, Set<string>>();

  // A fresh server process should never show stale "online" users.
  db.prepare("UPDATE users SET presence = 'offline'").run();

  io.use((socket, next) => {
    const session = resolveSocketSession(db, socket.handshake.headers.cookie);
    if (!session) {
      next(new Error('UNAUTHENTICATED'));
      return;
    }
    const chatSocket = socket as ChatSocket;
    chatSocket.data.userId = session.user.id;
    chatSocket.data.sessionHash = session.tokenHash;
    chatSocket.data.sendTimestamps = [];
    next();
  });

  const broadcastUserUpdate = (userId: string) => {
    const user = getUserPublic(db, userId);
    if (user) io.emit(SOCKET_EVENTS.USER_UPDATED, user);
  };

  const handleConnection = (socket: ChatSocket) => {
    const { userId } = socket.data;
    socketsById.set(socket.id, socket);
    let userSet = socketIdsByUser.get(userId);
    const wasOffline = !userSet || userSet.size === 0;
    if (!userSet) {
      userSet = new Set();
      socketIdsByUser.set(userId, userSet);
    }
    userSet.add(socket.id);
    void socket.join(userRoom(userId));
    const memberships = db.prepare('SELECT conversation_id FROM conversation_members WHERE user_id = ?').all(userId) as {
      conversation_id: string;
    }[];
    for (const row of memberships) void socket.join(conversationRoom(row.conversation_id));

    if (wasOffline) {
      db.prepare("UPDATE users SET presence = 'online', last_seen_at = ? WHERE id = ?").run(Date.now(), userId);
      broadcastUserUpdate(userId);
    }

    socket.on(SOCKET_EVENTS.MESSAGE_SEND, (payload: unknown, ack?: AckCallback<Message>) => {
      void runAck(ack, () => {
        const input = sendMessageSchema.parse(payload);
        const conversation = getConversationRow(db, input.conversationId);
        if (!conversation) throw new HttpError(404, 'CONVERSATION_NOT_FOUND', '对话不存在');
        if (!isConversationMember(db, input.conversationId, userId)) {
          throw new HttpError(403, 'NOT_A_MEMBER', '你不是该对话的成员');
        }

        const existing = db
          .prepare('SELECT id FROM messages WHERE sender_id = ? AND client_nonce = ?')
          .get(userId, input.clientNonce) as { id: string } | undefined;
        if (existing) {
          const message = serializeMessage(db, existing.id);
          if (message) return message;
        }

        const now = Date.now();
        const recent = socket.data.sendTimestamps.filter((timestamp) => now - timestamp < 10000);
        if (recent.length >= 30) throw new HttpError(429, 'RATE_LIMITED', '发送太快了，休息一下再试试');
        recent.push(now);
        socket.data.sendTimestamps = recent;

        const content = normalizeContent(input.content);
        let attachmentId: string | null = null;
        let kind: Message['kind'] = 'text';
        if (input.attachmentId) {
          const attachment = getAttachmentRow(db, input.attachmentId);
          if (!attachment) throw new HttpError(404, 'ATTACHMENT_NOT_FOUND', '附件不存在，请重新上传');
          if (attachment.owner_id !== userId) throw new HttpError(403, 'ATTACHMENT_FORBIDDEN', '无法使用他人的附件');
          const used = db.prepare('SELECT id FROM messages WHERE attachment_id = ?').get(attachment.id);
          if (used) throw new HttpError(409, 'ATTACHMENT_USED', '该附件已经发送过了');
          attachmentId = attachment.id;
          kind = attachment.kind;
        }
        if (!content && !attachmentId) throw new HttpError(400, 'EMPTY_MESSAGE', '消息内容不能为空');

        let replyToId: string | null = null;
        if (input.replyToId) {
          const reply = db
            .prepare('SELECT id, conversation_id FROM messages WHERE id = ?')
            .get(input.replyToId) as { id: string; conversation_id: string } | undefined;
          if (!reply || reply.conversation_id !== input.conversationId) {
            throw new HttpError(400, 'INVALID_REPLY', '回复的消息不在当前对话中');
          }
          replyToId = reply.id;
        }

        const id = randomUUID();
        db.transaction(() => {
          db.prepare(
            `INSERT INTO messages (id, conversation_id, sender_id, kind, content, attachment_id, reply_to_id, client_nonce, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          ).run(id, input.conversationId, userId, kind, content, attachmentId, replyToId, input.clientNonce, now);
          db.prepare('UPDATE conversation_members SET last_read_at = MAX(last_read_at, ?) WHERE conversation_id = ? AND user_id = ?').run(
            now,
            input.conversationId,
            userId,
          );
        })();
        const message = serializeMessage(db, id);
        if (!message) throw new HttpError(500, 'INTERNAL_ERROR', '消息发送失败');
        io.to(conversationRoom(input.conversationId)).emit(SOCKET_EVENTS.MESSAGE_NEW, message);
        return message;
      });
    });

    socket.on(SOCKET_EVENTS.MESSAGE_EDIT, (payload: unknown, ack?: AckCallback<Message>) => {
      void runAck(ack, () => {
        const input = editMessageSchema.parse(payload);
        const row = db.prepare('SELECT * FROM messages WHERE id = ?').get(input.messageId) as
          | { id: string; conversation_id: string; sender_id: string; kind: string; content: string; recalled_at: number | null; edited_at: number | null }
          | undefined;
        if (!row) throw new HttpError(404, 'MESSAGE_NOT_FOUND', '消息不存在');
        if (!isConversationMember(db, row.conversation_id, userId)) throw new HttpError(403, 'NOT_A_MEMBER', '你不是该对话的成员');
        if (row.sender_id !== userId) throw new HttpError(403, 'NOT_YOUR_MESSAGE', '只能编辑自己发送的消息');
        if (row.recalled_at !== null) throw new HttpError(400, 'MESSAGE_RECALLED', '已撤回的消息不能编辑');
        if (row.kind !== 'text') throw new HttpError(400, 'NOT_EDITABLE', '只有文本消息可以编辑');
        const content = normalizeContent(input.content);
        if (!content) throw new HttpError(400, 'EMPTY_MESSAGE', '消息内容不能为空');
        if (content !== row.content) {
          db.prepare('UPDATE messages SET content = ?, edited_at = ? WHERE id = ?').run(content, Date.now(), row.id);
        }
        const message = serializeMessage(db, row.id);
        if (!message) throw new HttpError(404, 'MESSAGE_NOT_FOUND', '消息不存在');
        io.to(conversationRoom(row.conversation_id)).emit(SOCKET_EVENTS.MESSAGE_UPDATED, message);
        return message;
      });
    });

    socket.on(SOCKET_EVENTS.MESSAGE_RECALL, (payload: unknown, ack?: AckCallback<Message>) => {
      void runAck(ack, () => {
        const input = recallMessageSchema.parse(payload);
        const row = db.prepare('SELECT * FROM messages WHERE id = ?').get(input.messageId) as
          | { id: string; conversation_id: string; sender_id: string; kind: string; created_at: number; recalled_at: number | null }
          | undefined;
        if (!row) throw new HttpError(404, 'MESSAGE_NOT_FOUND', '消息不存在');
        if (!isConversationMember(db, row.conversation_id, userId)) throw new HttpError(403, 'NOT_A_MEMBER', '你不是该对话的成员');
        if (row.sender_id !== userId) throw new HttpError(403, 'NOT_YOUR_MESSAGE', '只能撤回自己发送的消息');
        if (row.recalled_at !== null) throw new HttpError(400, 'MESSAGE_RECALLED', '消息已经撤回过了');
        if (row.kind === 'system') throw new HttpError(400, 'NOT_RECALLABLE', '系统消息不能撤回');
        const now = Date.now();
        if (now - row.created_at > RECALL_WINDOW_MS) {
          throw new HttpError(400, 'RECALL_EXPIRED', '只能撤回 2 分钟内发送的消息');
        }
        db.transaction(() => {
          db.prepare("UPDATE messages SET content = '', recalled_at = ? WHERE id = ?").run(now, row.id);
          db.prepare('DELETE FROM reactions WHERE message_id = ?').run(row.id);
        })();
        const message = serializeMessage(db, row.id);
        if (!message) throw new HttpError(404, 'MESSAGE_NOT_FOUND', '消息不存在');
        io.to(conversationRoom(row.conversation_id)).emit(SOCKET_EVENTS.MESSAGE_UPDATED, message);
        return message;
      });
    });

    socket.on(SOCKET_EVENTS.REACTION_TOGGLE, (payload: unknown, ack?: AckCallback<Message>) => {
      void runAck(ack, () => {
        const input = reactionToggleSchema.parse(payload);
        const row = db.prepare('SELECT id, conversation_id, recalled_at FROM messages WHERE id = ?').get(input.messageId) as
          | { id: string; conversation_id: string; recalled_at: number | null }
          | undefined;
        if (!row) throw new HttpError(404, 'MESSAGE_NOT_FOUND', '消息不存在');
        if (!isConversationMember(db, row.conversation_id, userId)) throw new HttpError(403, 'NOT_A_MEMBER', '你不是该对话的成员');
        if (row.recalled_at !== null) throw new HttpError(400, 'MESSAGE_RECALLED', '已撤回的消息不能回应');
        const existing = db
          .prepare('SELECT 1 FROM reactions WHERE message_id = ? AND user_id = ? AND emoji = ?')
          .get(row.id, userId, input.emoji);
        if (existing) {
          db.prepare('DELETE FROM reactions WHERE message_id = ? AND user_id = ? AND emoji = ?').run(row.id, userId, input.emoji);
        } else {
          db.prepare('INSERT INTO reactions (message_id, user_id, emoji, created_at) VALUES (?, ?, ?, ?)').run(
            row.id,
            userId,
            input.emoji,
            Date.now(),
          );
        }
        const message = serializeMessage(db, row.id);
        if (!message) throw new HttpError(404, 'MESSAGE_NOT_FOUND', '消息不存在');
        io.to(conversationRoom(row.conversation_id)).emit(SOCKET_EVENTS.MESSAGE_UPDATED, message);
        return message;
      });
    });

    socket.on(SOCKET_EVENTS.CONVERSATION_READ, (payload: unknown, ack?: AckCallback<ReadUpdate>) => {
      void runAck(ack, () => {
        const input = readConversationSchema.parse(payload);
        const membership = getMembership(db, input.conversationId, userId);
        if (!membership) throw new HttpError(403, 'NOT_A_MEMBER', '你不是该对话的成员');
        const lastReadAt = Math.max(Date.now(), membership.last_read_at);
        db.prepare('UPDATE conversation_members SET last_read_at = ? WHERE conversation_id = ? AND user_id = ?').run(
          lastReadAt,
          input.conversationId,
          userId,
        );
        const update: ReadUpdate = { conversationId: input.conversationId, userId, lastReadAt };
        io.to(conversationRoom(input.conversationId)).emit(SOCKET_EVENTS.READ_UPDATE, update);
        return update;
      });
    });

    const handleTyping = (payload: unknown, typing: boolean, ack?: AckCallback<null>) => {
      void runAck(ack, () => {
        const input = typingSchema.parse(payload);
        if (!isConversationMember(db, input.conversationId, userId)) {
          throw new HttpError(403, 'NOT_A_MEMBER', '你不是该对话的成员');
        }
        const displayName = getUserPublic(db, userId)?.displayName ?? '';
        const update: TypingUpdate = { conversationId: input.conversationId, userId, displayName, typing };
        socket.to(conversationRoom(input.conversationId)).emit(SOCKET_EVENTS.TYPING_UPDATE, update);
        return null;
      });
    };
    socket.on(SOCKET_EVENTS.TYPING_START, (payload: unknown, ack?: AckCallback<null>) => handleTyping(payload, true, ack));
    socket.on(SOCKET_EVENTS.TYPING_STOP, (payload: unknown, ack?: AckCallback<null>) => handleTyping(payload, false, ack));

    socket.on(SOCKET_EVENTS.PRESENCE_SET, (payload: unknown, ack?: AckCallback<UserPublic>) => {
      void runAck(ack, () => {
        const input = presenceSetSchema.parse(payload);
        db.prepare('UPDATE users SET presence = ?, last_seen_at = ? WHERE id = ?').run(input.presence, Date.now(), userId);
        broadcastUserUpdate(userId);
        const user = getUserPublic(db, userId);
        if (!user) throw new HttpError(404, 'USER_NOT_FOUND', '用户不存在');
        return user;
      });
    });

    socket.on('disconnect', () => {
      socketsById.delete(socket.id);
      const set = socketIdsByUser.get(userId);
      if (!set) return;
      set.delete(socket.id);
      if (set.size === 0) {
        socketIdsByUser.delete(userId);
        db.prepare("UPDATE users SET presence = 'offline', last_seen_at = ? WHERE id = ?").run(Date.now(), userId);
        broadcastUserUpdate(userId);
      }
    });
  };

  io.on('connection', (rawSocket) => {
    handleConnection(rawSocket as ChatSocket);
  });

  return {
    syncUser(userId) {
      const summaries = getConversationSummaries(db, userId);
      const ids = socketIdsByUser.get(userId);
      if (!ids) return;
      for (const socketId of ids) io.to(socketId).emit(SOCKET_EVENTS.CONVERSATION_SYNC, summaries);
    },
    syncConversationMembers(conversationId) {
      for (const memberId of getConversationMemberIds(db, conversationId)) {
        const summaries = getConversationSummaries(db, memberId);
        const ids = socketIdsByUser.get(memberId);
        if (!ids) continue;
        for (const socketId of ids) io.to(socketId).emit(SOCKET_EVENTS.CONVERSATION_SYNC, summaries);
      }
    },
    joinUserToConversation(userId, conversationId) {
      for (const socketId of socketIdsByUser.get(userId) ?? []) {
        const socket = socketsById.get(socketId);
        if (socket) void socket.join(conversationRoom(conversationId));
      }
    },
    leaveUserFromConversation(userId, conversationId) {
      for (const socketId of socketIdsByUser.get(userId) ?? []) {
        const socket = socketsById.get(socketId);
        if (socket) void socket.leave(conversationRoom(conversationId));
      }
    },
    removeConversationForUsers(userIds, conversationId) {
      for (const userId of userIds) {
        for (const socketId of socketIdsByUser.get(userId) ?? []) {
          const socket = socketsById.get(socketId);
          if (!socket) continue;
          socket.emit(SOCKET_EVENTS.CONVERSATION_REMOVED, { conversationId });
          void socket.leave(conversationRoom(conversationId));
        }
      }
    },
    broadcastUserUpdate,
    disconnectSession(userId, sessionHash) {
      for (const socketId of Array.from(socketIdsByUser.get(userId) ?? [])) {
        const socket = socketsById.get(socketId);
        if (socket?.data.sessionHash === sessionHash) socket.disconnect(true);
      }
    },
    disconnectAll() {
      for (const socket of socketsById.values()) socket.disconnect(true);
    },
    connectedUserIds() {
      return Array.from(socketIdsByUser.keys());
    },
  };
}
