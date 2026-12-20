import type { CSSProperties } from 'react';
import { Info, Menu, Palette, Search, ScrollText } from 'lucide-react';
import type { ConversationSummary } from '@shared/types';
import { accentHex, cn, formatLastSeen } from '@/lib/utils';
import { Avatar } from './Avatar';

export function ChatHeader({
  conversation,
  typingNames,
  detailsOpen,
  onToggleSidebar,
  onToggleDetails,
  onOpenPalette,
  onOpenThemes,
  onOpenChangelog,
}: {
  conversation: ConversationSummary;
  typingNames: string[];
  detailsOpen: boolean;
  onToggleSidebar: () => void;
  onToggleDetails: () => void;
  onOpenPalette: () => void;
  onOpenThemes: () => void;
  onOpenChangelog: () => void;
}) {
  const isDm = conversation.type === 'dm';
  const peer = conversation.peer;
  const peerMember = peer ? conversation.members.find((member) => member.id === peer.id) : null;
  const onlinePeer = peerMember ?? peer;
  const subtitle =
    typingNames.length > 0
      ? '正在输入…'
      : isDm && onlinePeer
        ? `${formatLastSeen(onlinePeer.lastSeenAt, onlinePeer.presence)}${
            onlinePeer.statusText ? ` · ${onlinePeer.statusText}` : ''
          }`
        : `${conversation.memberCount} 位成员${conversation.description ? ` · ${conversation.description}` : ''}`;

  return (
    <header className="chat-header">
      <button type="button" className="icon-btn mobile-menu-btn" onClick={onToggleSidebar} aria-label="打开侧边栏">
        <Menu size={20} />
      </button>
      {isDm && peer ? (
        <Avatar user={{ ...peer, presence: onlinePeer?.presence ?? peer.presence }} size="md" showPresence />
      ) : (
        <span
          className="conv-avatar"
          style={{ '--tile-accent': accentHex(conversation.accent) } as CSSProperties}
          aria-hidden="true"
        >
          {conversation.emoji}
        </span>
      )}
      <div className="chat-title-block">
        <div className="chat-title-line">
          <h1>{conversation.name}</h1>
          {conversation.isPrivate && !isDm && <span className="private-tag">私密</span>}
        </div>
        <p className={cn(typingNames.length > 0 && 'typing-subtitle')}>{subtitle}</p>
      </div>
      <div className="chat-header-actions">
        <button type="button" className="icon-btn header-action search-action" onClick={onOpenPalette} aria-label="搜索" title="搜索 (Ctrl / ⌘ + K)">
          <Search size={18} />
        </button>
        <button type="button" className="icon-btn header-action" onClick={onOpenChangelog} aria-label="更新日志" title="更新日志">
          <ScrollText size={18} />
        </button>
        <button type="button" className="icon-btn header-action" onClick={onOpenThemes} aria-label="切换主题皮肤" title="主题皮肤">
          <Palette size={18} />
        </button>
        <button
          type="button"
          className={cn('icon-btn header-action', detailsOpen && 'active')}
          onClick={onToggleDetails}
          aria-label={detailsOpen ? '收起详情' : '查看详情'}
          aria-pressed={detailsOpen}
          title={isDm ? '联系人资料' : '频道详情'}
        >
          <Info size={18} />
        </button>
      </div>
    </header>
  );
}
