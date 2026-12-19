import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Archive,
  Check,
  CheckCheck,
  CloudOff,
  Copy,
  CornerUpLeft,
  Download,
  File as FileIcon,
  FileAudio,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  LoaderCircle,
  Pencil,
  Reply,
  RotateCcw,
  SmilePlus,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import type { Attachment, ConversationSummary, LocalMessage, UserMe } from '@shared/types';
import { RECALL_WINDOW_MS } from '@shared/constants';
import { cn, formatClock, formatFileSize, fileTypeLabel } from '@/lib/utils';
import { Avatar } from './Avatar';
import { EmojiPicker } from './EmojiPicker';
import { useToast } from './ToastProvider';

function AttachmentIcon({ attachment }: { attachment: Attachment }) {
  const mime = attachment.mimeType;
  const name = attachment.originalName.toLowerCase();
  if (mime.startsWith('image/')) return <FileImage size={22} />;
  if (mime.startsWith('audio/')) return <FileAudio size={22} />;
  if (mime.startsWith('video/')) return <FileVideo size={22} />;
  if (mime.includes('pdf') || mime.includes('word') || mime.includes('text') || name.endsWith('.md')) return <FileText size={22} />;
  if (mime.includes('sheet') || mime.includes('excel') || name.endsWith('.csv')) return <FileSpreadsheet size={22} />;
  if (mime.includes('zip') || name.endsWith('.zip')) return <Archive size={22} />;
  return <FileIcon size={22} />;
}

function scrollToMessage(messageId: string) {
  const element = document.getElementById(`msg-${messageId}`);
  if (!element) return;
  element.scrollIntoView({ behavior: 'smooth', block: 'center' });
  element.classList.add('flash-highlight');
  window.setTimeout(() => element.classList.remove('flash-highlight'), 1800);
}

