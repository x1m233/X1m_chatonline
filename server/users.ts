import { randomBytes, randomUUID } from 'node:crypto';
import type { Db } from './db.ts';
import { hashPassword } from './auth.ts';
import { HttpError } from './errors.ts';
import { getUserMe } from './store.ts';
import { DEFAULT_CHANNEL_SLUGS, LOBBY_SLUG } from '../shared/constants.ts';
import type { UserMe } from '../shared/types.ts';

const RESERVED_USERNAMES = new Set(['guide', 'system', 'admin', 'administrator', 'x1m', 'support', 'root']);
const GUEST_PREFIXES = ['夜航', '拾光', '晚风', '云游', '星尘', '松间', '临海', '听雨', '知夏', '观澜'];
const AVATAR_EMOJIS = ['🌙', '🪐', '🦊', '🐳', '🌿', '🍑', '⚡', '🫧', '🐼', '🦋', '✨', '🧸'];
const AVATAR_COLORS = ['violet', 'ocean', 'rose', 'amber', 'emerald', 'slate', 'coral', 'sky'];

function randomAvatar() {
  return {
    emoji: AVATAR_EMOJIS[Math.floor(Math.random() * AVATAR_EMOJIS.length)] ?? '🌙',
    color: AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)] ?? 'violet',
  };
}

function createWelcomeDm(db: Db, user: { id: string; displayName: string }): void {
  const guide = db.prepare("SELECT id, display_name FROM users WHERE id = 'guide'").get() as
    | { id: string; display_name: string }
    | undefined;
  if (!guide || guide.id === user.id) return;
  const now = Date.now();
  const dmKey = [guide.id, user.id].sort().join(':');
  let conversation = db.prepare('SELECT id FROM conversations WHERE dm_key = ?').get(dmKey) as { id: string } | undefined;
  if (!conversation) {
    const conversationId = randomUUID();
    db.prepare(
      `INSERT INTO conversations (id, type, name, slug, description, emoji, accent, is_private, dm_key, created_by, created_at)
       VALUES (?, 'dm', '', NULL, '', '💬', 'violet', 1, ?, ?, ?)`,
    ).run(conversationId, dmKey, guide.id, now);
    conversation = { id: conversationId };
  }
  db.prepare(
    `INSERT OR IGNORE INTO conversation_members (conversation_id, user_id, role, joined_at, last_read_at)
     VALUES (?, ?, 'owner', ?, ?)`,
  ).run(conversation.id, guide.id, now, now);
  db.prepare(
    `INSERT OR IGNORE INTO conversation_members (conversation_id, user_id, role, joined_at, last_read_at)
     VALUES (?, ?, 'member', ?, 0)`,
  ).run(conversation.id, user.id, now);

  const alreadyWelcomed = db
    .prepare("SELECT 1 FROM messages WHERE conversation_id = ? AND sender_id = 'guide' AND kind = 'text' LIMIT 1")
    .get(conversation.id);
  if (alreadyWelcomed) return;

  const content = [
    `嗨，${user.displayName}！我是 X1M 向导 ✦`,
    '这里有几个上手小提示：',
    '• 在左侧切换频道，或点「＋」发起私聊、创建频道',
    '• 把图片或文件拖进输入框就能发送',
    '• 点开右上角的调色盘，可以切换 6 套主题皮肤',
    '• 按 Ctrl / ⌘ + K 搜索消息与成员',
    '有需要随时在这里找我，祝你聊得开心！',
  ].join('\n');
  db.prepare(
    `INSERT INTO messages (id, conversation_id, sender_id, kind, content, created_at)
     VALUES (?, ?, 'guide', 'text', ?, ?)`,
  ).run(randomUUID(), conversation.id, content, now);
}

function completeUserSetup(db: Db, user: { id: string; displayName: string }): void {
  const now = Date.now();
  const slugs = DEFAULT_CHANNEL_SLUGS.map((slug) => `'${slug}'`).join(',');
  const channels = db.prepare(`SELECT id, slug FROM conversations WHERE slug IN (${slugs})`).all() as {
    id: string;
    slug: string;
  }[];
  const insertMember = db.prepare(
    `INSERT OR IGNORE INTO conversation_members (conversation_id, user_id, role, joined_at, last_read_at)
     VALUES (?, ?, 'member', ?, ?)`,
  );
  for (const channel of channels) {
    insertMember.run(channel.id, user.id, now, channel.slug === LOBBY_SLUG ? 0 : now);
  }
  createWelcomeDm(db, user);
}

export async function registerUser(db: Db, input: { username: string; displayName: string; password: string }): Promise<UserMe> {
  const username = input.username.trim().toLowerCase();
  const displayName = input.displayName.trim();
  if (RESERVED_USERNAMES.has(username)) {
    throw new HttpError(409, 'USERNAME_TAKEN', '这个用户名已被保留，请换一个');
  }
  const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
  if (existing) throw new HttpError(409, 'USERNAME_TAKEN', '这个用户名已经被使用');
  const passwordHash = await hashPassword(input.password);
  const id = randomUUID();
  const now = Date.now();
  const avatar = randomAvatar();
  try {
    db.transaction(() => {
      db.prepare(
        `INSERT INTO users (id, username, display_name, password_hash, avatar_emoji, avatar_color, bio, status_text,
                            presence, theme, density, notifications_enabled, sound_enabled, is_guest, is_demo, created_at, last_seen_at)
         VALUES (?, ?, ?, ?, ?, ?, '', '', 'offline', 'aurora', 'comfortable', 1, 1, 0, 0, ?, ?)`,
      ).run(id, username, displayName, passwordHash, avatar.emoji, avatar.color, now, now);
      completeUserSetup(db, { id, displayName });
    })();
  } catch (error) {
    if (error instanceof Error && /UNIQUE constraint failed: users\.username/.test(error.message)) {
      throw new HttpError(409, 'USERNAME_TAKEN', '这个用户名已经被使用');
    }
    throw error;
  }
  const user = getUserMe(db, id);
  if (!user) throw new HttpError(500, 'INTERNAL_ERROR', '创建账号失败');
  return user;
}

export function createGuestUser(db: Db): UserMe {
  const suffix = randomBytes(3).toString('hex');
  const username = `guest_${suffix}`;
  const displayName = `${GUEST_PREFIXES[Math.floor(Math.random() * GUEST_PREFIXES.length)]}访客 ${parseInt(suffix.slice(0, 2), 16) % 900 + 100}`;
  const id = randomUUID();
  const now = Date.now();
  const avatar = randomAvatar();
  db.transaction(() => {
    db.prepare(
      `INSERT INTO users (id, username, display_name, password_hash, avatar_emoji, avatar_color, bio, status_text,
                          presence, theme, density, notifications_enabled, sound_enabled, is_guest, is_demo, created_at, last_seen_at)
       VALUES (?, ?, ?, NULL, ?, ?, '来随便逛逛，看看这里的新鲜事。', '', 'offline', 'aurora', 'comfortable', 1, 1, 1, 0, ?, ?)`,
    ).run(id, username, displayName, avatar.emoji, avatar.color, now, now);
    completeUserSetup(db, { id, displayName });
  })();
  const user = getUserMe(db, id);
  if (!user) throw new HttpError(500, 'INTERNAL_ERROR', '创建访客账号失败');
  return user;
}
