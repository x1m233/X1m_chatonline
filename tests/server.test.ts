import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { io, type Socket } from 'socket.io-client';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createChatServer, type ChatServer } from '../server/app.ts';
import type {
  AckResponse,
  Attachment,
  BootstrapData,
  ConversationSummary,
  Message,
  MessagesPage,
  SearchResult,
  UserMe,
  UserPublic,
} from '../shared/types.ts';
import { SOCKET_EVENTS } from '../shared/constants.ts';

interface Probe {
  socket: Socket;
  events: Array<[string, any]>;
  waitFor: (event: string, predicate?: (payload: any) => boolean, timeout?: number) => Promise<any>;
}

let chat: ChatServer;
let baseUrl = '';
let dataDir = '';
let counter = 0;
const probes: Probe[] = [];

beforeAll(async () => {
  dataDir = mkdtempSync(join(tmpdir(), 'x1m-chat-test-'));
  chat = await createChatServer({
    dataDir,
    rateLimit: false,
    serveStatic: false,
    uploadLimitBytes: 1024 * 1024,
  });
  const port = await chat.listen(0, '127.0.0.1');
  baseUrl = `http://127.0.0.1:${port}`;
});

afterEach(() => {
  for (const probe of probes.splice(0)) probe.socket.disconnect();
});

afterAll(async () => {
  await chat.close();
  rmSync(dataDir, { recursive: true, force: true });
});

function nextName(prefix = 'user') {
  counter += 1;
  return `${prefix}${counter}`;
}

async function register(prefix = 'user', displayName?: string) {
  const username = nextName(prefix);
  const response = await request(chat.app).post('/api/auth/register').send({
    username,
    displayName: displayName ?? `测试${username}`,
    password: 'TestPass123!',
  });
  expect(response.status).toBe(201);
  const setCookie = response.headers['set-cookie'] as unknown as string[] | undefined;
  expect(setCookie?.[0]).toContain('x1m_session=');
  return {
    username,
    user: response.body.user as UserMe,
    cookie: setCookie![0]!.split(';')[0]!,
  };
}

function connectSocket(cookie: string): Promise<Probe> {
  return new Promise((resolve, reject) => {
    const socket = io(baseUrl, {
      transports: ['websocket'],
      extraHeaders: { Cookie: cookie },
      reconnection: false,
      forceNew: true,
      timeout: 4000,
    });
    const events: Array<[string, any]> = [];
    const waiters: Array<{ event: string; predicate: (payload: any) => boolean; resolve: (payload: any) => void }> = [];
    socket.onAny((event: string, ...args: any[]) => {
      const payload = args[0];
      events.push([event, payload]);
      for (let index = waiters.length - 1; index >= 0; index -= 1) {
        const waiter = waiters[index]!;
        if (waiter.event === event && waiter.predicate(payload)) {
          waiters.splice(index, 1);
          waiter.resolve(payload);
        }
      }
    });
    const probe: Probe = {
      socket,
      events,
      waitFor(event, predicate = () => true, timeout = 4000) {
        const existing = events.find(([name, payload]) => name === event && predicate(payload));
        if (existing) return Promise.resolve(existing[1]);
        return new Promise((resolveWait, rejectWait) => {
          const timer = setTimeout(() => {
            const idx = waiters.findIndex((item) => item.resolve === onResolve);
            if (idx >= 0) waiters.splice(idx, 1);
            rejectWait(new Error(`Timed out waiting for socket event: ${event}`));
          }, timeout);
          const onResolve = (payload: any) => {
            clearTimeout(timer);
            resolveWait(payload);
          };
          waiters.push({ event, predicate, resolve: onResolve });
        });
      },
    };
    socket.once('connect', () => {
      probes.push(probe);
      resolve(probe);
    });
    socket.once('connect_error', (error) => {
      socket.disconnect();
      reject(error);
    });
  });
}

