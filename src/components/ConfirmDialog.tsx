import { useState } from 'react';
import { AlertTriangle, LoaderCircle } from 'lucide-react';
import { Modal } from './Modal';
import { useToast } from './ToastProvider';

export function ConfirmDialog({
  title,
  message,
  confirmLabel = '确认',
  tone = 'danger',
  onConfirm,
  onClose,
}: {
  title: string;
  message: string;
  confirmLabel?: string;
  tone?: 'danger' | 'primary';
  onConfirm: () => void | Promise<void>;
  onClose: () => void;
}) {
  const { pushToast } = useToast();
  const [busy, setBusy] = useState(false);

  const confirm = async () => {
    setBusy(true);
    try {
      await onConfirm();
      onClose();
    } catch (error) {
      pushToast(error instanceof Error ? error.message : '操作失败，请稍后重试', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={title} icon={<AlertTriangle size={20} />} onClose={onClose} size="sm">
      <p className="confirm-message">{message}</p>
      <div className="confirm-actions">
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
          再想想
        </button>
        <button
          type="button"
          className={tone === 'danger' ? 'btn btn-danger' : 'btn btn-primary'}
          onClick={() => void confirm()}
          disabled={busy}
          data-autofocus
        >
          {busy && <LoaderCircle size={15} className="spin" />}
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
