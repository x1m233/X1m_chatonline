import { useMemo, useState } from 'react';
import { ArrowRight, LoaderCircle, MessageCirclePlus, Search } from 'lucide-react';
import type { UserMe, UserPublic } from '@shared/types';
import { formatLastSeen } from '@/lib/utils';
import { Avatar } from './Avatar';
import { Modal } from './Modal';

export function NewDmModal({
  users,
  currentUser,
  onStartDm,
  onClose,
}: {
  users: UserPublic[];
  currentUser: UserMe;
  onStartDm: (user: UserPublic) => Promise<void> | void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return users
      .filter((user) => user.id !== currentUser.id)
      .filter(
        (user) =>
          !term ||
          user.displayName.toLowerCase().includes(term) ||
          user.username.toLowerCase().includes(term) ||
          user.statusText.toLowerCase().includes(term),
      );
  }, [users, currentUser.id, query]);
  const online = filtered.filter((user) => user.presence === 'online' || user.presence === 'dnd' || user.presence === 'away');
  const offline = filtered.filter((user) => user.presence === 'offline');

  const choose = async (user: UserPublic) => {
    setBusyId(user.id);
    try {
      await onStartDm(user);
      onClose();
    } finally {
      setBusyId(null);
    }
  };

  const renderList = (list: UserPublic[]) =>
    list.map((user) => (
      <button
        key={user.id}
        type="button"
        className="dm-picker-row"
        onClick={() => void choose(user)}
        disabled={busyId !== null}
        data-testid={`new-dm-user-${user.username}`}
      >
        <Avatar user={user} size="md" showPresence />
        <span className="dm-picker-copy">
          <b>{user.displayName}</b>
          <small>
            @{user.username} · {user.statusText || formatLastSeen(user.lastSeenAt, user.presence)}
          </small>
        </span>
        {busyId === user.id ? <LoaderCircle size={17} className="spin" /> : <ArrowRight size={16} />}
      </button>
    ));

  return (
    <Modal
      title="发起一段新私信"
      subtitle="选择一位成员，开始只有你们两个人看得到的对话。"
      icon={<MessageCirclePlus size={20} />}
      onClose={onClose}
      size="sm"
    >
      <div className="input-shell dm-search">
        <Search size={16} />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="搜索昵称、用户名或状态"
          data-autofocus
        />
      </div>
      <div className="dm-picker-list">
        {filtered.length === 0 && <div className="dm-picker-empty">没有找到匹配的成员</div>}
        {online.length > 0 && (
          <div className="dm-picker-group">
            <span className="dm-picker-heading">当前在线 · {online.length}</span>
            {renderList(online)}
          </div>
        )}
        {offline.length > 0 && (
          <div className="dm-picker-group">
            <span className="dm-picker-heading">其他成员 · {offline.length}</span>
            {renderList(offline)}
          </div>
        )}
      </div>
    </Modal>
  );
}
