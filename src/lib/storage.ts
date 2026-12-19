import type { LocalMessage } from '@shared/types';

const outboxPrefix = 'x1m-outbox:';
const lastConversationPrefix = 'x1m-last-conversation:';

export function loadOutbox(userId: string): LocalMessage[] {
  try {
    const raw = localStorage.getItem(`${outboxPrefix}${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is LocalMessage =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as LocalMessage).conversationId === 'string' &&
        typeof (item as LocalMessage).clientNonce === 'string' &&
        (item as LocalMessage).kind !== 'system',
    );
  } catch {
    return [];
  }
}

export function saveOutbox(userId: string, items: LocalMessage[]): void {
  try {
    localStorage.setItem(`${outboxPrefix}${userId}`, JSON.stringify(items));
  } catch {
    // Storage can be full or disabled; in-memory queue still works for this session.
  }
}

export function loadLastConversation(userId: string): string | null {
  try {
    return localStorage.getItem(`${lastConversationPrefix}${userId}`);
  } catch {
    return null;
  }
}

export function saveLastConversation(userId: string, conversationId: string): void {
  try {
    localStorage.setItem(`${lastConversationPrefix}${userId}`, conversationId);
  } catch {
    // Ignore storage failures.
  }
}
