import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, unlinkSync } from 'node:fs';
import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import compression from 'compression';
import contentDisposition from 'content-disposition';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import multer from 'multer';
import { Server as SocketServer } from 'socket.io';
import { ZodError } from 'zod';
import {
  clearSessionCookie,
  createRequireAuth,
  createSession,
  destroySessionByToken,
  getAuthUser,
  readSessionCookie,
  resolveRequestSession,
  setSessionCookie,
  verifyPassword,
} from './auth.ts';
import { openDatabase, type Db } from './db.ts';
import { HttpError } from './errors.ts';
import { conversationRoom, createRealtime, type Realtime } from './realtime.ts';
import { seedIfNeeded } from './seed.ts';
import {
  getAttachmentRow,
  getBootstrap,
  getConversationMemberIds,
  getConversationRow,
  getConversationSummary,
  getDiscoverableChannels,
  getMembership,
  getMessagesPage,
  getUserPublic,
  isConversationMember,
  listUsers,
  mapAttachment,
  searchMessages,
  serializeMessage,
} from './store.ts';
import {
  classifyUploadedFile,
  safeExtension,
} from './uploads.ts';
import { createGuestUser, registerUser } from './users.ts';
import {
  createConversationSchema,
  firstIssueMessage,
  loginSchema,
  registerSchema,
  updateChannelSchema,
  updateMeSchema,
} from './validation.ts';
import { DEFAULT_CHANNEL_SLUGS, SOCKET_EVENTS } from '../shared/constants.ts';

const MODULE_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(MODULE_DIR, '..');

export interface ChatServerOptions {
  dataDir?: string;
  serveStatic?: boolean;
  rateLimit?: boolean;
  seed?: boolean;
  uploadLimitBytes?: number;
  secureCookies?: boolean;
}

export interface ChatServer {
  app: express.Express;
  httpServer: HttpServer;
  io: SocketServer;
  realtime: Realtime;
  db: Db;
  dataDir: string;
  uploadsDir: string;
  listen(port?: number, host?: string): Promise<number>;
  close(): Promise<void>;
}

function sendError(res: Response, status: number, code: string, message: string): void {
  res.status(status).json({ error: { code, message } });
}