export function MessageItem({
  message,
  conversation,
  currentUser,
  showAvatar,
  compact,
  highlighted,
  onReact,
  onReply,
  onEdit,
  onRecall,
  onRetry,
  onDismiss,
  onOpenImage,
}: {
  message: LocalMessage;
  conversation: ConversationSummary;
  currentUser: UserMe;
  showAvatar: boolean;
  compact: boolean;
  highlighted: boolean;
  onReact: (message: LocalMessage, emoji: string) => void;
  onReply: (message: LocalMessage) => void;
  onEdit: (message: LocalMessage, content: string) => Promise<void>;
  onRecall: (message: LocalMessage) => void;
  onRetry: (message: LocalMessage) => void;
  onDismiss: (message: LocalMessage) => void;
  onOpenImage: (attachment: Attachment) => void;
}) {
  const { pushToast } = useToast();
  const [reactionOpen, setReactionOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);
  const [saving, setSaving] = useState(false);
  const reactionRef = useRef<HTMLDivElement>(null);
  const editRef = useRef<HTMLTextAreaElement>(null);

  const isOwn = message.senderId === currentUser.id;
  const recalled = Boolean(message.recalledAt);
  const localStatus = message.localStatus;
  const isPending = Boolean(localStatus);
  const canRecall =
    isOwn && !recalled && !isPending && message.kind !== 'system' && Date.now() - message.createdAt <= RECALL_WINDOW_MS;
  const canEdit = isOwn && !recalled && !isPending && message.kind === 'text';

  useEffect(() => {
    if (!reactionOpen) return;
    const handle = (event: MouseEvent) => {
      if (!reactionRef.current?.contains(event.target as Node)) setReactionOpen(false);
    };
    document.addEventListener('mousedown', handle);
    return () => document.removeEventListener('mousedown', handle);
  }, [reactionOpen]);

  useEffect(() => {
    if (editing) {
      setDraft(message.content);
      window.setTimeout(() => {
        editRef.current?.focus();
        editRef.current?.setSelectionRange(editRef.current.value.length, editRef.current.value.length);
      }, 20);
    }
    // Only reset the draft when editing is entered.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);

  const copyMessage = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      pushToast('消息已复制到剪贴板', 'success');
    } catch {
      pushToast('复制失败，请检查浏览器剪贴板权限', 'error');
    }
  };

  const handleReact = (emoji: string) => {
    setReactionOpen(false);
    onReact(message, emoji);
  };

  const saveEdit = async (event?: FormEvent) => {
    event?.preventDefault();
    const next = draft.trim();
    if (!next) {
      pushToast('消息内容不能为空', 'error');
      return;
    }
    if (next === message.content) {
      setEditing(false);
      return;
    }
    setSaving(true);
    try {
      await onEdit(message, next);
      setEditing(false);
    } catch (error) {
      pushToast(error instanceof Error ? error.message : '编辑失败，请稍后重试', 'error');
    } finally {
      setSaving(false);
    }
  };

  let receipt: { icon: React.ReactNode; label: string } | null = null;
  if (isOwn && !recalled) {
    if (localStatus === 'sending') receipt = { icon: <LoaderCircle size={12} className="spin" />, label: '发送中' };
    else if (localStatus === 'queued') receipt = { icon: <CloudOff size={12} />, label: '待联网发送' };
    else if (localStatus === 'failed') receipt = { icon: <AlertCircle size={12} />, label: '发送失败' };
    else {
      const readerCount = conversation.members.filter(
        (member) => member.id !== currentUser.id && member.lastReadAt >= message.createdAt,
      ).length;
      if (conversation.type === 'dm') {
        receipt =
          readerCount > 0
            ? { icon: <CheckCheck size={13} />, label: '已读' }
            : { icon: <Check size={13} />, label: '已送达' };
      } else {
        receipt =
          readerCount > 0
            ? { icon: <CheckCheck size={13} />, label: `${readerCount} 人已读` }
            : { icon: <Check size={13} />, label: '已送达' };
      }
    }
  }

  return (
    <div
      id={`msg-${message.id}`}
      className={cn(
        'message-row',
        isOwn ? 'own' : 'other',
        compact && 'compact',
        recalled && 'recalled',
        localStatus === 'failed' && 'send-failed',
        highlighted && 'flash-highlight',
      )}
      data-message-id={message.id}
      data-sender-id={message.senderId}
    >
      {!isOwn && (
        <div className="message-avatar-slot">
          {showAvatar ? <Avatar user={message.sender} size="sm" /> : <span className="avatar-spacer" />}
        </div>
      )}

      <div className="message-content">
        <div className="message-meta">
          <span className="message-author">{isOwn ? '你' : message.sender.displayName}</span>
          <span className="message-time">{formatClock(message.createdAt)}</span>
          {message.editedAt && !recalled && <span className="edited-tag">已编辑</span>}
        </div>

        {editing ? (
          <form className="edit-box" onSubmit={saveEdit}>
            <textarea
              ref={editRef}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              maxLength={4000}
              rows={Math.min(5, Math.max(2, draft.split('\n').length))}
              disabled={saving}
              aria-label="编辑消息"
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.preventDefault();
                  setEditing(false);
                }
                if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) void saveEdit(event);
              }}
            />
            <div className="edit-actions">
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => setEditing(false)} disabled={saving}>
                <X size={13} /> 取消
              </button>
              <button type="submit" className="btn btn-primary btn-xs" disabled={saving}>
                {saving ? <LoaderCircle size={13} className="spin" /> : <Check size={13} />} 保存
              </button>
            </div>
          </form>
        ) : (
          <div className={cn('bubble-wrap', isOwn && 'own')}>
            <div className={cn('message-bubble', isOwn ? 'own' : 'other', message.attachment && 'has-attachment', recalled && 'is-recalled')}>
              {recalled ? (
                <span className="recalled-note">
                  <Undo2 size={14} /> 这条消息已被撤回
                </span>
              ) : (
                <>
                  {message.replyTo && (
                    <button
                      type="button"
                      className={cn('reply-quote', message.replyTo.recalled && 'muted')}
                      onClick={() => scrollToMessage(message.replyTo!.id)}
                    >
                      <CornerUpLeft size={13} />
                      <span className="reply-quote-copy">
                        <b>{message.replyTo.senderName}</b>
                        <span>{message.replyTo.snippet}</span>
                      </span>
                    </button>
                  )}

                  {message.attachment && message.attachment.kind === 'image' && (
                    <button
                      type="button"
                      className="message-image-wrap"
                      onClick={() => onOpenImage(message.attachment!)}
                      aria-label={`查看图片 ${message.attachment.originalName}`}
                    >
                      <img
                        src={message.attachment.url}
                        alt={message.attachment.originalName}
                        loading="lazy"
                        draggable={false}
                      />
                    </button>
                  )}

                  {message.attachment && message.attachment.kind === 'file' && (
                    <a
                      className="file-card"
                      href={message.attachment.url}
                      download={message.attachment.originalName}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <span className="file-card-icon">
                        <AttachmentIcon attachment={message.attachment} />
                      </span>
                      <span className="file-card-info">
                        <b>{message.attachment.originalName}</b>
                        <small>
                          {fileTypeLabel(message.attachment.mimeType, message.attachment.originalName)} ·{' '}
                          {formatFileSize(message.attachment.size)}
                        </small>
                      </span>
                      <span className="file-card-download">
                        <Download size={17} />
                      </span>
                    </a>
                  )}

                  {message.content && message.kind !== 'text' && (
                    <p className="message-text message-caption">{message.content}</p>
                  )}
                  {message.kind === 'text' && <p className="message-text">{message.content}</p>}
                </>
              )}
            </div>

            {!recalled && (
              <div className="msg-action-wrap" ref={reactionRef}>
                <div className="msg-actions" role="toolbar" aria-label="消息操作">
                  <button
                    type="button"
                    className={cn('msg-action-btn', reactionOpen && 'active')}
                    onClick={() => setReactionOpen((value) => !value)}
                    title="添加表情回应"
                    aria-label="添加表情回应"
                    aria-expanded={reactionOpen}
                  >
                    <SmilePlus size={15} />
                  </button>
                  <button type="button" className="msg-action-btn" onClick={() => onReply(message)} title="回复" aria-label="回复">
                    <Reply size={15} />
                  </button>
                  {canEdit && (
                    <button type="button" className="msg-action-btn" onClick={() => setEditing(true)} title="编辑" aria-label="编辑消息">
                      <Pencil size={14} />
                    </button>
                  )}
                  {message.content && (
                    <button type="button" className="msg-action-btn" onClick={() => void copyMessage()} title="复制" aria-label="复制消息">
                      <Copy size={14} />
                    </button>
                  )}
                  {canRecall && (
                    <button type="button" className="msg-action-btn danger" onClick={() => onRecall(message)} title="撤回" aria-label="撤回消息">
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
                {reactionOpen && <EmojiPicker mode="compact" onPick={handleReact} onClose={() => setReactionOpen(false)} />}
              </div>
            )}

            {message.reactions.length > 0 && !recalled && (
              <div className="reactions">
                {message.reactions.map((reaction) => {
                  const mine = reaction.userIds.includes(currentUser.id);
                  return (
                    <button
                      key={reaction.emoji}
                      type="button"
                      className={cn('reaction-pill', mine && 'mine')}
                      onClick={() => onReact(message, reaction.emoji)}
                      title={`${reaction.count} 人回应${mine ? '（包含你）' : ''}`}
                      aria-pressed={mine}
                    >
                      <span>{reaction.emoji}</span>
                      <span>{reaction.count}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {localStatus === 'failed' && (
              <div className="send-failure">
                <span>{message.localError || '消息发送失败'}</span>
                <button type="button" onClick={() => onRetry(message)}>
                  <RotateCcw size={12} /> 重试
                </button>
                <button type="button" onClick={() => onDismiss(message)}>
                  移除
                </button>
              </div>
            )}
          </div>
        )}

        {receipt && (
          <div className={cn('message-receipt', localStatus === 'failed' && 'failed')}>
            {receipt.icon}
            <span>{receipt.label}</span>
          </div>
        )}
      </div>

      {isOwn && (
        <div className="message-avatar-slot own">
          {showAvatar ? <Avatar user={message.sender} size="sm" /> : <span className="avatar-spacer" />}
        </div>
      )}
    </div>
  );
}
