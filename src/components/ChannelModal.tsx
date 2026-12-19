import { useState, type CSSProperties, type FormEvent } from 'react';
import { Check, Globe2, Hash, LoaderCircle, Lock, Plus, Search, Users } from 'lucide-react';
import type { ConversationSummary, UserPublic } from '@shared/types';
import { CHANNEL_ACCENTS, CHANNEL_EMOJIS } from '@shared/constants';
import { api, ApiError } from '@/lib/api';
import { accentHex, cn } from '@/lib/utils';
import { Avatar } from './Avatar';
import { Modal } from './Modal';
import { useToast } from './ToastProvider';

export function ChannelModal({
  mode,
  conversation,
  users,
  currentUserId,
  onSaved,
  onClose,
}: {
  mode: 'create' | 'edit';
  conversation?: ConversationSummary;
  users: UserPublic[];
  currentUserId: string;
  onSaved: (conversationId: string) => void | Promise<void>;
  onClose: () => void;
}) {
  const { pushToast } = useToast();
  const [name, setName] = useState(conversation?.name ?? '');
  const [description, setDescription] = useState(conversation?.description ?? '');
  const [emoji, setEmoji] = useState(conversation?.emoji ?? '💬');
  const [accent, setAccent] = useState(conversation?.accent ?? 'violet');
  const [isPrivate, setIsPrivate] = useState(false);
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [memberQuery, setMemberQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const candidates = users
    .filter((user) => user.id !== currentUserId)
    .filter((user) => {
      const query = memberQuery.trim().toLowerCase();
      if (!query) return true;
      return user.displayName.toLowerCase().includes(query) || user.username.toLowerCase().includes(query);
    });

  const toggleMember = (id: string) => {
    setMemberIds((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setError('请给频道起一个名字');
      return;
    }
    setSaving(true);
    setError('');
    try {
      if (mode === 'create') {
        const { conversation: created } = await api.createConversation({
          type: 'channel',
          name: cleanName,
          description: description.trim(),
          emoji,
          accent,
          isPrivate,
          memberIds: isPrivate ? memberIds : [],
        });
        pushToast(`频道「${created.name}」已创建`, 'success');
        await onSaved(created.id);
      } else if (conversation) {
        const { conversation: updated } = await api.updateConversation(conversation.id, {
          name: cleanName,
          description: description.trim(),
          emoji,
          accent,
        });
        pushToast('频道资料已更新', 'success');
        await onSaved(updated.id);
      }
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '保存失败，请稍后重试');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={mode === 'create' ? '创建一个新频道' : '编辑频道资料'}
      subtitle={mode === 'create' ? '给想法一个聚集的地方，让同频的人找到彼此。' : '换一个名字、图标或颜色，让频道更贴合它的气质。'}
      icon={mode === 'create' ? <Plus size={20} /> : <Hash size={20} />}
      onClose={onClose}
      size="md"
      footer={
        <>
          <div className="modal-foot-spacer" />
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>
            取消
          </button>
          <button type="submit" form="channel-form" className="btn btn-primary" disabled={saving}>
            {saving ? <LoaderCircle size={16} className="spin" /> : <Check size={16} />}
            {mode === 'create' ? '创建频道' : '保存更改'}
          </button>
        </>
      }
    >
      <form id="channel-form" className="channel-form" onSubmit={submit}>
        <div className="channel-identity-row">
          <span
            className="channel-preview-tile"
            style={{ '--tile-accent': accentHex(accent) } as CSSProperties}
            aria-hidden="true"
          >
            {emoji}
          </span>
          <div className="channel-identity-copy">
            <b>{name.trim() || '频道预览'}</b>
            <span>{description.trim() || '在这里写一句让人想加入的介绍。'}</span>
          </div>
        </div>

        <label className="field">
          <span>频道名称</span>
          <div className="input-shell">
            <Hash size={16} />
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={28}
              placeholder="例如：周末放映室"
              disabled={saving}
              data-autofocus
            />
          </div>
        </label>

        <label className="field">
          <span>频道介绍</span>
          <div className="input-shell textarea-shell">
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={160}
              rows={2}
              placeholder="这里适合聊些什么？"
              disabled={saving}
            />
          </div>
        </label>

        <div className="field">
          <span>频道图标</span>
          <div className="emoji-choice-grid channel-emoji-grid">
            {CHANNEL_EMOJIS.map((item) => (
              <button
                key={item}
                type="button"
                className={cn('emoji-choice', emoji === item && 'active')}
                onClick={() => setEmoji(item)}
                aria-label={`选择图标 ${item}`}
                aria-pressed={emoji === item}
                disabled={saving}
              >
                {item}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <span>主题色</span>
          <div className="accent-choice-row">
            {CHANNEL_ACCENTS.map((color) => (
              <button
                key={color}
                type="button"
                className={cn('accent-dot', accent === color && 'active')}
                style={{ '--accent-dot': accentHex(color) } as CSSProperties}
                onClick={() => setAccent(color)}
                aria-label={`选择主题色 ${color}`}
                aria-pressed={accent === color}
                disabled={saving}
              >
                {accent === color && <Check size={15} strokeWidth={3} />}
              </button>
            ))}
          </div>
        </div>

        {mode === 'create' && (
          <>
            <div className="field">
              <span>谁可以加入</span>
              <div className="privacy-cards" role="radiogroup" aria-label="频道可见性">
                <button
                  type="button"
                  role="radio"
                  aria-checked={!isPrivate}
                  className={cn('privacy-card', !isPrivate && 'active')}
                  onClick={() => setIsPrivate(false)}
                  disabled={saving}
                >
                  <span className="privacy-icon">
                    <Globe2 size={19} />
                  </span>
                  <b>公开频道</b>
                  <small>所有人都能在「探索公开频道」中发现并加入。</small>
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={isPrivate}
                  className={cn('privacy-card', isPrivate && 'active')}
                  onClick={() => setIsPrivate(true)}
                  disabled={saving}
                >
                  <span className="privacy-icon">
                    <Lock size={18} />
                  </span>
                  <b>私密频道</b>
                  <small>只有你邀请的成员可见，适合小团队或私密话题。</small>
                </button>
              </div>
            </div>

            {isPrivate && (
              <div className="field invite-field">
                <span>
                  邀请成员 <em>{memberIds.length} 人已选</em>
                </span>
                <div className="input-shell compact-shell">
                  <Search size={15} />
                  <input
                    value={memberQuery}
                    onChange={(event) => setMemberQuery(event.target.value)}
                    placeholder="搜索成员昵称或用户名"
                    disabled={saving}
                  />
                </div>
                <div className="invite-list">
                  {candidates.length === 0 && <div className="invite-empty">没有找到匹配的成员</div>}
                  {candidates.map((user) => {
                    const selected = memberIds.includes(user.id);
                    return (
                      <button
                        key={user.id}
                        type="button"
                        className={cn('invite-row', selected && 'selected')}
                        onClick={() => toggleMember(user.id)}
                        aria-pressed={selected}
                        disabled={saving}
                      >
                        <Avatar user={user} size="sm" showPresence />
                        <span className="invite-copy">
                          <b>{user.displayName}</b>
                          <small>@{user.username}</small>
                        </span>
                        <span className="invite-check">{selected && <Check size={14} strokeWidth={3} />}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}

        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}
        {mode === 'edit' && (
          <p className="form-note">
            <Users size={14} /> 当前有 {conversation?.memberCount ?? 0} 位成员，修改后会实时同步给所有人。
          </p>
        )}
      </form>
    </Modal>
  );
}
