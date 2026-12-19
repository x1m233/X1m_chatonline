import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ChevronDown, LoaderCircle, MessageCircleDashed, Sparkles } from 'lucide-react';
import type { Attachment, ConversationSummary, LocalMessage, UserMe } from '@shared/types';
import { cn, dateKey, formatDayLabel } from '@/lib/utils';
import { MessageItem } from './MessageItem';

interface StreamItem {
  message: LocalMessage;
  dayLabel: string | null;
  showAvatar: boolean;
  compact: boolean;
}

function buildStream(messages: LocalMessage[]): StreamItem[] {
  const items: StreamItem[] = [];
  let previous: LocalMessage | null = null;
  let previousDay = '';
  for (const message of messages) {
    const day = dateKey(message.createdAt);
    const dayLabel = day !== previousDay ? formatDayLabel(message.createdAt) : null;
    const isSystem = message.kind === 'system';
    const prevIsSystem = previous?.kind === 'system';
    const newGroup =
      !previous ||
      isSystem ||
      prevIsSystem ||
      previous.senderId !== message.senderId ||
      message.createdAt - previous.createdAt > 5 * 60 * 1000 ||
      day !== previousDay;
    items.push({
      message,
      dayLabel,
      showAvatar: isSystem ? false : newGroup,
      compact: !isSystem && !newGroup,
    });
    previous = message;
    previousDay = day;
  }
  return items;
}

