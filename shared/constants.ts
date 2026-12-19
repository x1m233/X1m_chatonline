import type { Density, ThemeId } from './types';

export const APP_NAME = 'X1M Chat';
export const MESSAGE_MAX_LENGTH = 4000;
export const RECALL_WINDOW_MS = 2 * 60 * 1000;
export const SESSION_DAYS = 30;
export const DEFAULT_CHANNEL_SLUGS = ['lobby', 'design', 'tech', 'lounge'] as const;
export const LOBBY_SLUG = 'lobby';

export const THEME_IDS: ThemeId[] = ['aurora', 'midnight', 'sakura', 'moss', 'neon', 'clay'];
export const DENSITIES: Density[] = ['comfortable', 'compact'];

export const AVATAR_EMOJIS = [
  '🌙', '🪐', '🧩', '🎨', '🦊', '🐳', '🌿', '🍑', '⚡', '🛰️',
  '☕', '🍓', '🌻', '🫧', '🐼', '🦋', '🔥', '✨', '🎧', '🧸',
] as const;

export const AVATAR_COLORS = [
  'violet', 'ocean', 'rose', 'amber', 'emerald', 'slate', 'coral', 'sky',
] as const;

export const CHANNEL_ACCENTS = [
  'violet', 'rose', 'teal', 'amber', 'sky', 'emerald', 'coral', 'indigo',
] as const;

export const CHANNEL_EMOJIS = [
  '💬', '🛋️', '🎨', '⚡', '🌙', '🚀', '🧠', '🎧', '📚', '🌿',
  '🍜', '🎮', '🎬', '🧪', '💡', '🌍', '📸', '🏕️', '🪩', '🫶',
] as const;

export const REACTION_EMOJIS = ['👍', '❤️', '😂', '🎉', '🔥', '👀', '😮', '🙏'] as const;

export const EMOJI_GROUPS: { id: string; label: string; emojis: string[] }[] = [
  {
    id: 'smileys',
    label: '心情',
    emojis: ['😀', '😄', '😁', '😂', '🤣', '😊', '😇', '🙂', '😉', '😍', '🥰', '😘', '😋', '😜', '🤪', '🤨', '🧐', '🤓', '😎', '🥳', '🤩', '🥹', '😢', '😭', '😤', '😡', '🤯', '😴', '🥱', '🤔', '🤭', '🫢'],
  },
  {
    id: 'gestures',
    label: '手势',
    emojis: ['👍', '👎', '👏', '🙌', '🙏', '🤝', '👌', '✌️', '🤞', '🫰', '💪', '👀', '🫶', '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '💯', '✨', '🔥', '🎉', '🎊', '🌟', '💫', '💥'],
  },
  {
    id: 'life',
    label: '生活',
    emojis: ['☕', '🍵', '🧋', '🍓', '🍑', '🍰', '🍜', '🍕', '🌙', '🌞', '🌈', '🌻', '🌿', '🪴', '🌊', '🏔️', '🎧', '🎵', '🎸', '🎮', '🎬', '📚', '✏️', '💻', '📱', '📸', '🛰️', '🚀', '🪐', '🫧'],
  },
];

export const SOCKET_EVENTS = {
  MESSAGE_SEND: 'message:send',
  MESSAGE_EDIT: 'message:edit',
  MESSAGE_RECALL: 'message:recall',
  MESSAGE_NEW: 'message:new',
  MESSAGE_UPDATED: 'message:updated',
  REACTION_TOGGLE: 'reaction:toggle',
  CONVERSATION_READ: 'conversation:read',
  CONVERSATION_SYNC: 'conversation:sync',
  CONVERSATION_REMOVED: 'conversation:removed',
  TYPING_START: 'typing:start',
  TYPING_STOP: 'typing:stop',
  TYPING_UPDATE: 'typing:update',
  READ_UPDATE: 'conversation:read:update',
  PRESENCE_SET: 'presence:set',
  USER_UPDATED: 'user:updated',
} as const;
