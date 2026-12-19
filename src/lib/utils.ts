import clsx, { type ClassValue } from 'clsx';
import type { Attachment, LocalMessage, Message, Presence, UserPublic } from '@shared/types';

export const cn = (...inputs: ClassValue[]) => clsx(inputs);

export const ACCENT_HEX: Record<string, string> = {
  violet: '#7c6cf6',
  rose: '#ec5b8f',
  teal: '#14b8a6',
  amber: '#f0a43a',
  sky: '#38a8f5',
  emerald: '#22b573',
  coral: '#f0725c',
  indigo: '#5b6cf5',
  ocean: '#3b82f6',
};

export function accentHex(value: string): string {
  return ACCENT_HEX[value] ?? ACCENT_HEX.violet;
}

export function createNonce(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export function formatClock(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
}

export function dateKey(timestamp: number): string {
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

export function formatDayLabel(timestamp: number): string {
  const date = new Date(timestamp);
  const today = new Date();
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const diffDays = Math.round((todayStart.getTime() - start.getTime()) / 86400000);
  if (diffDays === 0) return '今天';
  if (diffDays === 1) return '昨天';
  const year = date.getFullYear() === today.getFullYear() ? '' : `${date.getFullYear()}年`;
  return `${year}${date.getMonth() + 1}月${date.getDate()}日`;
}

export function formatLastSeen(timestamp: number, presence: Presence): string {
  if (presence === 'online') return '在线';
  if (presence === 'dnd') return '请勿打扰';
  if (presence === 'away') return '暂离';
  const diff = Math.max(0, Date.now() - timestamp);
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return '刚刚在线';
  if (minutes < 60) return `${minutes} 分钟前在线`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小时前在线`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} 天前在线`;
  return `${new Date(timestamp).getMonth() + 1} 月 ${new Date(timestamp).getDate()} 日在线`;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(bytes < 10485760 ? 1 : 0)} MB`;
}

export function fileTypeLabel(mime: string, name = ''): string {
  const lower = `${mime} ${name}`.toLowerCase();
  if (mime.startsWith('image/')) return '图片';
  if (mime.startsWith('video/')) return '视频';
  if (mime.startsWith('audio/')) return '音频';
  if (mime.includes('pdf') || lower.endsWith('.pdf')) return 'PDF 文档';
  if (/\.(docx?|doc)$/.test(lower) || mime.includes('word')) return 'Word 文档';
  if (/\.(xlsx?|xls|csv)$/.test(lower) || mime.includes('sheet') || mime.includes('excel')) return '表格';
  if (/\.(pptx?|ppt)$/.test(lower) || mime.includes('presentation')) return '演示文稿';
  if (/zip|compressed/.test(lower) || lower.endsWith('.zip')) return '压缩包';
  if (/json|\.md|text\//.test(lower)) return '文本文件';
  return '文件';
}

export function messagePreviewText(message: Message | LocalMessage, currentUserId: string): string {
  if (message.recalledAt) return '消息已撤回';
  if (message.kind === 'system') return message.content;
  if (message.attachment) {
    if (message.attachment.kind === 'image') return message.content ? `[图片] ${message.content}` : '[图片]';
    return message.content ? `[文件] ${message.content}` : `[文件] ${message.attachment.originalName}`;
  }
  const single = message.content.replace(/\s+/g, ' ').trim();
  return message.senderId === currentUserId ? `你：${single}` : single;
}

export function replySnippet(message: Message): string {
  if (message.recalledAt) return '消息已撤回';
  if (message.kind === 'image') return '[图片]';
  if (message.kind === 'file') return `[文件] ${message.attachment?.originalName ?? ''}`.trim();
  const single = message.content.replace(/\s+/g, ' ').trim();
  return single.length > 100 ? `${single.slice(0, 99)}…` : single;
}

export function previewFromMessage(message: Message, senderName: string) {
  return {
    id: message.id,
    senderName,
    snippet: replySnippet(message),
    kind: message.kind,
    recalled: Boolean(message.recalledAt),
  };
}

export function optimisticAttachmentPreview(attachment: Attachment): string {
  return attachment.url;
}

export function canStartDm(user: UserPublic | null | undefined, currentUserId: string): user is UserPublic {
  return Boolean(user && user.id !== currentUserId);
}
