import type { CSSProperties } from 'react';
import {
  Compass,
  Hash,
  MessageCirclePlus,
  Palette,
  Plus,
  Search,
  Settings2,
  X,
} from 'lucide-react';
import type { ConversationSummary, UserMe } from '@shared/types';
import { accentHex, cn } from '@/lib/utils';
import { Avatar } from './Avatar';
import { Logo } from './Logo';

export function Sidebar({
  user,
  conversations,
  activeId,
  onSelect,
  onNewChannel,
  onNewDm,
  onOpenThemes,
  onOpenProfile,
  onOpenDiscover,
  onOpenPalette,
  mobileOpen,
  onCloseMobile,
}: {
  user: UserMe;
  conversations: ConversationSummary[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onNewChannel: () => void;
  onNewDm: () => void;
  onOpenThemes: () => void;
  onOpenProfile: () => void;
  onOpenDiscover: () => void;
  onOpenPalette: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}) {
  const channels = conversations
    .filter((conversation) => conversation.type === 'channel')
    .sort((a, b) => a.createdAt - b.createdAt);
  const dms = conversations
    .filter((conversation) => conversation.type === 'dm')
    .sort((a, b) => (b.lastMessage?.createdAt ?? b.createdAt) - (a.lastMessage?.createdAt ?? a.createdAt));

  const select = (id: string) => {
    onSelect(id);
    onCloseMobile();
  };

  return (
    <>
      {mobileOpen && <button type="button" className="sidebar-scrim" onClick={onCloseMobile} aria-label="关闭侧边栏" />}
      <aside className={cn('panel sidebar', mobileOpen && 'sidebar-open')}>
        <div className="sidebar-head">
          <Logo />
          <button type="button" className="icon-btn sidebar-close" onClick={onCloseMobile} aria-label="收起侧边栏">
            <X size={18} />
          </button>
        </div>

        <button type="button" className="command-trigger" onClick={onOpenPalette}>
          <Search size={16} />
          <span>搜索频道、成员与消息</span>
          <kbd>Ctrl K</kbd>
        </button>

        <div className="sidebar-scroll">
          <section className="sidebar-section">
            <div className="section-heading">
              <span>频道</span>
              <button type="button" className="tiny-icon-btn" onClick={onNewChannel} aria-label="新建频道" title="新建频道">
                <Plus size={16} />
              </button>
            </div>
            <div className="sidebar-list">
              {channels.map((conversation) => {
                const active = conversation.id === activeId;
                const accent = accentHex(conversation.accent);
                return (
                  <button
                    key={conversation.id}
                    type="button"
                    className={cn('sidebar-item channel-item', active && 'active')}
                    onClick={() => select(conversation.id)}
                    aria-current={active ? 'page' : undefined}
                    data-testid={`channel-${conversation.slug ?? conversation.id}`}
                  >
                    <span
                      className="channel-tile"
                      style={{ '--tile-accent': accent } as CSSProperties}
                      aria-hidden="true"
                    >
                      {conversation.emoji}
                    </span>
                    <span className="sidebar-item-copy">
                      <span className="sidebar-item-title">
                        {conversation.name}
                        {conversation.isPrivate && <span className="private-tag">私密</span>}
                      </span>
                      <span className="sidebar-item-sub">
                        {conversation.lastMessage
                          ? `${conversation.lastMessage.senderId === user.id ? '你' : conversation.lastMessage.sender.displayName}：${
                              conversation.lastMessage.recalledAt
                                ? '消息已撤回'
                                : conversation.lastMessage.kind === 'image'
                                  ? '[图片]'
                                  : conversation.lastMessage.kind === 'file'
                                    ? '[文件]'
                                    : conversation.lastMessage.content.replace(/\s+/g, ' ')
                            }`
                          : '还没有消息，来打个招呼吧'}
                      </span>
                    </span>
                    {conversation.unreadCount > 0 && (
                      <span className="sidebar-badge" aria-label={`${conversation.unreadCount} 条未读`}>
                        {conversation.unreadCount > 99 ? '99+' : conversation.unreadCount}
                      </span>
                    )}
                  </button>
                );
              })}
              <button type="button" className="sidebar-item discover-item" onClick={onOpenDiscover}>
                <span className="channel-tile subtle" aria-hidden="true">
                  <Compass size={17} />
                </span>
                <span className="sidebar-item-copy">
                  <span className="sidebar-item-title">探索公开频道</span>
                  <span className="sidebar-item-sub">发现更多有趣的话题</span>
                </span>
              </button>
            </div>
          </section>

          <section className="sidebar-section">
            <div className="section-heading">
              <span>私信</span>
              <button type="button" className="tiny-icon-btn" onClick={onNewDm} aria-label="发起私聊" title="发起私聊">
                <MessageCirclePlus size={16} />
              </button>
            </div>
            <div className="sidebar-list">
              {dms.length === 0 && (
                <button type="button" className="dm-empty" onClick={onNewDm}>
                  <span>还没有私信</span>
                  <small>点击这里，找个人聊聊</small>
                </button>
              )}
              {dms.map((conversation) => {
                const active = conversation.id === activeId;
                const peer = conversation.peer;
                if (!peer) return null;
                return (
                  <button
                    key={conversation.id}
                    type="button"
                    className={cn('sidebar-item dm-item', active && 'active')}
                    onClick={() => select(conversation.id)}
                    aria-current={active ? 'page' : undefined}
                    data-testid={`dm-${peer.id}`}
                  >
                    <Avatar user={{ ...peer, presence: conversation.members.find((member) => member.id === peer.id)?.presence ?? peer.presence }} size="sm" showPresence />
                    <span className="sidebar-item-copy">
                      <span className="sidebar-item-title">{peer.displayName}</span>
                      <span className="sidebar-item-sub">
                        {conversation.lastMessage
                          ? conversation.lastMessage.senderId === user.id
                            ? `你：${
                                conversation.lastMessage.recalledAt
                                  ? '消息已撤回'
                                  : conversation.lastMessage.kind === 'image'
                                    ? '[图片]'
                                    : conversation.lastMessage.kind === 'file'
                                      ? '[文件]'
                                      : conversation.lastMessage.content.replace(/\s+/g, ' ')
                              }`
                            : conversation.lastMessage.recalledAt
                              ? '消息已撤回'
                              : conversation.lastMessage.kind === 'image'
                                ? '[图片]'
                                : conversation.lastMessage.kind === 'file'
                                  ? '[文件]'
                                  : conversation.lastMessage.content.replace(/\s+/g, ' ')
                          : `@${peer.username}`}
                      </span>
                    </span>
                    {conversation.unreadCount > 0 && (
                      <span className="sidebar-badge" aria-label={`${conversation.unreadCount} 条未读`}>
                        {conversation.unreadCount > 99 ? '99+' : conversation.unreadCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>

          <div className="sidebar-quote">
            <Hash size={14} />
            <span>正在发生的美好对话，都在这里。</span>
          </div>
        </div>

        <div className="sidebar-foot">
          <button type="button" className="user-card" onClick={onOpenProfile} aria-label="编辑个人资料">
            <Avatar user={{ ...user, presence: 'online' }} size="md" showPresence />
            <span className="user-card-copy">
              <strong>{user.displayName}</strong>
              <small>{user.statusText || `@${user.username}`}</small>
            </span>
          </button>
          <div className="sidebar-foot-actions">
            <button type="button" className="icon-btn" onClick={onOpenThemes} aria-label="切换主题皮肤" title="主题皮肤">
              <Palette size={18} />
            </button>
            <button type="button" className="icon-btn" onClick={onOpenProfile} aria-label="个人设置" title="个人设置">
              <Settings2 size={18} />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