function paramId(req: Request): string {
  const value = req.params.id;
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

function safeUnlink(filePath: string): void {
  try {
    unlinkSync(filePath);
  } catch {
    // The upload may already have been removed by multer or the OS.
  }
}

function makeSlug(name: string): string {
  const ascii = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  return `${ascii || 'channel'}-${randomBytes(3).toString('hex')}`;
}

export async function createChatServer(options: ChatServerOptions = {}): Promise<ChatServer> {
  const isProduction = process.env.NODE_ENV === 'production';
  const dataDir = resolve(options.dataDir ?? process.env.DATA_DIR ?? join(ROOT_DIR, 'data'));
  const uploadsDir = join(dataDir, 'uploads');
  mkdirSync(uploadsDir, { recursive: true });
  const db = openDatabase(join(dataDir, 'x1m.sqlite'));
  if (options.seed !== false) seedIfNeeded(db);

  const secureCookies = options.secureCookies ?? process.env.COOKIE_SECURE === 'true';
  const configuredOrigins = new Set(
    (process.env.APP_ORIGINS ?? '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
  );
  const isOriginAllowed = (origin: string | undefined, host: string | undefined): boolean => {
    if (!origin) return true;
    try {
      const parsed = new URL(origin);
      if (host && parsed.host === host) return true;
      if (configuredOrigins.has(parsed.origin)) return true;
      if (!isProduction && ['localhost', '127.0.0.1', '::1', '[::1]'].includes(parsed.hostname)) return true;
      return false;
    } catch {
      return false;
    }
  };

  const app = express();
  const httpServer = createServer(app);
  const io = new SocketServer(httpServer, {
    maxHttpBufferSize: 256 * 1024,
    pingTimeout: 60000,
    pingInterval: 25000,
    cors: {
      origin: (origin, callback) => callback(null, !origin || isOriginAllowed(origin, undefined) || !isProduction),
      credentials: true,
      methods: ['GET', 'POST'],
    },
    allowRequest: (req, callback) => {
      callback(null, isOriginAllowed(req.headers.origin, req.headers.host));
    },
  });
  const realtime = createRealtime(db, io);
  const requireAuth = createRequireAuth(db);

  const syncNewUserMemberships = (userId: string) => {
    const rows = db.prepare('SELECT conversation_id FROM conversation_members WHERE user_id = ?').all(userId) as {
      conversation_id: string;
    }[];
    for (const row of rows) realtime.syncConversationMembers(row.conversation_id);
  };

  app.disable('x-powered-by');
  if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'blob:'],
          fontSrc: ["'self'", 'data:'],
          connectSrc: ["'self'", 'ws:', 'wss:'],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
          // Only emit HSTS / automatic HTTPS upgrades when the deployment is actually served over TLS.
          upgradeInsecureRequests: null,
        },
      },
      crossOriginEmbedderPolicy: false,
      crossOriginOpenerPolicy: secureCookies ? { policy: 'same-origin' } : false,
      crossOriginResourcePolicy: { policy: 'same-origin' },
      strictTransportSecurity: secureCookies ? undefined : false,
    }),
  );
  app.use(compression());
  app.use(cookieParser());
  app.use(express.json({ limit: '256kb' }));
  app.use(express.urlencoded({ extended: false, limit: '256kb' }));

  // Same-origin / configured-origin guard for cookie-authenticated mutations.
  app.use('/api', (req, _res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      next();
      return;
    }
    if (!isOriginAllowed(req.headers.origin, req.headers.host)) {
      next(new HttpError(403, 'ORIGIN_NOT_ALLOWED', '请求来源不被允许'));
      return;
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, name: 'x1m-chat', version: '2.0.0', time: Date.now() });
  });

  if (options.rateLimit !== false) {
    const limiterOptions = {
      standardHeaders: 'draft-8' as const,
      legacyHeaders: false,
      handler: (_req: Request, res: Response) =>
        sendError(res, 429, 'RATE_LIMITED', '操作太频繁了，请稍后再试'),
    };
    const apiLimiter = rateLimit({ windowMs: 60 * 1000, limit: 600, ...limiterOptions });
    const authLimiter = rateLimit({ windowMs: 10 * 60 * 1000, limit: 50, ...limiterOptions });
    const uploadLimiter = rateLimit({ windowMs: 60 * 1000, limit: 60, ...limiterOptions });
    app.use('/api', apiLimiter);
    app.use('/api/auth', authLimiter);
    app.post('/api/uploads', uploadLimiter);
  }

  // ---------------------------------------------------------------------------
  // Authentication & profile
  // ---------------------------------------------------------------------------

  app.post('/api/auth/register', async (req, res) => {
    const input = registerSchema.parse(req.body);
    const user = await registerUser(db, input);
    const session = createSession(db, user.id);
    setSessionCookie(res, session.token, secureCookies);
    syncNewUserMemberships(user.id);
    res.status(201).json({ user });
  });

  app.post('/api/auth/login', async (req, res) => {
    const input = loginSchema.parse(req.body);
    const username = input.username.trim().toLowerCase();
    const row = db.prepare('SELECT id, password_hash FROM users WHERE username = ?').get(username) as
      | { id: string; password_hash: string | null }
      | undefined;
    const valid = row?.password_hash ? await verifyPassword(input.password, row.password_hash) : false;
    if (!row || !valid) throw new HttpError(401, 'INVALID_CREDENTIALS', '用户名或密码不正确');
    const session = createSession(db, row.id);
    setSessionCookie(res, session.token, secureCookies);
    const user = getBootstrap(db, row.id).user;
    res.json({ user });
  });

  app.post('/api/auth/guest', (_req, res) => {
    const user = createGuestUser(db);
    const session = createSession(db, user.id);
    setSessionCookie(res, session.token, secureCookies);
    syncNewUserMemberships(user.id);
    res.status(201).json({ user });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = readSessionCookie(req);
    const session = resolveRequestSession(db, req);
    if (session) realtime.disconnectSession(session.user.id, session.tokenHash);
    destroySessionByToken(db, token);
    clearSessionCookie(res, secureCookies);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (_req, res) => {
    res.json({ user: getAuthUser(res) });
  });

  app.get('/api/auth/session', (req, res) => {
    const session = resolveRequestSession(db, req);
    res.json({ authenticated: Boolean(session), user: session?.user ?? null });
  });

  app.get('/api/bootstrap', requireAuth, (_req, res) => {
    res.json(getBootstrap(db, getAuthUser(res).id));
  });

  app.patch('/api/me', requireAuth, (req, res) => {
    const user = getAuthUser(res);
    const input = updateMeSchema.parse(req.body);
    const columns: string[] = [];
    const values: unknown[] = [];
    const mapping: Record<string, string> = {
      displayName: 'display_name',
      avatarEmoji: 'avatar_emoji',
      avatarColor: 'avatar_color',
      bio: 'bio',
      statusText: 'status_text',
      theme: 'theme',
      density: 'density',
      notificationsEnabled: 'notifications_enabled',
      soundEnabled: 'sound_enabled',
      presence: 'presence',
    };
    for (const [key, value] of Object.entries(input)) {
      if (value === undefined) continue;
      columns.push(`${mapping[key]} = ?`);
      values.push(typeof value === 'boolean' ? (value ? 1 : 0) : value);
    }
    if (columns.length > 0) {
      db.prepare(`UPDATE users SET ${columns.join(', ')} WHERE id = ?`).run(...values, user.id);
      realtime.broadcastUserUpdate(user.id);
    }
    const updated = getBootstrap(db, user.id).user;
    res.json({ user: updated });
  });

  // ---------------------------------------------------------------------------
  // Directory & conversations
  // ---------------------------------------------------------------------------

  app.get('/api/users', requireAuth, (_req, res) => {
    res.json({ users: listUsers(db) });
  });

  app.get('/api/discover', requireAuth, (_req, res) => {
    res.json({ channels: getDiscoverableChannels(db, getAuthUser(res).id) });
  });

  app.post('/api/conversations', requireAuth, (req, res) => {
    const user = getAuthUser(res);
    const input = createConversationSchema.parse(req.body);
    if (input.type === 'dm') {
      if (input.userId === user.id) throw new HttpError(400, 'CANNOT_DM_SELF', '不能给自己发私信');
      const target = getUserPublic(db, input.userId);
      if (!target) throw new HttpError(404, 'USER_NOT_FOUND', '用户不存在');
      const dmKey = [user.id, target.id].sort().join(':');
      let existing = db.prepare('SELECT id FROM conversations WHERE dm_key = ?').get(dmKey) as { id: string } | undefined;
      let created = false;
      const now = Date.now();
      db.transaction(() => {
        if (!existing) {
          const id = randomUUID();
          db.prepare(
            `INSERT INTO conversations (id, type, name, slug, description, emoji, accent, is_private, dm_key, created_by, created_at)
             VALUES (?, 'dm', '', NULL, '', '💬', 'violet', 1, ?, ?, ?)`,
          ).run(id, dmKey, user.id, now);
          existing = { id };
          created = true;
        }
        const insert = db.prepare(
          `INSERT OR IGNORE INTO conversation_members (conversation_id, user_id, role, joined_at, last_read_at)
           VALUES (?, ?, 'member', ?, ?)`,
        );
        insert.run(existing.id, user.id, now, now);
        insert.run(existing.id, target.id, now, now);
      })();
      const conversationId = existing!.id;
      realtime.joinUserToConversation(user.id, conversationId);
      realtime.joinUserToConversation(target.id, conversationId);
      realtime.syncUser(user.id);
      realtime.syncUser(target.id);
      const summary = getConversationSummary(db, conversationId, user.id);
      if (!summary) throw new HttpError(500, 'INTERNAL_ERROR', '创建私信失败');
      res.status(created ? 201 : 200).json({ conversation: summary });
      return;
    }

    const requestedIds = Array.from(new Set(input.memberIds)).filter((id) => id !== user.id);
    const validMembers: { id: string }[] =
      requestedIds.length > 0
        ? (db
            .prepare(`SELECT id FROM users WHERE id IN (${requestedIds.map(() => '?').join(',')})`)
            .all(...requestedIds) as { id: string }[])
        : [];
    const now = Date.now();
    const conversationId = randomUUID();
    const slug = makeSlug(input.name);
    db.transaction(() => {
      db.prepare(
        `INSERT INTO conversations (id, type, name, slug, description, emoji, accent, is_private, dm_key, created_by, created_at)
         VALUES (?, 'channel', ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
      ).run(conversationId, input.name, slug, input.description, input.emoji, input.accent, input.isPrivate ? 1 : 0, user.id, now);
      const insert = db.prepare(
        `INSERT INTO conversation_members (conversation_id, user_id, role, joined_at, last_read_at) VALUES (?, ?, ?, ?, ?)`,
      );
      insert.run(conversationId, user.id, 'owner', now, now);
      for (const member of validMembers) insert.run(conversationId, member.id, 'member', now, now);
      db.prepare(
        `INSERT INTO messages (id, conversation_id, sender_id, kind, content, created_at)
         VALUES (?, ?, ?, 'system', ?, ?)`,
      ).run(randomUUID(), conversationId, user.id, `${user.displayName} 创建了频道「${input.name}」`, now);
    })();

    const memberIds = [user.id, ...validMembers.map((member) => member.id)];
    for (const memberId of memberIds) realtime.joinUserToConversation(memberId, conversationId);
    const summary = getConversationSummary(db, conversationId, user.id);
    for (const memberId of memberIds) realtime.syncUser(memberId);
    if (summary?.lastMessage) io.to(conversationRoom(conversationId)).emit(SOCKET_EVENTS.MESSAGE_NEW, summary.lastMessage);
    res.status(201).json({ conversation: summary });
  });

  app.patch('/api/conversations/:id', requireAuth, (req, res) => {
    const user = getAuthUser(res);
    const conversationId = paramId(req);
    const conversation = getConversationRow(db, conversationId);
    if (!conversation) throw new HttpError(404, 'CONVERSATION_NOT_FOUND', '对话不存在');
    if (conversation.type !== 'channel') throw new HttpError(400, 'NOT_A_CHANNEL', '只有频道可以编辑资料');
    const membership = getMembership(db, conversationId, user.id);
    if (!membership) throw new HttpError(403, 'NOT_A_MEMBER', '你不是该频道的成员');
    if (membership.role === 'member') throw new HttpError(403, 'FORBIDDEN', '只有频道创建者或管理员可以编辑频道');
    const input = updateChannelSchema.parse(req.body);
    const columns: string[] = [];
    const values: unknown[] = [];
    for (const key of ['name', 'description', 'emoji', 'accent'] as const) {
      const value = input[key];
      if (value === undefined) continue;
      columns.push(`${key} = ?`);
      values.push(value);
    }
    if (columns.length > 0) {
      db.prepare(`UPDATE conversations SET ${columns.join(', ')} WHERE id = ?`).run(...values, conversationId);
      for (const memberId of getConversationMemberIds(db, conversationId)) realtime.syncUser(memberId);
    }
    res.json({ conversation: getConversationSummary(db, conversationId, user.id) });
  });

  app.delete('/api/conversations/:id', requireAuth, (req, res) => {
    const user = getAuthUser(res);
    const conversationId = paramId(req);
    const conversation = getConversationRow(db, conversationId);
    if (!conversation) throw new HttpError(404, 'CONVERSATION_NOT_FOUND', '对话不存在');
    if (conversation.type !== 'channel') throw new HttpError(400, 'NOT_A_CHANNEL', '只有频道可以删除');
    if (conversation.slug && (DEFAULT_CHANNEL_SLUGS as readonly string[]).includes(conversation.slug)) {
      throw new HttpError(400, 'DEFAULT_CHANNEL', '默认频道不能删除');
    }
    const membership = getMembership(db, conversationId, user.id);
    if (!membership || membership.role !== 'owner') {
      throw new HttpError(403, 'FORBIDDEN', '只有频道创建者可以删除频道');
    }
    const memberIds = getConversationMemberIds(db, conversationId);
    realtime.removeConversationForUsers(memberIds, conversationId);
    db.prepare('DELETE FROM conversations WHERE id = ?').run(conversationId);
    res.json({ ok: true });
  });

  app.post('/api/conversations/:id/join', requireAuth, (req, res) => {
    const user = getAuthUser(res);
    const conversationId = paramId(req);
    const conversation = getConversationRow(db, conversationId);
    if (!conversation || conversation.type !== 'channel') throw new HttpError(404, 'CONVERSATION_NOT_FOUND', '频道不存在');
    if (conversation.is_private) throw new HttpError(403, 'PRIVATE_CHANNEL', '私有频道只能通过邀请加入');
    if (isConversationMember(db, conversationId, user.id)) {
      res.json({ conversation: getConversationSummary(db, conversationId, user.id) });
      return;
    }
    const now = Date.now();
    db.transaction(() => {
      db.prepare(
        `INSERT INTO conversation_members (conversation_id, user_id, role, joined_at, last_read_at) VALUES (?, ?, 'member', ?, ?)`,
      ).run(conversationId, user.id, now, now);
      db.prepare(
        `INSERT INTO messages (id, conversation_id, sender_id, kind, content, created_at)
         VALUES (?, ?, ?, 'system', ?, ?)`,
      ).run(randomUUID(), conversationId, user.id, `${user.displayName} 加入了频道`, now);
    })();
    realtime.joinUserToConversation(user.id, conversationId);
    const summary = getConversationSummary(db, conversationId, user.id);
    realtime.syncUser(user.id);
    if (summary?.lastMessage) io.to(conversationRoom(conversationId)).emit(SOCKET_EVENTS.MESSAGE_NEW, summary.lastMessage);
    res.json({ conversation: summary });
  });

  app.post('/api/conversations/:id/leave', requireAuth, (req, res) => {
    const user = getAuthUser(res);
    const conversationId = paramId(req);
    const conversation = getConversationRow(db, conversationId);
    if (!conversation || conversation.type !== 'channel') throw new HttpError(404, 'CONVERSATION_NOT_FOUND', '频道不存在');
    const membership = getMembership(db, conversationId, user.id);
    if (!membership) throw new HttpError(403, 'NOT_A_MEMBER', '你不是该频道的成员');
    if (membership.role === 'owner') throw new HttpError(400, 'OWNER_CANNOT_LEAVE', '频道创建者不能直接退出，请删除频道');
    const now = Date.now();
    db.transaction(() => {
      db.prepare('DELETE FROM conversation_members WHERE conversation_id = ? AND user_id = ?').run(conversationId, user.id);
      db.prepare(
        `INSERT INTO messages (id, conversation_id, sender_id, kind, content, created_at)
         VALUES (?, ?, ?, 'system', ?, ?)`,
      ).run(randomUUID(), conversationId, user.id, `${user.displayName} 退出了频道`, now);
    })();
    realtime.leaveUserFromConversation(user.id, conversationId);
    const last = db
      .prepare('SELECT id FROM messages WHERE conversation_id = ? ORDER BY created_at DESC, id DESC LIMIT 1')
      .get(conversationId) as { id: string } | undefined;
    const message = last ? serializeMessage(db, last.id) : null;
    if (message) io.to(conversationRoom(conversationId)).emit(SOCKET_EVENTS.MESSAGE_NEW, message);
    realtime.syncUser(user.id);
    res.json({ ok: true });
  });

  app.get('/api/conversations/:id/messages', requireAuth, (req, res) => {
    const user = getAuthUser(res);
    const conversationId = paramId(req);
    if (!getConversationRow(db, conversationId)) throw new HttpError(404, 'CONVERSATION_NOT_FOUND', '对话不存在');
    if (!isConversationMember(db, conversationId, user.id)) throw new HttpError(403, 'NOT_A_MEMBER', '你不是该对话的成员');
    const cursor = typeof req.query.cursor === 'string' && req.query.cursor ? req.query.cursor : null;
    const rawLimit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 40;
    const limit = Number.isFinite(rawLimit) ? rawLimit : 40;
    res.json(getMessagesPage(db, conversationId, cursor, limit));
  });

  app.get('/api/search', requireAuth, (req, res) => {
    const user = getAuthUser(res);
    const query = typeof req.query.q === 'string' ? req.query.q.slice(0, 100) : '';
    res.json({ results: searchMessages(db, user.id, query) });
  });

  // ---------------------------------------------------------------------------
  // Uploads & attachments
  // ---------------------------------------------------------------------------

  const maxUploadBytes = options.uploadLimitBytes ?? Number(process.env.MAX_UPLOAD_MB || 20) * 1024 * 1024;
  const upload = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, callback) => callback(null, uploadsDir),
      filename: (_req, file, callback) => callback(null, `${randomUUID()}${safeExtension(file.originalname)}`),
    }),
    limits: { fileSize: maxUploadBytes, files: 1 },
  });

  app.post('/api/uploads', requireAuth, upload.single('file'), async (req, res) => {
    const user = getAuthUser(res);
    const file = req.file;
    if (!file) throw new HttpError(400, 'NO_FILE', '请选择要上传的文件');
    try {
      const classified = await classifyUploadedFile(file);
      const id = randomUUID();
      const now = Date.now();
      db.prepare(
        `INSERT INTO attachments (id, owner_id, original_name, mime_type, size, storage_name, kind, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(id, user.id, classified.originalName, classified.mimeType, file.size, file.filename, classified.kind, now);
      const row = getAttachmentRow(db, id);
      if (!row) throw new HttpError(500, 'INTERNAL_ERROR', '保存附件失败');
      res.status(201).json({ attachment: mapAttachment(row) });
    } catch (error) {
      safeUnlink(file.path);
      throw error;
    }
  });

  app.get('/api/attachments/:id', requireAuth, (req, res) => {
    const user = getAuthUser(res);
    const row = getAttachmentRow(db, paramId(req));
    if (!row) throw new HttpError(404, 'ATTACHMENT_NOT_FOUND', '附件不存在');
    const linked = db
      .prepare('SELECT conversation_id, recalled_at FROM messages WHERE attachment_id = ? LIMIT 1')
      .get(row.id) as { conversation_id: string; recalled_at: number | null } | undefined;
    if (linked) {
      if (linked.recalled_at !== null) throw new HttpError(410, 'ATTACHMENT_RECALLED', '原消息已撤回');
      if (!isConversationMember(db, linked.conversation_id, user.id)) {
        throw new HttpError(404, 'ATTACHMENT_NOT_FOUND', '附件不存在');
      }
    } else if (row.owner_id !== user.id) {
      throw new HttpError(404, 'ATTACHMENT_NOT_FOUND', '附件不存在');
    }
    const filePath = resolve(uploadsDir, row.storage_name);
    if (!existsSync(filePath)) throw new HttpError(404, 'ATTACHMENT_NOT_FOUND', '附件文件不存在');
    res.setHeader(
      'Content-Type',
      row.mime_type.startsWith('text/') || row.mime_type === 'application/json'
        ? `${row.mime_type}; charset=utf-8`
        : row.mime_type,
    );
    res.setHeader('Content-Disposition', contentDisposition(row.original_name, { type: row.kind === 'image' ? 'inline' : 'attachment' }));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Cache-Control', 'private, max-age=86400, immutable');
    res.sendFile(filePath);
  });

  // ---------------------------------------------------------------------------
  // Static frontend (production build)
  // ---------------------------------------------------------------------------

  app.use('/api', (_req, res) => {
    sendError(res, 404, 'NOT_FOUND', '接口不存在');
  });

  const shouldServeStatic = options.serveStatic ?? isProduction;
  const distDir = join(ROOT_DIR, 'dist');
  if (shouldServeStatic) {
    if (!existsSync(join(distDir, 'index.html'))) {
      console.warn('[server] dist/index.html not found. Run "npm run build" first.');
    } else {
      app.use(
        '/assets',
        express.static(join(distDir, 'assets'), {
          immutable: true,
          maxAge: '1y',
          index: false,
        }),
      );
      app.use(
        express.static(distDir, {
          index: false,
          maxAge: '1h',
          setHeaders: (res, filePath) => {
            if (filePath.endsWith('sw.js') || filePath.endsWith('index.html')) {
              res.setHeader('Cache-Control', 'no-cache');
            }
          },
        }),
      );
      app.get(/^(?!\/api(?:\/|$)|\/socket\.io(?:\/|$)).*/, (_req, res) => {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(join(distDir, 'index.html'));
      });
    }
  }

  app.use((req, res) => {
    if (req.path.startsWith('/api')) {
      sendError(res, 404, 'NOT_FOUND', '接口不存在');
      return;
    }
    res.status(404).type('text/plain').send('Not Found');
  });

  // Unified error handler.
  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (res.headersSent) return;
    if (error instanceof HttpError) {
      sendError(res, error.status, error.code, error.message);
      return;
    }
    if (error instanceof ZodError) {
      sendError(res, 400, 'VALIDATION_ERROR', firstIssueMessage(error));
      return;
    }
    if (error instanceof multer.MulterError) {
      if (error.code === 'LIMIT_FILE_SIZE') {
        sendError(res, 413, 'FILE_TOO_LARGE', `文件超过 ${Math.round(maxUploadBytes / 1024 / 1024)} MB 上限`);
        return;
      }
      sendError(res, 400, 'UPLOAD_ERROR', '文件上传失败');
      return;
    }
    if (error instanceof SyntaxError && 'status' in error && (error as SyntaxError & { status?: number }).status === 400) {
      sendError(res, 400, 'INVALID_JSON', '请求内容不是有效的 JSON');
      return;
    }
    console.error('[server] unhandled error:', error);
    sendError(res, 500, 'INTERNAL_ERROR', '服务器开小差了，请稍后再试');
  });

  let closed = false;
  return {
    app,
    httpServer,
    io,
    realtime,
    db,
    dataDir,
    uploadsDir,
    listen(port = Number(process.env.PORT || 3001), host = process.env.HOST || '0.0.0.0') {
      return new Promise<number>((resolvePromise, reject) => {
        const onError = (error: Error) => reject(error);
        httpServer.once('error', onError);
        httpServer.listen(port, host, () => {
          httpServer.off('error', onError);
          const address = httpServer.address() as AddressInfo;
          resolvePromise(address.port);
        });
      });
    },
    async close() {
      if (closed) return;
      closed = true;
      realtime.disconnectAll();
      await new Promise<void>((resolvePromise) => {
        io.close(() => resolvePromise());
      });
      if (httpServer.listening) {
        await new Promise<void>((resolvePromise, reject) => {
          httpServer.close((error) => (error ? reject(error) : resolvePromise()));
        });
      }
      db.close();
    },
  };
}
