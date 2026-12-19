import { useEffect, useState } from 'react';
import { Compass, LoaderCircle, Plus, RefreshCw, Users } from 'lucide-react';
import type { DiscoverableChannel } from '@shared/types';
import { api, ApiError } from '@/lib/api';
import { accentHex } from '@/lib/utils';
import { Modal } from './Modal';
import { useToast } from './ToastProvider';

export function DiscoverModal({
  onJoined,
  onClose,
}: {
  onJoined: (conversationId: string) => void | Promise<void>;
  onClose: () => void;
}) {
  const { pushToast } = useToast();
  const [channels, setChannels] = useState<DiscoverableChannel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [joiningId, setJoiningId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const { channels: list } = await api.discover();
      setChannels(list);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '加载失败，请稍后重试');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const join = async (channel: DiscoverableChannel) => {
    setJoiningId(channel.id);
    try {
      const { conversation } = await api.joinConversation(channel.id);
      pushToast(`已加入「${conversation.name}」`, 'success');
      await onJoined(conversation.id);
      onClose();
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : '加入失败，请稍后重试', 'error');
    } finally {
      setJoiningId(null);
    }
  };

  return (
    <Modal
      title="探索公开频道"
      subtitle="找到同频的话题，轻轻敲门就能加入。"
      icon={<Compass size={20} />}
      onClose={onClose}
      size="md"
    >
      {loading ? (
        <div className="modal-loading">
          <LoaderCircle size={20} className="spin" /> 正在寻找有趣的频道…
        </div>
      ) : error ? (
        <div className="modal-error">
          <p>{error}</p>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void load()}>
            <RefreshCw size={14} /> 重新加载
          </button>
        </div>
      ) : channels.length === 0 ? (
        <div className="discover-empty">
          <span>
            <Compass size={28} />
          </span>
          <h3>所有公开频道都已经在你的列表里</h3>
          <p>想开辟一个新话题？可以创建一个属于自己的频道。</p>
        </div>
      ) : (
        <div className="discover-list">
          {channels.map((channel) => (
            <div key={channel.id} className="discover-card">
              <span
                className="discover-tile"
                style={{ '--tile-accent': accentHex(channel.accent) } as React.CSSProperties}
                aria-hidden="true"
              >
                {channel.emoji}
              </span>
              <div className="discover-copy">
                <b>{channel.name}</b>
                <p>{channel.description || '这个频道还没有填写介绍。'}</p>
                <small>
                  <Users size={12} /> {channel.memberCount} 位成员 · 由 {channel.ownerName} 创建
                </small>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm discover-join"
                onClick={() => void join(channel)}
                disabled={joiningId !== null}
              >
                {joiningId === channel.id ? <LoaderCircle size={14} className="spin" /> : <Plus size={15} />}
                加入
              </button>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