export function MessageList({
  conversation,
  messages,
  currentUser,
  loading,
  hasMore,
  loadingOlder,
  onLoadOlder,
  highlightMessageId,
  onReact,
  onReply,
  onEdit,
  onRecall,
  onRetry,
  onDismiss,
  onOpenImage,
}: {
  conversation: ConversationSummary;
  messages: LocalMessage[];
  currentUser: UserMe;
  loading: boolean;
  hasMore: boolean;
  loadingOlder: boolean;
  onLoadOlder: () => void;
  highlightMessageId: string | null;
  onReact: (message: LocalMessage, emoji: string) => void;
  onReply: (message: LocalMessage) => void;
  onEdit: (message: LocalMessage, content: string) => Promise<void>;
  onRecall: (message: LocalMessage) => void;
  onRetry: (message: LocalMessage) => void;
  onDismiss: (message: LocalMessage) => void;
  onOpenImage: (attachment: Attachment) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const nearBottomRef = useRef(true);
  const previousConversationRef = useRef<string | null>(null);
  const previousLastKeyRef = useRef('');
  const prevHeightRef = useRef<number | null>(null);
  const prevScrollTopRef = useRef(0);
  const wasLoadingOlderRef = useRef(false);
  const [unseen, setUnseen] = useState(0);
  const [showJump, setShowJump] = useState(false);

  const stream = useMemo(() => buildStream(messages), [messages]);
  const lastMessage = messages[messages.length - 1];
  const lastKey = lastMessage
    ? `${lastMessage.id}:${lastMessage.localStatus ?? ''}:${lastMessage.recalledAt ?? ''}:${lastMessage.editedAt ?? ''}:${lastMessage.content.length}`
    : '';

  const scrollToBottom = (behavior: ScrollBehavior = 'auto') => {
    const container = containerRef.current;
    if (!container) return;
    if (behavior === 'smooth') container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
    else container.scrollTop = container.scrollHeight;
    nearBottomRef.current = true;
    setUnseen(0);
    setShowJump(false);
  };

  useLayoutEffect(() => {
    if (conversation.id !== previousConversationRef.current) {
      previousConversationRef.current = conversation.id;
      previousLastKeyRef.current = lastKey;
      prevHeightRef.current = null;
      nearBottomRef.current = true;
      setUnseen(0);
      setShowJump(false);
      scrollToBottom('auto');
    }
    // Conversation changes intentionally reset scroll position.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversation.id]);

  useEffect(() => {
    if (conversation.id !== previousConversationRef.current) return;
    if (!lastKey || lastKey === previousLastKeyRef.current) return;
    previousLastKeyRef.current = lastKey;
    const own = lastMessage?.senderId === currentUser.id;
    if (nearBottomRef.current || own) {
      scrollToBottom(own ? 'smooth' : 'auto');
    } else {
      setUnseen((count) => count + 1);
      setShowJump(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastKey, conversation.id]);

  useEffect(() => {
    if (!highlightMessageId) return;
    const element = document.getElementById(`msg-${highlightMessageId}`);
    if (element) element.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [highlightMessageId, messages]);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (wasLoadingOlderRef.current && !loadingOlder && container && prevHeightRef.current !== null) {
      const delta = container.scrollHeight - prevHeightRef.current;
      container.scrollTop = prevScrollTopRef.current + Math.max(0, delta);
      prevHeightRef.current = null;
    }
    wasLoadingOlderRef.current = loadingOlder;
  }, [loadingOlder, messages.length]);

  const handleScroll = () => {
    const container = containerRef.current;
    if (!container) return;
    const distance = container.scrollHeight - container.scrollTop - container.clientHeight;
    const near = distance < 120;
    nearBottomRef.current = near;
    if (near) {
      setUnseen(0);
      setShowJump(false);
    } else {
      setShowJump(true);
    }
  };

  const handleLoadOlder = () => {
    const container = containerRef.current;
    if (!container || loadingOlder) return;
    prevHeightRef.current = container.scrollHeight;
    prevScrollTopRef.current = container.scrollTop;
    onLoadOlder();
  };

  return (
    <div className="messages-area">
      <div className="messages-scroll" id="messages-container" ref={containerRef} onScroll={handleScroll}>
        <div className="message-stream">
          {messages.length > 0 && (
            <div className="history-top">
              {hasMore ? (
                <button type="button" className="history-btn" onClick={handleLoadOlder} disabled={loadingOlder}>
                  {loadingOlder ? <LoaderCircle size={14} className="spin" /> : <ChevronDown size={14} className="flip-vertical" />}
                  {loadingOlder ? '正在加载更早的消息…' : '加载更早的消息'}
                </button>
              ) : (
                <span className="history-start">
                  <Sparkles size={13} /> 这里是对话的起点
                </span>
              )}
            </div>
          )}

          {loading && messages.length === 0 && (
            <div className="message-skeletons" aria-label="正在加载消息">
              <div className="skeleton-row">
                <span className="skeleton skeleton-avatar" />
                <div>
                  <span className="skeleton skeleton-line short" />
                  <span className="skeleton skeleton-bubble" />
                </div>
              </div>
              <div className="skeleton-row own">
                <div>
                  <span className="skeleton skeleton-line short" />
                  <span className="skeleton skeleton-bubble small" />
                </div>
                <span className="skeleton skeleton-avatar" />
              </div>
              <div className="skeleton-row">
                <span className="skeleton skeleton-avatar" />
                <div>
                  <span className="skeleton skeleton-line short" />
                  <span className="skeleton skeleton-bubble wide" />
                </div>
              </div>
            </div>
          )}

          {!loading && messages.length === 0 && (
            <div className="empty-conversation">
              <div className="empty-orbit" aria-hidden="true">
                <span className="orbit-ring" />
                <span className="empty-icon">
                  <MessageCircleDashed size={30} />
                </span>
              </div>
              <h3>{conversation.type === 'dm' ? `和 ${conversation.name} 打个招呼吧` : '这里还很安静'}</h3>
              <p>
                {conversation.type === 'dm'
                  ? '私信只有你们两个人能看到，发一条消息开启对话。'
                  : '做第一个开口的人，分享一个想法、一张图片，或只是说声嗨。'}
              </p>
            </div>
          )}

          {stream.map(({ message, dayLabel, showAvatar, compact }) => (
            <Fragment key={message.id}>
              {dayLabel && (
                <div className="date-divider" role="separator">
                  <span>{dayLabel}</span>
                </div>
              )}
              {message.kind === 'system' ? (
                <div className="system-row">
                  <span>{message.content}</span>
                </div>
              ) : (
                <MessageItem
                  message={message}
                  conversation={conversation}
                  currentUser={currentUser}
                  showAvatar={showAvatar}
                  compact={compact}
                  highlighted={highlightMessageId === message.id}
                  onReact={onReact}
                  onReply={onReply}
                  onEdit={onEdit}
                  onRecall={onRecall}
                  onRetry={onRetry}
                  onDismiss={onDismiss}
                  onOpenImage={onOpenImage}
                />
              )}
            </Fragment>
          ))}
          <div className="messages-bottom-anchor" />
        </div>
      </div>

      {showJump && (
        <button
          type="button"
          className={cn('jump-bottom-btn', unseen > 0 && 'has-new')}
          onClick={() => scrollToBottom('smooth')}
        >
          {unseen > 0 ? `${unseen} 条新消息` : '回到最新消息'}
          <ArrowDown size={15} />
        </button>
      )}
    </div>
  );
}
