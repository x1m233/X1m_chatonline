import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { ArrowRight, CornerDownLeft, LoaderCircle, MessageSquareText, Search, UserRound } from 'lucide-react';
import type { ConversationSummary, SearchResult, UserMe, UserPublic } from '@shared/types';
import { accentHex, cn, formatDayLabel, formatClock } from '@/lib/utils';
import { api } from '@/lib/api';
import { Avatar } from './Avatar';
import { Modal } from './Modal';

type PaletteItem =
  | {
      key: string;
      kind: 'conversation';
      group: '会话';
      label: string;
      sub: string;
      emoji: string;
      accent: string;
      conversationId: string;
    }
  | {
      key: string;
      kind: 'user';
      group: '成员';
      label: string;
      sub: string;
      user: UserPublic;
    }
  | {
      key: string;
      kind: 'message';
      group: '消息';
      label: string;
      sub: string;
      emoji: string;
      conversationId: string;
      messageId: string;
      time: number;
    };

export function CommandPalette({
  conversations,
  users,
  currentUser,
  onSelectConversation,
  onStartDm,
  onClose,
}: {
  conversations: ConversationSummary[];
  users: UserPublic[];
  currentUser: UserMe;
  onSelectConversation: (conversationId: string, messageId?: string) => void;
  onStartDm: (user: UserPublic) => Promise<void> | void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const term = query.trim().toLowerCase();

  useEffect(() => {
    if (query.trim().length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(() => {
      api
        .search(query.trim())
        .then(({ results: found }) => {
          if (cancelled) return;
          setResults(found);
        })
        .catch(() => {
          if (!cancelled) setResults([]);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  const items = useMemo<PaletteItem[]>(() => {
    const list: PaletteItem[] = [];
    const matchingConversations = conversations
      .filter((conversation) => {
        if (!term) return true;
        return (
          conversation.name.toLowerCase().includes(term) ||
          conversation.description.toLowerCase().includes(term) ||
          conversation.members.some((member) => member.displayName.toLowerCase().includes(term))
        );
      })
      .sort((a, b) => (b.lastMessage?.createdAt ?? b.createdAt) - (a.lastMessage?.createdAt ?? a.createdAt))
      .slice(0, term ? 6 : 7);
    for (const conversation of matchingConversations) {
      list.push({
        key: `conv-${conversation.id}`,
        kind: 'conversation',
        group: '会话',
        label: conversation.name,
        sub:
          conversation.type === 'dm'
            ? `私信 · ${conversation.description || '只有你们两个人可见'}`
            : `${conversation.isPrivate ? '私密频道' : '公开频道'} · ${conversation.memberCount} 位成员`,
        emoji: conversation.emoji,
        accent: conversation.accent,
        conversationId: conversation.id,
      });
    }
    const matchingUsers = users
      .filter((user) => user.id !== currentUser.id)
      .filter(
        (user) =>
          !term ||
          user.displayName.toLowerCase().includes(term) ||
          user.username.toLowerCase().includes(term) ||
          user.statusText.toLowerCase().includes(term),
      )
      .sort((a, b) => {
        const order = { online: 0, dnd: 1, away: 2, offline: 3 } as const;
        return order[a.presence] - order[b.presence];
      })
      .slice(0, term ? 6 : 4);
    for (const user of matchingUsers) {
      list.push({
        key: `user-${user.id}`,
        kind: 'user',
        group: '成员',
        label: user.displayName,
        sub: `@${user.username}${user.statusText ? ` · ${user.statusText}` : user.presence === 'online' ? ' · 在线' : ''}`,
        user,
      });
    }
    if (term) {
      for (const result of results) {
        const message = result.message;
        list.push({
          key: `message-${message.id}`,
          kind: 'message',
          group: '消息',
          label: `${message.sender.displayName} 在 ${result.conversationName}`,
          sub: message.content.replace(/\s+/g, ' '),
          emoji: result.conversationEmoji,
          conversationId: result.conversationId,
          messageId: message.id,
          time: message.createdAt,
        });
      }
    }
    return list;
  }, [conversations, users, currentUser.id, term, results]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, results.length]);

  useEffect(() => {
    const element = listRef.current?.querySelector<HTMLElement>(`[data-index="${selectedIndex}"]`);
    element?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex]);

  const choose = (item: PaletteItem | undefined) => {
    if (!item) return;
    if (item.kind === 'conversation') {
      onSelectConversation(item.conversationId);
    } else if (item.kind === 'message') {
      onSelectConversation(item.conversationId, item.messageId);
    } else {
      void Promise.resolve(onStartDm(item.user)).catch(() => undefined);
    }
    onClose();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setSelectedIndex((index) => (items.length ? (index + 1) % items.length : 0));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setSelectedIndex((index) => (items.length ? (index - 1 + items.length) % items.length : 0));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      choose(items[selectedIndex]);
    }
  };

  return (
    <Modal bare size="lg" className="palette-card" onClose={onClose}>
      <div className="palette-input-row">
        <Search size={20} />
        <input
          ref={inputRef}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="搜索频道、成员，或输入关键词查找历史消息…"
          data-autofocus
          aria-label="全局搜索"
          spellCheck={false}
        />
        {searching ? <LoaderCircle size={17} className="spin palette-loading" /> : <kbd>Esc</kbd>}
      </div>

      <div className="palette-results" ref={listRef}>
        {items.length === 0 && !searching && (
          <div className="palette-empty">
            <span>
              <MessageSquareText size={26} />
            </span>
            <h3>没有找到相关内容</h3>
            <p>换一个更短的关键词试试，或者直接搜索成员昵称。</p>
          </div>
        )}
        {items.map((item, index) => {
          const showGroup = index === 0 || items[index - 1]?.group !== item.group;
          return (
            <div key={item.key}>
              {showGroup && (
                <div className="palette-group-label">
                  {item.group === '会话' ? <MessageSquareText size={12} /> : item.group === '成员' ? <UserRound size={12} /> : <Search size={12} />}
                  {item.group}
                </div>
              )}
              <button
                type="button"
                data-index={index}
                className={cn('palette-item', selectedIndex === index && 'active')}
                onMouseEnter={() => setSelectedIndex(index)}
                onClick={() => choose(item)}
              >
                {item.kind === 'user' ? (
                  <Avatar user={item.user} size="xs" showPresence />
                ) : item.kind === 'conversation' ? (
                  <span className="palette-tile" style={{ '--tile-accent': accentHex(item.accent) } as React.CSSProperties}>
                    {item.emoji}
                  </span>
                ) : (
                  <span className="palette-tile subtle">{item.emoji}</span>
                )}
                <span className="palette-item-copy">
                  <b>{item.label}</b>
                  <small>{item.sub}</small>
                </span>
                {item.kind === 'message' ? (
                  <span className="palette-time">
                    {formatDayLabel(item.time)} {formatClock(item.time)}
                  </span>
                ) : (
                  <span className="palette-go">
                    {item.kind === 'user' ? '发私信' : '打开'} <ArrowRight size={13} />
                  </span>
                )}
              </button>
            </div>
          );
        })}
      </div>

      <div className="palette-foot">
        <span>
          <kbd>↑</kbd>
          <kbd>↓</kbd> 选择
        </span>
        <span>
          <kbd>
            <CornerDownLeft size={11} />
          </kbd>{' '}
          打开
        </span>
        <span className="palette-foot-note">搜索范围仅包含你已加入的会话</span>
      </div>
    </Modal>
  );
}
