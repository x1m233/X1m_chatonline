import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Download, X } from 'lucide-react';
import type { Attachment } from '@shared/types';
import { formatFileSize } from '@/lib/utils';

export function ImageLightbox({ attachment, onClose }: { attachment: Attachment; onClose: () => void }) {
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  return createPortal(
    <div
      className="lightbox-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`查看图片 ${attachment.originalName}`}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="lightbox-top">
        <div>
          <b>{attachment.originalName}</b>
          <span>{formatFileSize(attachment.size)}</span>
        </div>
        <div className="lightbox-actions">
          <a className="lightbox-btn" href={attachment.url} download={attachment.originalName} target="_blank" rel="noreferrer" aria-label="下载图片">
            <Download size={19} />
          </a>
          <button type="button" className="lightbox-btn" onClick={onClose} aria-label="关闭图片预览">
            <X size={20} />
          </button>
        </div>
      </div>
      <div className="lightbox-image-wrap">
        <img src={attachment.url} alt={attachment.originalName} />
      </div>
    </div>,
    document.body,
  );
}
