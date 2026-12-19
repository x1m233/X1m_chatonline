import { z } from 'zod';
import {
  AVATAR_COLORS,
  AVATAR_EMOJIS,
  CHANNEL_ACCENTS,
  DENSITIES,
  MESSAGE_MAX_LENGTH,
  REACTION_EMOJIS,
  THEME_IDS,
} from '../shared/constants.ts';

const noControlChars = (value: string) =>
  !Array.from(value).some((char) => {
    const code = char.codePointAt(0) ?? 0;
    return (code < 32 && char !== '\n') || code === 127;
  });

const safeText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine(noControlChars, '包含无效字符');

const emojiList = z.enum(AVATAR_EMOJIS as unknown as [string, ...string[]]);
const colorList = z.enum(AVATAR_COLORS as unknown as [string, ...string[]]);
const accentList = z.enum(CHANNEL_ACCENTS as unknown as [string, ...string[]]);
const themeList = z.enum(THEME_IDS as [string, ...string[]]);
const densityList = z.enum(DENSITIES as [string, ...string[]]);
const reactionList = z.enum(REACTION_EMOJIS as unknown as [string, ...string[]]);
const idString = z.string().trim().min(1).max(80);

export const registerSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, '用户名至少 3 个字符')
    .max(20, '用户名最多 20 个字符')
    .regex(/^[a-zA-Z0-9_]+$/, '用户名只能包含字母、数字和下划线'),
  displayName: z
    .string()
    .trim()
    .min(1, '昵称不能为空')
    .max(24, '昵称最多 24 个字符')
    .refine(noControlChars, '昵称包含无效字符'),
  password: z.string().min(8, '密码至少 8 位').max(128, '密码过长'),
});

export const loginSchema = z.object({
  username: z.string().trim().min(1).max(40),
  password: z.string().min(1).max(128),
});

export const updateMeSchema = z
  .object({
    displayName: z
      .string()
      .trim()
      .min(1, '昵称不能为空')
      .max(24, '昵称最多 24 个字符')
      .refine(noControlChars, '昵称包含无效字符')
      .optional(),
    avatarEmoji: emojiList.optional(),
    avatarColor: colorList.optional(),
    bio: safeText(160).optional(),
    statusText: safeText(60).optional(),
    theme: themeList.optional(),
    density: densityList.optional(),
    notificationsEnabled: z.boolean().optional(),
    soundEnabled: z.boolean().optional(),
    presence: z.enum(['online', 'away', 'dnd']).optional(),
  })
  .strict();

const channelName = z
  .string()
  .trim()
  .min(1, '频道名称不能为空')
  .max(28, '频道名称最多 28 个字符')
  .refine(noControlChars, '频道名称包含无效字符');

const channelDescription = safeText(160);
const channelEmoji = z
  .string()
  .trim()
  .min(1)
  .max(8)
  .refine((value) => Array.from(value).length <= 4, '频道图标过长');

export const createConversationSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('dm'), userId: idString }),
  z.object({
    type: z.literal('channel'),
    name: channelName,
    description: channelDescription.default(''),
    emoji: channelEmoji.default('💬'),
    accent: accentList.default('violet'),
    isPrivate: z.boolean().default(false),
    memberIds: z.array(idString).max(80).default([]),
  }),
]);

export const updateChannelSchema = z
  .object({
    name: channelName.optional(),
    description: channelDescription.optional(),
    emoji: channelEmoji.optional(),
    accent: accentList.optional(),
  })
  .strict();

export const sendMessageSchema = z.object({
  conversationId: idString,
  content: z.string().max(MESSAGE_MAX_LENGTH * 2).default(''),
  attachmentId: idString.nullable().optional(),
  replyToId: idString.nullable().optional(),
  clientNonce: z.string().trim().min(1).max(80),
});

export const editMessageSchema = z.object({
  messageId: idString,
  content: z.string().min(1).max(MESSAGE_MAX_LENGTH * 2),
});

export const recallMessageSchema = z.object({ messageId: idString });
export const reactionToggleSchema = z.object({ messageId: idString, emoji: reactionList });
export const readConversationSchema = z.object({ conversationId: idString });
export const typingSchema = z.object({ conversationId: idString });
export const presenceSetSchema = z.object({ presence: z.enum(['online', 'away', 'dnd']) });

export function firstIssueMessage(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return '输入内容不符合要求';
  return issue.message || '输入内容不符合要求';
}
