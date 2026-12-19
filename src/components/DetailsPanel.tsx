import type { CSSProperties, ReactNode } from 'react';
import {
  CalendarDays,
  Download,
  FileText,
  Hash,
  Image as ImageIcon,
  Lock,
  LogOut,
  MessageCircle,
  Pencil,
  Shield,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { Attachment, ConversationSummary, LocalMessage, UserMe, UserPublic } from '@shared/types';
import { DEFAULT_CHANNEL_SLUGS } from '@shared/constants';
import { accentHex, cn, formatFileSize, formatLastSeen, fileTypeLabel } from '@/lib/utils';
import { Avatar } from './Avatar';

const ROLE_LABEL: Record<string, string> = { owner: '创建者', admin: '管理员', member: '成员' };

function SectionTitle({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <h4 className="details-section-title">
      {icon}
      {children}
    </h4>
  );
}

export function DetailsPanel({
  conversation,
  currentUser,
  messages,
  onClose,
  onStartDm,
  onEditChannel,
  onDeleteChannel,
  onLeaveChannel,
  onOpenImage,
}: {
  conversation: ConversationSummary;
  currentUser: UserMe;
  messages: LocalMessage[];
  onClose: () => void;
  onStartDm: (user: UserPublic) => void;
  onEditChannel: () => void;
  onDeleteChannel: () => void;
  onLeaveChannel: () => void;
  onOpenImage: (attachment: Attachment) => void;
}) {
  const isDm = conversation.type === 'dm';
  const peerMember = isDm ? conversation.members.find((member) => member.id !== currentUser.id) : null;
  const isDefaultChannel = Boolean(conversation.slug && (DEFAULT_CHANNEL_SLUGS as readonly string[]).includes(conversation.slug));
  const attachments: Attachment[] = [];
  const seen = new Set<string>();
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]!;
    const attachment = message.attachment;
    if (!attachment || message.recalledAt || seen.has(attachment.id)) continue;
    seen.add(attachment.id);
    attachments.push(attachment);
    if (attachments.length >= 8) break;
  }

  return (
    <aside className="panel details-panel">
      <div className="details-head">
        <h2>{isDm ? '联系人资料' : '频道详情'}</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="收起详情">
          <X size={18} />
        </button>
      </div>
      <div className="details-scroll">
        <section className="details-hero">
          {isDm && peerMember ? (
            <Avatar user={{ ...peerMember, presence: peerMember.presence }} size="xl" showPresence ring />
          ) : (
            <span
              className="details-big-tile"
              style={{ '--tile-accent': accentHex(conversation.accent) } as CSSProperties}
              aria-hidden="true"
            >
              {conversation.emoji}
            </span>
          )}
          <h3>{conversation.name}</h3>
          <div className="details-subline">
            {isDm && peerMember ? (
              <>
                @{peerMember.username} · {formatLastSeen(peerMember.lastSeenAt, peerMember.presence)}
              </>
            ) : (
              <>
                {conversation.isPrivate ? <Lock size={12} /> : <Hash size={12} />}
                {conversation.isPrivate ? '私密频道' : '公开频道'} · @{conversation.slug ?? 'channel'}
              </>
            )}
          </div>
          {(isDm ? peerMember?.bio : conversation.description) && (
            <p className="details-bio">{isDm ? peerMember?.bio : conversation.description}</p>
          )}
          {isDm && peerMember?.statusText && <span className="details-status-pill">{peerMember.statusText}</span>}
          {!isDm && (
            <div className="details-stats">
              <span>
                <Users size={14} /> {conversation.memberCount} 位成员
              </span>
              <span>
                <CalendarDays size={14} /> {new Date(conversation.createdAt).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' })} 创建
              </span>
            </div>
          )}
        </section>

        {!isDm && (
          <section className="details-section">
            <SectionTitle icon={<Users size={15} />}>成员 · {conversation.memberCount}</SectionTitle>
            <div className="member-list">
              {conversation.members.map((member) => (
                <div key={member.id} className="member-row">
                  <Avatar user={member} size="sm" showPresence />
                  <div className="member-copy">
                    <div className="member-name-line">
                      <strong>{member.displayName}</strong>
                      {member.id === currentUser.id && <span className="you-tag">你</span>}
                      {member.role !== 'member' && (
                        <span className={cn('role-tag', member.role)}>
                          {member.role === 'owner' ? <Shield size={10} /> : null}
                          {ROLE_LABEL[member.role]}
                        </span>
                      )}
                    </div>
                    <small>{member.statusText || `@${member.username}`}</small>
                  </div>
                  {member.id !== currentUser.id && (
                    <button
                      type="button"
                      className="tiny-icon-btn member-dm-btn"
                      onClick={() => onStartDm(member)}
                      title={`给 ${member.displayName} 发私信`}
                      aria-label={`给 ${member.displayName} 发私信`}
                    >
                      <MessageCircle size={15} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {attachments.length > 0 && (
          <section className="details-section">
            <SectionTitle icon={<ImageIcon size={15} />}>共享文件 · {attachments.length}</SectionTitle>
            <div className="shared-files">
              {attachments.map((attachment) =>
                attachment.kind === 'image' ? (
                  <button
                    key={attachment.id}
                    type="button"
                    className="shared-thumb"
                    onClick={() => onOpenImage(attachment)}
                    title={attachment.originalName}
                    aria-label={`查看图片 ${attachment.originalName}`}
                  >
                    <img src={attachment.url} alt={attachment.originalName} loading="lazy" />
                  </button>
                ) : (
                  <a
                    key={attachment.id}
                    className="shared-file"
                    href={attachment.url}
                    download={attachment.originalName}
                    target="_blank"
                    rel="noreferrer"
                    title={attachment.originalName}
                  >
                    <span className="shared-file-icon">
                      <FileText size={16} />
                    </span>
                    <span className="shared-file-copy">
                      <b>{attachment.originalName}</b>
                      <small>
                        {fileTypeLabel(attachment.mimeType, attachment.originalName)} · {formatFileSize(attachment.size)}
                      </small>
                    </span>
                    <Download size={14} />
                  </a>
                ),
              )}
            </div>
          </section>
        )}

        {!isDm && (
          <section className="details-section details-actions">
            {(conversation.role === 'owner' || conversation.role === 'admin') && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={onEditChannel}>
                <Pencil size={15} /> 编辑频道资料
              </button>
            )}
            {conversation.role === 'owner' && !isDefaultChannel && (
              <button type="button" className="btn btn-danger-soft btn-sm" onClick={onDeleteChannel}>
                <Trash2 size={15} /> 删除频道
              </button>
            )}
            {conversation.role !== 'owner' && (
              <button type="button" className="btn btn-danger-soft btn-sm" onClick={onLeaveChannel}>
                <LogOut size={15} /> 退出这个频道
              </button>
            )}
          </section>
        )}
      </div>
    </aside>
  );
}
