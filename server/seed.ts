import type { Db } from './db.ts';

type SeedUser = {
  id: string;
  username: string;
  displayName: string;
  emoji: string;
  color: string;
  bio: string;
  status: string;
};

const SEED_USERS: SeedUser[] = [
  {
    id: 'guide',
    username: 'guide',
    displayName: 'X1M 向导',
    emoji: '🛰️',
    color: 'violet',
    bio: '带你熟悉 X1M Chat 的每个角落。',
    status: '随时为你指路',
  },
  {
    id: 'u_lin',
    username: 'lin',
    displayName: '林小满',
    emoji: '🪐',
    color: 'rose',
    bio: '把复杂的产品，做得像呼吸一样自然。',
    status: '正在打磨新提案',
  },
  {
    id: 'u_zhou',
    username: 'zhou',
    displayName: '周予安',
    emoji: '🧩',
    color: 'ocean',
    bio: '全栈工程师，偶尔在深夜写诗。',
    status: '咖啡续命中',
  },
  {
    id: 'u_mika',
    username: 'mika',
    displayName: 'Mika',
    emoji: '🎨',
    color: 'amber',
    bio: '插画师，正在画一只会飞的鲸鱼。',
    status: '在听黑胶唱片',
  },
];

const SEED_CHANNELS = [
  { id: 'c_lobby', slug: 'lobby', name: '大厅', emoji: '🛋️', accent: 'violet', description: '新朋友从这里开始，聊聊近况与灵感。' },
  { id: 'c_design', slug: 'design', name: '设计灵感', emoji: '🎨', accent: 'rose', description: '界面、字体、动效，以及一切让人想说「哇」的细节。' },
  { id: 'c_tech', slug: 'tech', name: '技术茶水间', emoji: '⚡', accent: 'teal', description: '工程实践、踩坑记录与那些值得分享的小工具。' },
  { id: 'c_lounge', slug: 'lounge', name: '深夜电台', emoji: '🌙', accent: 'amber', description: '歌单、电影、书单，以及不想睡的人。' },
];

type SeedMessage = {
  id: string;
  channelId: string;
  senderId: string;
  content: string;
  minutesAgo: number;
  reactions?: { emoji: string; users: string[] }[];
};

const SEED_MESSAGES: SeedMessage[] = [
  {
    id: 'm_seed_01',
    channelId: 'c_lobby',
    senderId: 'guide',
    content: '欢迎来到 X1M Chat 2.0 ✦\n这是一个更轻、更快、更好看的实时聊天空间。左侧是频道与私信，试着发一条消息，或者点开右上角的调色盘换一套皮肤。',
    minutesAgo: 188,
    reactions: [
      { emoji: '🎉', users: ['u_lin', 'u_zhou', 'u_mika'] },
      { emoji: '❤️', users: ['u_lin'] },
    ],
  },
  { id: 'm_seed_02', channelId: 'c_lobby', senderId: 'u_lin', content: '新大厅的配色好舒服！最喜欢晚上切换成「午夜」的感觉。', minutesAgo: 171 },
  { id: 'm_seed_03', channelId: 'c_lobby', senderId: 'u_zhou', content: '已测试：刷新后历史消息都在，文件直接拖进输入框就能发。', minutesAgo: 163, reactions: [{ emoji: '🔥', users: ['guide', 'u_mika'] }] },
  { id: 'm_seed_04', channelId: 'c_lobby', senderId: 'u_mika', content: '那我先占个楼，等会儿画一张新的频道封面 🎨', minutesAgo: 152 },
  { id: 'm_seed_05', channelId: 'c_design', senderId: 'u_lin', content: '这次只做三件事：更克制的留白、更有层次的玻璃材质、以及让人一眼记住的渐变主色。', minutesAgo: 248, reactions: [{ emoji: '👍', users: ['u_mika', 'u_zhou'] }] },
  { id: 'm_seed_06', channelId: 'c_design', senderId: 'u_mika', content: '投「樱花」和「陶土」一票，暖色真的会让聊天变得更亲近。', minutesAgo: 231 },
  { id: 'm_seed_07', channelId: 'c_design', senderId: 'guide', content: '小提示：点击右上角的「成员」按钮，可以展开频道详情和共享文件。', minutesAgo: 218 },
  { id: 'm_seed_08', channelId: 'c_tech', senderId: 'u_zhou', content: '后端现在是 Express 5 + Socket.IO + SQLite，消息、已读、撤回、回应全部由服务端校验。', minutesAgo: 302, reactions: [{ emoji: '💯', users: ['guide', 'u_lin'] }] },
  { id: 'm_seed_09', channelId: 'c_tech', senderId: 'guide', content: '上线清单：身份认证 ✓ 历史持久化 ✓ 文件上传 ✓ PWA 离线外壳 ✓', minutesAgo: 286, reactions: [{ emoji: '💯', users: ['u_zhou'] }] },
  { id: 'm_seed_10', channelId: 'c_tech', senderId: 'u_lin', content: '刚发现快捷键 Ctrl / ⌘ + K 可以打开全局搜索，找历史消息很方便。', minutesAgo: 270 },
  { id: 'm_seed_11', channelId: 'c_lounge', senderId: 'u_mika', content: '今晚的 BGM：一切有轻微鼓点、但不催人睡觉的歌。', minutesAgo: 420, reactions: [{ emoji: '🔥', users: ['u_lin'] }] },
  { id: 'm_seed_12', channelId: 'c_lounge', senderId: 'u_lin', content: '推荐一张适合雨夜的专辑，封面是深蓝色的海。', minutesAgo: 399 },
  { id: 'm_seed_13', channelId: 'c_lounge', senderId: 'u_zhou', content: '已加入今晚歌单。再加一首有吉他泛音的，就完美了。', minutesAgo: 381 },
];