function emitAck<T>(probe: Probe, event: string, payload: unknown): Promise<AckResponse<T>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Ack timeout for ${event}`)), 4000);
    probe.socket.emit(event, payload, (response: AckResponse<T>) => {
      clearTimeout(timer);
      resolve(response);
    });
  });
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function getBootstrap(cookie: string): Promise<BootstrapData> {
  const response = await request(chat.app).get('/api/bootstrap').set('Cookie', cookie);
  expect(response.status).toBe(200);
  return response.body as BootstrapData;
}

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

describe('authentication, accounts and bootstrap', () => {
  it('protects private APIs and exposes a health check', async () => {
    const health = await request(chat.app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body).toMatchObject({ ok: true, name: 'x1m-chat', version: '2.0.0' });
    expect((await request(chat.app).get('/api/bootstrap')).status).toBe(401);
    expect((await request(chat.app).get('/api/conversations/anything/messages')).status).toBe(401);
    expect((await request(chat.app).get('/api/nope')).status).toBe(404);
  });

  it('registers, logs in, logs out and seeds onboarding data', async () => {
    const username = nextName('alice');
    const reg = await request(chat.app).post('/api/auth/register').send({
      username,
      displayName: '爱丽丝',
      password: 'TestPass123!',
    });
    expect(reg.status).toBe(201);
    expect(reg.body.user).toMatchObject({ username, displayName: '爱丽丝', theme: 'aurora', density: 'comfortable' });
    expect(reg.body.user).not.toHaveProperty('passwordHash');
    const cookie = (reg.headers['set-cookie'] as unknown as string[])[0]!;
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    const session = cookie.split(';')[0]!;

    const duplicate = await request(chat.app).post('/api/auth/register').send({
      username,
      displayName: '冒牌',
      password: 'TestPass123!',
    });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('USERNAME_TAKEN');

    const wrong = await request(chat.app).post('/api/auth/login').send({ username, password: 'wrong-password' });
    expect(wrong.status).toBe(401);
    expect(wrong.body.error.code).toBe('INVALID_CREDENTIALS');

    const login = await request(chat.app).post('/api/auth/login').send({ username, password: 'TestPass123!' });
    expect(login.status).toBe(200);
    expect(login.body.user.username).toBe(username);
    const loginCookie = (login.headers['set-cookie'] as unknown as string[])[0]!.split(';')[0]!;

    const me = await request(chat.app).get('/api/auth/me').set('Cookie', loginCookie);
    expect(me.status).toBe(200);
    expect(me.body.user.id).toBe(reg.body.user.id);

    const boot = await getBootstrap(loginCookie);
    const lobby = boot.conversations.find((item) => item.slug === 'lobby');
    const design = boot.conversations.find((item) => item.slug === 'design');
    expect(lobby).toBeTruthy();
    expect(lobby!.unreadCount).toBe(4);
    expect(design!.unreadCount).toBe(0);
    expect(boot.conversations.filter((item) => item.type === 'dm')).toHaveLength(1);
    expect(boot.conversations.find((item) => item.type === 'dm')!.peer?.id).toBe('guide');
    expect(boot.users.some((user) => user.id === 'guide')).toBe(true);
    expect(JSON.stringify(boot)).not.toContain('password_hash');
    expect(JSON.stringify(boot)).not.toContain('passwordHash');

    const messages = await request(chat.app)
      .get(`/api/conversations/${lobby!.id}/messages`)
      .set('Cookie', loginCookie);
    expect(messages.status).toBe(200);
    expect(messages.body.messages).toHaveLength(4);
    expect(messages.body.messages[0].sender.id).toBe('guide');
    expect(messages.body.hasMore).toBe(false);

    const logout = await request(chat.app).post('/api/auth/logout').set('Cookie', loginCookie);
    expect(logout.status).toBe(200);
    expect((await request(chat.app).get('/api/auth/me').set('Cookie', loginCookie)).status).toBe(401);
    expect(session.length).toBeGreaterThan(10);
  });

  it('creates guest accounts and validates profile updates', async () => {
    const guest = await request(chat.app).post('/api/auth/guest');
    expect(guest.status).toBe(201);
    expect(guest.body.user.isGuest).toBe(true);
    const cookie = (guest.headers['set-cookie'] as unknown as string[])[0]!.split(';')[0]!;

    const patched = await request(chat.app)
      .patch('/api/me')
      .set('Cookie', cookie)
      .send({ displayName: '新名字', bio: '你好', avatarEmoji: '🦊', avatarColor: 'rose', presence: 'dnd', theme: 'midnight' });
    expect(patched.status).toBe(200);
    expect(patched.body.user).toMatchObject({
      displayName: '新名字',
      bio: '你好',
      avatarEmoji: '🦊',
      avatarColor: 'rose',
      presence: 'dnd',
      theme: 'midnight',
    });

    const invalid = await request(chat.app).patch('/api/me').set('Cookie', cookie).send({ theme: 'not-a-theme' });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
    const tooLong = await request(chat.app).patch('/api/me').set('Cookie', cookie).send({ displayName: 'x'.repeat(25) });
    expect(tooLong.status).toBe(400);
  });

  it('rejects unauthenticated sockets and handles invalid input', async () => {
    await expect(
      new Promise<void>((resolve, reject) => {
        const socket = io(baseUrl, { transports: ['websocket'], reconnection: false, timeout: 2500 });
        socket.once('connect', () => {
          socket.disconnect();
          reject(new Error('unauthenticated socket should not connect'));
        });
        socket.once('connect_error', () => {
          socket.disconnect();
          resolve();
        });
      }),
    ).resolves.toBeUndefined();
    const bad = await request(chat.app).post('/api/auth/register').send({ username: 'a', displayName: '', password: '123' });
    expect(bad.status).toBe(400);
  });
});

describe('realtime messaging, moderation and presence', () => {
  it('broadcasts messages with server-authoritative identity and idempotent nonces', async () => {
    const bob = await register('bob', '鲍勃');
    const carol = await register('carol', '卡罗尔');
    const carolSocket = await connectSocket(carol.cookie);
    const bobSocket = await connectSocket(bob.cookie);
    await carolSocket.waitFor(SOCKET_EVENTS.USER_UPDATED, (user: UserPublic) => user.id === bob.user.id && user.presence === 'online');
    const lobby = (await getBootstrap(bob.cookie)).conversations.find((item) => item.slug === 'lobby')!;

    const first = await emitAck<Message>(bobSocket, SOCKET_EVENTS.MESSAGE_SEND, {
      conversationId: lobby.id,
      content: '  你好，大厅！  ',
      clientNonce: 'nonce-stable-1',
      sender: { name: 'carol', avatar: 'x' },
    });
    expect(first.ok).toBe(true);
    const message = (first as { ok: true; data: Message }).data;
    expect(message.senderId).toBe(bob.user.id);
    expect(message.sender.displayName).toBe('鲍勃');
    expect(message.content).toBe('你好，大厅！');
    const received = await carolSocket.waitFor(SOCKET_EVENTS.MESSAGE_NEW, (item: Message) => item.id === message.id);
    expect(received.senderId).toBe(bob.user.id);

    const retry = await emitAck<Message>(bobSocket, SOCKET_EVENTS.MESSAGE_SEND, {
      conversationId: lobby.id,
      content: ' 你好，大厅！ ',
      clientNonce: 'nonce-stable-1',
    });
    expect(retry.ok).toBe(true);
    expect((retry as { ok: true; data: Message }).data.id).toBe(message.id);
    await sleep(160);
    expect(carolSocket.events.filter(([event, payload]) => event === SOCKET_EVENTS.MESSAGE_NEW && payload.id === message.id)).toHaveLength(1);
    const page = await request(chat.app).get(`/api/conversations/${lobby.id}/messages`).set('Cookie', carol.cookie);
    const pageData = page.body as MessagesPage;
    expect(pageData.messages.filter((item) => item.id === message.id)).toHaveLength(1);

    const empty = await emitAck<Message>(bobSocket, SOCKET_EVENTS.MESSAGE_SEND, {
      conversationId: lobby.id,
      content: '   ',
      clientNonce: 'empty-nonce',
    });
    expect(empty.ok).toBe(false);
    expect((empty as { ok: false; error: { code: string } }).error.code).toBe('EMPTY_MESSAGE');
    const tooLong = await emitAck<Message>(bobSocket, SOCKET_EVENTS.MESSAGE_SEND, {
      conversationId: lobby.id,
      content: 'x'.repeat(4001),
      clientNonce: 'long-nonce',
    });
    expect(tooLong.ok).toBe(false);
    expect((tooLong as { ok: false; error: { code: string } }).error.code).toBe('MESSAGE_TOO_LONG');
  });

  it('supports editing, reactions, recall permissions and expiry', async () => {
    const alice = await register('edit', '编辑者');
    const bob = await register('editpeer', '旁观者');
    const bobSocket = await connectSocket(bob.cookie);
    const aliceSocket = await connectSocket(alice.cookie);
    const lobby = (await getBootstrap(alice.cookie)).conversations.find((item) => item.slug === 'lobby')!;

    const sent = await emitAck<Message>(aliceSocket, SOCKET_EVENTS.MESSAGE_SEND, {
      conversationId: lobby.id,
      content: '原始内容',
      clientNonce: 'edit-nonce-1',
    });
    const original = (sent as { ok: true; data: Message }).data;
    expect(sent.ok).toBe(true);

    const intruderEdit = await emitAck<Message>(bobSocket, SOCKET_EVENTS.MESSAGE_EDIT, {
      messageId: original.id,
      content: '被篡改',
    });
    expect(intruderEdit.ok).toBe(false);
    expect((intruderEdit as { ok: false; error: { code: string } }).error.code).toBe('NOT_YOUR_MESSAGE');

    const edited = await emitAck<Message>(aliceSocket, SOCKET_EVENTS.MESSAGE_EDIT, {
      messageId: original.id,
      content: '修改后的内容',
    });
    expect(edited.ok).toBe(true);
    expect((edited as { ok: true; data: Message }).data.content).toBe('修改后的内容');
    expect((edited as { ok: true; data: Message }).data.editedAt).toBeGreaterThan(0);
    await bobSocket.waitFor(SOCKET_EVENTS.MESSAGE_UPDATED, (item: Message) => item.id === original.id && item.content === '修改后的内容');

    const reaction = await emitAck<Message>(bobSocket, SOCKET_EVENTS.REACTION_TOGGLE, {
      messageId: original.id,
      emoji: '👍',
    });
    expect(reaction.ok).toBe(true);
    const reacted = (reaction as { ok: true; data: Message }).data;
    expect(reacted.reactions).toEqual([{ emoji: '👍', count: 1, userIds: [bob.user.id] }]);
    const invalidReaction = await emitAck<Message>(bobSocket, SOCKET_EVENTS.REACTION_TOGGLE, {
      messageId: original.id,
      emoji: '💩',
    });
    expect(invalidReaction.ok).toBe(false);
    const removedReaction = await emitAck<Message>(bobSocket, SOCKET_EVENTS.REACTION_TOGGLE, {
      messageId: original.id,
      emoji: '👍',
    });
    expect((removedReaction as { ok: true; data: Message }).data.reactions).toHaveLength(0);

    const steal = await emitAck<Message>(bobSocket, SOCKET_EVENTS.MESSAGE_RECALL, { messageId: original.id });
    expect(steal.ok).toBe(false);
    expect((steal as { ok: false; error: { code: string } }).error.code).toBe('NOT_YOUR_MESSAGE');
    const recall = await emitAck<Message>(aliceSocket, SOCKET_EVENTS.MESSAGE_RECALL, { messageId: original.id });
    expect(recall.ok).toBe(true);
    const recalled = (recall as { ok: true; data: Message }).data;
    expect(recalled.recalledAt).toBeGreaterThan(0);
    expect(recalled.content).toBe('');
    await bobSocket.waitFor(SOCKET_EVENTS.MESSAGE_UPDATED, (item: Message) => item.id === original.id && Boolean(item.recalledAt));
    const again = await emitAck<Message>(aliceSocket, SOCKET_EVENTS.MESSAGE_RECALL, { messageId: original.id });
    expect(again.ok).toBe(false);
    expect((again as { ok: false; error: { code: string } }).error.code).toBe('MESSAGE_RECALLED');

    const expired = await emitAck<Message>(aliceSocket, SOCKET_EVENTS.MESSAGE_SEND, {
      conversationId: lobby.id,
      content: '过期测试',
      clientNonce: 'expire-nonce',
    });
    const expiredMessage = (expired as { ok: true; data: Message }).data;
    chat.db.prepare('UPDATE messages SET created_at = ? WHERE id = ?').run(Date.now() - 3 * 60 * 1000, expiredMessage.id);
    const lateRecall = await emitAck<Message>(aliceSocket, SOCKET_EVENTS.MESSAGE_RECALL, { messageId: expiredMessage.id });
    expect(lateRecall.ok).toBe(false);
    expect((lateRecall as { ok: false; error: { code: string } }).error.code).toBe('RECALL_EXPIRED');
    const stored = chat.db.prepare('SELECT content FROM messages WHERE id = ?').get(expiredMessage.id) as { content: string };
    expect(stored.content).toBe('过期测试');
  });

  it('keeps private conversations private and delivers read receipts and typing signals', async () => {
    const alice = await register('dmA', '私信甲');
    const bob = await register('dmB', '私信乙');
    const outsider = await register('dmOut', '局外人');
    const aliceSocket = await connectSocket(alice.cookie);
    const bobSocket = await connectSocket(bob.cookie);
    const outsiderSocket = await connectSocket(outsider.cookie);

    const created = await request(chat.app)
      .post('/api/conversations')
      .set('Cookie', alice.cookie)
      .send({ type: 'dm', userId: bob.user.id });
    expect(created.status).toBe(201);
    const dm = created.body.conversation as ConversationSummary;
    expect(dm.type).toBe('dm');
    expect(dm.peer?.id).toBe(bob.user.id);
    const sync = await bobSocket.waitFor(SOCKET_EVENTS.CONVERSATION_SYNC, (items: ConversationSummary[]) => items.some((item) => item.id === dm.id));
    expect(sync.some((item: ConversationSummary) => item.id === dm.id)).toBe(true);
    expect((await getBootstrap(outsider.cookie)).conversations.some((item) => item.id === dm.id)).toBe(false);
    expect((await request(chat.app).get(`/api/conversations/${dm.id}/messages`).set('Cookie', outsider.cookie)).status).toBe(403);

    const forbidden = await emitAck<Message>(outsiderSocket, SOCKET_EVENTS.MESSAGE_SEND, {
      conversationId: dm.id,
      content: '偷听',
      clientNonce: 'outsider-nonce',
    });
    expect(forbidden.ok).toBe(false);
    expect((forbidden as { ok: false; error: { code: string } }).error.code).toBe('NOT_A_MEMBER');

    const sent = await emitAck<Message>(aliceSocket, SOCKET_EVENTS.MESSAGE_SEND, {
      conversationId: dm.id,
      content: '只告诉你一个人',
      clientNonce: 'dm-nonce-1',
    });
    const dmMessage = (sent as { ok: true; data: Message }).data;
    expect(sent.ok).toBe(true);
    const received = await bobSocket.waitFor(SOCKET_EVENTS.MESSAGE_NEW, (item: Message) => item.id === dmMessage.id);
    expect(received.conversationId).toBe(dm.id);
    expect(outsiderSocket.events.some(([event, payload]) => event === SOCKET_EVENTS.MESSAGE_NEW && payload.id === dmMessage.id)).toBe(false);

    const start = await emitAck<null>(aliceSocket, SOCKET_EVENTS.TYPING_START, { conversationId: dm.id });
    expect(start.ok).toBe(true);
    const typing = await bobSocket.waitFor(SOCKET_EVENTS.TYPING_UPDATE, (item: { typing: boolean }) => item.typing === true);
    expect(typing).toMatchObject({ conversationId: dm.id, userId: alice.user.id, displayName: '私信甲', typing: true });
    await emitAck<null>(aliceSocket, SOCKET_EVENTS.TYPING_STOP, { conversationId: dm.id });
    await bobSocket.waitFor(SOCKET_EVENTS.TYPING_UPDATE, (item: { typing: boolean }) => item.typing === false);

    const read = await emitAck<{ conversationId: string; userId: string; lastReadAt: number }>(
      bobSocket,
      SOCKET_EVENTS.CONVERSATION_READ,
      { conversationId: dm.id },
    );
    expect(read.ok).toBe(true);
    const readUpdate = await aliceSocket.waitFor(
      SOCKET_EVENTS.READ_UPDATE,
      (item: { conversationId: string; userId: string }) => item.conversationId === dm.id && item.userId === bob.user.id,
    );
    expect(readUpdate.lastReadAt).toBeGreaterThanOrEqual(dmMessage.createdAt);
    const bobBoot = await getBootstrap(bob.cookie);
    expect(bobBoot.conversations.find((item) => item.id === dm.id)!.unreadCount).toBe(0);

    const search = await request(chat.app).get('/api/search?q=一个人').set('Cookie', bob.cookie);
    expect((search.body.results as SearchResult[]).some((result) => result.message.id === dmMessage.id)).toBe(true);
    const outsiderSearch = await request(chat.app).get('/api/search?q=一个人').set('Cookie', outsider.cookie);
    expect(JSON.stringify(outsiderSearch.body.results)).not.toContain(dmMessage.id);
    expect((await request(chat.app).get('/api/search?q=一').set('Cookie', bob.cookie)).body.results).toEqual([]);
  });

  it('updates presence and goes offline when the last socket disconnects', async () => {
    const alice = await register('presenceA', '状态甲');
    const bob = await register('presenceB', '状态乙');
    const bobSocket = await connectSocket(bob.cookie);
    const aliceSocket = await connectSocket(alice.cookie);
    await bobSocket.waitFor(SOCKET_EVENTS.USER_UPDATED, (user: UserPublic) => user.id === alice.user.id && user.presence === 'online');

    const set = await emitAck<UserPublic>(aliceSocket, SOCKET_EVENTS.PRESENCE_SET, { presence: 'dnd' });
    expect(set.ok).toBe(true);
    expect((set as { ok: true; data: UserPublic }).data.presence).toBe('dnd');
    await bobSocket.waitFor(SOCKET_EVENTS.USER_UPDATED, (user: UserPublic) => user.id === alice.user.id && user.presence === 'dnd');
    aliceSocket.socket.disconnect();
    await bobSocket.waitFor(SOCKET_EVENTS.USER_UPDATED, (user: UserPublic) => user.id === alice.user.id && user.presence === 'offline');
  });
});

describe('channels and membership rules', () => {
  it('creates public and private channels, enforces membership and allows owner lifecycle actions', async () => {
    const owner = await register('owner', '频道主');
    const member = await register('member', '成员甲');
    const outsider = await register('outsider', '路人乙');
    const ownerSocket = await connectSocket(owner.cookie);
    const memberSocket = await connectSocket(member.cookie);
    const outsiderSocket = await connectSocket(outsider.cookie);

    const publicRes = await request(chat.app)
      .post('/api/conversations')
      .set('Cookie', owner.cookie)
      .send({ type: 'channel', name: '周末放映室', description: '一起看电影', emoji: '🎬', accent: 'rose', isPrivate: false, memberIds: [] });
    expect(publicRes.status).toBe(201);
    const pub = publicRes.body.conversation as ConversationSummary;
    expect(pub.role).toBe('owner');
    expect(pub.isPrivate).toBe(false);
    const discover = await request(chat.app).get('/api/discover').set('Cookie', outsider.cookie);
    expect(discover.body.channels.some((item: { id: string }) => item.id === pub.id)).toBe(true);
    expect((await getBootstrap(outsider.cookie)).conversations.some((item) => item.id === pub.id)).toBe(false);

    const join = await request(chat.app).post(`/api/conversations/${pub.id}/join`).set('Cookie', outsider.cookie);
    expect(join.status).toBe(200);
    expect((await getBootstrap(outsider.cookie)).conversations.some((item) => item.id === pub.id)).toBe(true);
    await outsiderSocket.waitFor(SOCKET_EVENTS.CONVERSATION_SYNC, (items: ConversationSummary[]) => items.some((item) => item.id === pub.id));
    const channelMessage = await emitAck<Message>(outsiderSocket, SOCKET_EVENTS.MESSAGE_SEND, {
      conversationId: pub.id,
      content: '我加入啦',
      clientNonce: 'channel-msg-1',
    });
    expect(channelMessage.ok).toBe(true);
    await ownerSocket.waitFor(SOCKET_EVENTS.MESSAGE_NEW, (item: Message) => item.id === (channelMessage as { ok: true; data: Message }).data.id);

    const privateRes = await request(chat.app)
      .post('/api/conversations')
      .set('Cookie', owner.cookie)
      .send({ type: 'channel', name: '秘密基地', description: '仅限邀请', emoji: '🛰️', accent: 'teal', isPrivate: true, memberIds: [member.user.id] });
    expect(privateRes.status).toBe(201);
    const priv = privateRes.body.conversation as ConversationSummary;
    expect(priv.isPrivate).toBe(true);
    expect(priv.members.map((item) => item.id).sort()).toEqual([owner.user.id, member.user.id].sort());
    expect((await getBootstrap(outsider.cookie)).conversations.some((item) => item.id === priv.id)).toBe(false);
    await memberSocket.waitFor(SOCKET_EVENTS.CONVERSATION_SYNC, (items: ConversationSummary[]) => items.some((item) => item.id === priv.id));
    const privateJoin = await request(chat.app).post(`/api/conversations/${priv.id}/join`).set('Cookie', outsider.cookie);
    expect(privateJoin.status).toBe(403);
    expect(privateJoin.body.error.code).toBe('PRIVATE_CHANNEL');
    const forbiddenMessage = await emitAck<Message>(outsiderSocket, SOCKET_EVENTS.MESSAGE_SEND, {
      conversationId: priv.id,
      content: '不该看到',
      clientNonce: 'private-outsider',
    });
    expect(forbiddenMessage.ok).toBe(false);
    expect((await request(chat.app).get(`/api/conversations/${priv.id}/messages`).set('Cookie', outsider.cookie)).status).toBe(403);

    const memberEdit = await request(chat.app).patch(`/api/conversations/${priv.id}`).set('Cookie', member.cookie).send({ name: '篡改' });
    expect(memberEdit.status).toBe(403);
    const ownerEdit = await request(chat.app).patch(`/api/conversations/${priv.id}`).set('Cookie', owner.cookie).send({ name: '秘密基地 2.0', description: '更新后的介绍' });
    expect(ownerEdit.status).toBe(200);
    expect(ownerEdit.body.conversation.name).toBe('秘密基地 2.0');
    expect((await getBootstrap(member.cookie)).conversations.find((item) => item.id === priv.id)!.name).toBe('秘密基地 2.0');

    const ownerLeave = await request(chat.app).post(`/api/conversations/${priv.id}/leave`).set('Cookie', owner.cookie);
    expect(ownerLeave.status).toBe(400);
    expect(ownerLeave.body.error.code).toBe('OWNER_CANNOT_LEAVE');
    const memberLeave = await request(chat.app).post(`/api/conversations/${pub.id}/leave`).set('Cookie', outsider.cookie);
    expect(memberLeave.status).toBe(200);
    expect((await getBootstrap(outsider.cookie)).conversations.some((item) => item.id === pub.id)).toBe(false);

    const notOwnerDelete = await request(chat.app).delete(`/api/conversations/${pub.id}`).set('Cookie', outsider.cookie);
    expect([403, 404]).toContain(notOwnerDelete.status);
    const deletePub = await request(chat.app).delete(`/api/conversations/${pub.id}`).set('Cookie', owner.cookie);
    expect(deletePub.status).toBe(200);
    await ownerSocket.waitFor(SOCKET_EVENTS.CONVERSATION_REMOVED, (payload: { conversationId: string }) => payload.conversationId === pub.id);
    expect((await getBootstrap(owner.cookie)).conversations.some((item) => item.id === pub.id)).toBe(false);
    const lobby = (await getBootstrap(owner.cookie)).conversations.find((item) => item.slug === 'lobby')!;
    const lobbyDelete = await request(chat.app).delete(`/api/conversations/${lobby.id}`).set('Cookie', owner.cookie);
    expect(lobbyDelete.status).toBe(400);
  });
});

describe('uploads, attachments and attachment privacy', () => {
  it('validates file signatures, size limits and restricts downloads to conversation members', async () => {
    const uploader = await register('uploader', '上传者');
    const viewer = await register('viewer', '接收者');
    const stranger = await register('stranger', '陌生人');
    const uploaderSocket = await connectSocket(uploader.cookie);
    const viewerSocket = await connectSocket(viewer.cookie);

    const channelRes = await request(chat.app)
      .post('/api/conversations')
      .set('Cookie', uploader.cookie)
      .send({ type: 'channel', name: '素材库', description: '', emoji: '🖼️', accent: 'sky', isPrivate: true, memberIds: [viewer.user.id] });
    const privateChannel = channelRes.body.conversation as ConversationSummary;

    expect((await request(chat.app).post('/api/uploads').attach('file', TINY_PNG, { filename: 'x.png', contentType: 'image/png' })).status).toBe(401);
    const fakeImage = await request(chat.app)
      .post('/api/uploads')
      .set('Cookie', uploader.cookie)
      .attach('file', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'), {
        filename: 'evil.png',
        contentType: 'image/png',
      });
    expect(fakeImage.status).toBe(415);
    expect(fakeImage.body.error.code).toBe('UNSUPPORTED_FILE_TYPE');

    const disallowed = await request(chat.app)
      .post('/api/uploads')
      .set('Cookie', uploader.cookie)
      .attach('file', Buffer.from('MZ fake executable'), { filename: 'virus.exe', contentType: 'application/x-msdownload' });
    expect(disallowed.status).toBe(415);
    const tooLarge = await request(chat.app)
      .post('/api/uploads')
      .set('Cookie', uploader.cookie)
      .attach('file', Buffer.alloc(1024 * 1024 + 5, 65), { filename: 'big.txt', contentType: 'text/plain' });
    expect(tooLarge.status).toBe(413);
    expect(tooLarge.body.error.code).toBe('FILE_TOO_LARGE');

    const uploaded = await request(chat.app)
      .post('/api/uploads')
      .set('Cookie', uploader.cookie)
      .attach('file', TINY_PNG, { filename: '测试图片.png', contentType: 'image/png' });
    expect(uploaded.status).toBe(201);
    const attachment = uploaded.body.attachment as Attachment;
    expect(attachment.kind).toBe('image');
    expect(attachment.mimeType).toBe('image/png');
    expect(attachment.originalName).toBe('测试图片.png');
    expect(attachment.url).toBe(`/api/attachments/${attachment.id}`);

    const ownerBeforeSend = await request(chat.app).get(attachment.url).set('Cookie', uploader.cookie);
    expect(ownerBeforeSend.status).toBe(200);
    expect(ownerBeforeSend.headers['content-type']).toContain('image/png');
    expect(ownerBeforeSend.headers['x-content-type-options']).toBe('nosniff');
    expect((await request(chat.app).get(attachment.url).set('Cookie', stranger.cookie)).status).toBe(404);

    const sent = await emitAck<Message>(uploaderSocket, SOCKET_EVENTS.MESSAGE_SEND, {
      conversationId: privateChannel.id,
      content: '图片说明',
      attachmentId: attachment.id,
      clientNonce: 'image-message-1',
    });
    expect(sent.ok).toBe(true);
    const imageMessage = (sent as { ok: true; data: Message }).data;
    expect(imageMessage.kind).toBe('image');
    expect(imageMessage.attachment?.id).toBe(attachment.id);
    await viewerSocket.waitFor(SOCKET_EVENTS.MESSAGE_NEW, (item: Message) => item.id === imageMessage.id);
    const viewerDownload = await request(chat.app).get(attachment.url).set('Cookie', viewer.cookie);
    expect(viewerDownload.status).toBe(200);
    expect(viewerDownload.headers['content-security-policy']).toContain("default-src 'none'");
    expect((await request(chat.app).get(attachment.url).set('Cookie', stranger.cookie)).status).toBe(404);

    const reuse = await emitAck<Message>(uploaderSocket, SOCKET_EVENTS.MESSAGE_SEND, {
      conversationId: privateChannel.id,
      content: '复用',
      attachmentId: attachment.id,
      clientNonce: 'image-reuse',
    });
    expect(reuse.ok).toBe(false);
    expect((reuse as { ok: false; error: { code: string } }).error.code).toBe('ATTACHMENT_USED');
    const thief = await emitAck<Message>(viewerSocket, SOCKET_EVENTS.MESSAGE_SEND, {
      conversationId: privateChannel.id,
      content: '盗用',
      attachmentId: attachment.id,
      clientNonce: 'image-thief',
    });
    expect(thief.ok).toBe(false);
    expect((thief as { ok: false; error: { code: string } }).error.code).toBe('ATTACHMENT_FORBIDDEN');

    const textUpload = await request(chat.app)
      .post('/api/uploads')
      .set('Cookie', uploader.cookie)
      .attach('file', Buffer.from('hello 世界\n', 'utf8'), { filename: '说明.md', contentType: 'text/markdown' });
    expect(textUpload.status).toBe(201);
    expect(textUpload.body.attachment.kind).toBe('file');

    const recall = await emitAck<Message>(uploaderSocket, SOCKET_EVENTS.MESSAGE_RECALL, { messageId: imageMessage.id });
    expect(recall.ok).toBe(true);
    expect((await request(chat.app).get(attachment.url).set('Cookie', viewer.cookie)).status).toBe(410);
    expect((await request(chat.app).get(attachment.url).set('Cookie', uploader.cookie)).status).toBe(410);
  });
});
