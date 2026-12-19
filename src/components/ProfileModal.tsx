import { useState, type FormEvent } from 'react';
import {
  Bell,
  BellRing,
  Check,
  CircleUserRound,
  LoaderCircle,
  LogOut,
  Palette,
  Sparkles,
  Volume2,
} from 'lucide-react';
import type { Presence, UserMe } from '@shared/types';
import { AVATAR_COLORS, AVATAR_EMOJIS } from '@shared/constants';
import { api, ApiError } from '@/lib/api';
import { playNotificationChime } from '@/lib/sound';
import { cn } from '@/lib/utils';
import { Avatar } from './Avatar';
import { Modal } from './Modal';
import { useToast } from './ToastProvider';

const PRESENCE_OPTIONS: { id: 'online' | 'away' | 'dnd'; label: string; hint: string }[] = [
  { id: 'online', label: '在线', hint: '随时可以收到回复' },
  { id: 'away', label: '暂离', hint: '暂时不在座位旁' },
  { id: 'dnd', label: '请勿打扰', hint: '专注中，稍后回复' },
];

export function ProfileModal({
  user,
  onUpdated,
  onLogout,
  onClose,
}: {
  user: UserMe;
  onUpdated: (user: UserMe) => void;
  onLogout: () => Promise<void>;
  onClose: () => void;
}) {
  const { pushToast } = useToast();
  const [displayName, setDisplayName] = useState(user.displayName);
  const [bio, setBio] = useState(user.bio);
  const [statusText, setStatusText] = useState(user.statusText);
  const [avatarEmoji, setAvatarEmoji] = useState(user.avatarEmoji);
  const [avatarColor, setAvatarColor] = useState(user.avatarColor);
  const [presence, setPresence] = useState<Exclude<Presence, 'offline'>>(
    user.presence === 'offline' ? 'online' : user.presence,
  );
  const [notificationsEnabled, setNotificationsEnabled] = useState(user.notificationsEnabled);
  const [soundEnabled, setSoundEnabled] = useState(user.soundEnabled);
  const [saving, setSaving] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutArmed, setLogoutArmed] = useState(false);

  const toggleNotifications = async () => {
    if (notificationsEnabled) {
      setNotificationsEnabled(false);
      return;
    }
    if (!('Notification' in window)) {
      pushToast('当前浏览器不支持桌面通知', 'info');
      return;
    }
    if (Notification.permission === 'denied') {
      pushToast('浏览器已禁止通知，请在站点权限设置中重新开启', 'error');
      return;
    }
    const permission =
      Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    if (permission === 'granted') {
      setNotificationsEnabled(true);
      pushToast('桌面通知已开启', 'success');
    } else {
      pushToast('未获得通知权限，已保持关闭', 'info');
    }
  };

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    if (next) playNotificationChime();
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const cleanName = displayName.trim();
    if (!cleanName) {
      pushToast('昵称不能为空', 'error');
      return;
    }
    setSaving(true);
    try {
      const { user: updated } = await api.updateMe({
        displayName: cleanName,
        bio: bio.trim(),
        statusText: statusText.trim(),
        avatarEmoji,
        avatarColor,
        presence,
        notificationsEnabled,
        soundEnabled,
      });
      onUpdated(updated);
      pushToast('个人资料已更新', 'success');
      onClose();
    } catch (error) {
      pushToast(error instanceof ApiError ? error.message : '保存失败，请稍后重试', 'error');
    } finally {
      setSaving(false);
    }
  };

  const logout = async () => {
    if (!logoutArmed) {
      setLogoutArmed(true);
      return;
    }
    setLoggingOut(true);
    try {
      await onLogout();
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <Modal
      title="个人资料与偏好"
      subtitle="把自己调成喜欢的样子，也决定怎样被提醒。"
      icon={<CircleUserRound size={20} />}
      onClose={onClose}
      size="lg"
      footer={
        <>
          <button
            type="button"
            className={cn('btn btn-danger-soft btn-sm logout-btn', logoutArmed && 'armed')}
            onClick={() => void logout()}
            disabled={loggingOut || saving}
          >
            {loggingOut ? <LoaderCircle size={15} className="spin" /> : <LogOut size={15} />}
            {logoutArmed ? '再次点击确认退出' : '退出登录'}
          </button>
          <div className="modal-foot-spacer" />
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>
            取消
          </button>
          <button type="submit" form="profile-form" className="btn btn-primary" disabled={saving}>
            {saving ? <LoaderCircle size={16} className="spin" /> : <Check size={16} />}
            保存更改
          </button>
        </>
      }
    >
      <form id="profile-form" className="profile-form" onSubmit={submit}>
        <div className="profile-top">
          <div className="profile-avatar-preview">
            <Avatar
              user={{ displayName: displayName || user.displayName, avatarEmoji, avatarColor, presence }}
              size="xl"
              showPresence
              ring
            />
            <div>
              <b>{displayName || '你的昵称'}</b>
              <span>@{user.username}</span>
            </div>
          </div>
          <span className="profile-joined">
            {new Date(user.createdAt).toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' })} 加入
          </span>
        </div>

        <div className="form-grid two">
          <label className="field">
            <span>昵称</span>
            <div className="input-shell">
              <Sparkles size={16} />
              <input value={displayName} onChange={(event) => setDisplayName(event.target.value)} maxLength={24} disabled={saving} />
            </div>
          </label>
          <label className="field">
            <span>此刻的状态</span>
            <div className="input-shell">
              <BellRing size={16} />
              <input
                value={statusText}
                onChange={(event) => setStatusText(event.target.value)}
                maxLength={60}
                placeholder="例如：正在打磨新提案"
                disabled={saving}
              />
            </div>
          </label>
        </div>

        <label className="field">
          <span>个人简介</span>
          <div className="input-shell textarea-shell">
            <textarea
              value={bio}
              onChange={(event) => setBio(event.target.value)}
              maxLength={160}
              rows={3}
              placeholder="用一两句话介绍自己，或者写下最近在做的事。"
              disabled={saving}
            />
          </div>
          <small className="field-count">{bio.length}/160</small>
        </label>

        <div className="form-grid two">
          <div className="field">
            <span>头像表情</span>
            <div className="emoji-choice-grid">
              {AVATAR_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  className={cn('emoji-choice', avatarEmoji === emoji && 'active')}
                  onClick={() => setAvatarEmoji(emoji)}
                  aria-label={`选择头像 ${emoji}`}
                  aria-pressed={avatarEmoji === emoji}
                  disabled={saving}
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <span>头像底色</span>
            <div className="color-choice-row">
              {AVATAR_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  className={cn('avatar-color-choice', `avatar-tone-${color}`, avatarColor === color && 'active')}
                  onClick={() => setAvatarColor(color)}
                  aria-label={`选择底色 ${color}`}
                  aria-pressed={avatarColor === color}
                  disabled={saving}
                >
                  {avatarColor === color && <Check size={16} strokeWidth={3} />}
                </button>
              ))}
            </div>
            <div className="presence-choice">
              <span className="field-sublabel">在线状态</span>
              <div className="segmented-control small">
                {PRESENCE_OPTIONS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    className={cn(presence === option.id && 'active')}
                    onClick={() => setPresence(option.id)}
                    title={option.hint}
                    aria-pressed={presence === option.id}
                    disabled={saving}
                  >
                    <i className={`presence-dot presence-${option.id}`} />
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="preference-panel">
          <div className="preference-row">
            <span className="pref-icon">{notificationsEnabled ? <BellRing size={18} /> : <Bell size={18} />}</span>
            <div className="pref-copy">
              <b>桌面通知</b>
              <small>当页面在后台时，通过系统通知告诉你有人发来新消息。</small>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={notificationsEnabled}
              aria-label="桌面通知"
              className={cn('switch', notificationsEnabled && 'on')}
              onClick={() => void toggleNotifications()}
              disabled={saving}
            >
              <span />
            </button>
          </div>
          <div className="preference-row">
            <span className="pref-icon">{soundEnabled ? <Volume2 size={18} /> : <Palette size={18} />}</span>
            <div className="pref-copy">
              <b>消息提示音</b>
              <small>收到新消息时，播放一声轻柔的双音提示。</small>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={soundEnabled}
              aria-label="消息提示音"
              className={cn('switch', soundEnabled && 'on')}
              onClick={toggleSound}
              disabled={saving}
            >
              <span />
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