export function seedIfNeeded(db: Db): void {
  const count = (db.prepare('SELECT COUNT(*) AS count FROM users').get() as { count: number }).count;
  if (count > 0) return;

  const now = Date.now();
  const insertUser = db.prepare(`
    INSERT INTO users (id, username, display_name, password_hash, avatar_emoji, avatar_color, bio, status_text, presence, is_guest, is_demo, created_at, last_seen_at)
    VALUES (@id, @username, @displayName, NULL, @emoji, @color, @bio, @status, 'offline', 0, 1, @createdAt, @lastSeenAt)
  `);
  const insertConversation = db.prepare(`
    INSERT INTO conversations (id, type, name, slug, description, emoji, accent, is_private, created_by, created_at)
    VALUES (@id, 'channel', @name, @slug, @description, @emoji, @accent, 0, 'guide', @createdAt)
  `);
  const insertMember = db.prepare(`
    INSERT INTO conversation_members (conversation_id, user_id, role, joined_at, last_read_at)
    VALUES (?, ?, ?, ?, ?)
  `);
  const insertMessage = db.prepare(`
    INSERT INTO messages (id, conversation_id, sender_id, kind, content, created_at)
    VALUES (?, ?, ?, 'text', ?, ?)
  `);
  const insertReaction = db.prepare(`
    INSERT INTO reactions (message_id, user_id, emoji, created_at) VALUES (?, ?, ?, ?)
  `);

  const seed = db.transaction(() => {
    SEED_USERS.forEach((user, index) => {
      insertUser.run({
        ...user,
        createdAt: now - 7 * 86400000 + index * 1000,
        lastSeenAt: now - (index + 1) * 7 * 60000,
      });
    });

    SEED_CHANNELS.forEach((channel, index) => {
      insertConversation.run({ ...channel, createdAt: now - 10 * 86400000 + index * 1000 });
      SEED_USERS.forEach((user, userIndex) => {
        insertMember.run(channel.id, user.id, userIndex === 0 ? 'owner' : 'member', now - 10 * 86400000 + index * 1000, now - 60000);
      });
    });

    SEED_MESSAGES.forEach((message) => {
      const createdAt = now - message.minutesAgo * 60000;
      insertMessage.run(message.id, message.channelId, message.senderId, message.content, createdAt);
      message.reactions?.forEach((reaction, reactionIndex) => {
        reaction.users.forEach((userId, userIndex) => {
          insertReaction.run(message.id, userId, reaction.emoji, createdAt + (reactionIndex * 10 + userIndex + 1) * 1000);
        });
      });
    });
  });

  seed();
}
