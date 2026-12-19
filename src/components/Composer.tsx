import { useEffect, useRef, useState, type ClipboardEvent, type DragEvent, type FormEvent, type KeyboardEvent } from 'react';
import {
  CornerUpLeft,
  FileText,
  Image as ImageIcon,
  LoaderCircle,
  Paperclip,
  SendHorizontal,
  Smile,
  UploadCloud,
  X,
} from 'lucide-react';
import type { Attachment } from '@shared/types';
import { MESSAGE_MAX_LENGTH } from '@shared/constants';
import { ApiError, uploadAttachment } from '@/lib/api';
import { cn, formatFileSize } from '@/lib/utils';
import { EmojiPicker } from './EmojiPicker';
import { useToast } from './ToastProvider';

export interface ReplyTarget {
  messageId: string;
  senderName: string;
  snippet: string;
}

const UPLOAD_ACCEPT =
  'image/png,image/jpeg,image/gif,image/webp,image/avif,.pdf,.txt,.md,.csv,.json,.zip,.docx,.doc,.xlsx,.xls,.pptx,.ppt,.mp3,.m4a,.ogg,.wav,.mp4,.webm';
const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

export function Composer({
  conversationId,
  conversationName,
  replyTarget,
  onCancelReply,
  onSend,
  onTyping,
  disabled = false,
}: {
  conversationId: string;
  conversationName: string;
  replyTarget: ReplyTarget | null;
  onCancelReply: () => void;
  onSend: (content: string, attachment: Attachment | null, replyToId: string | null) => void;
  onTyping: (typing: boolean) => void;
  disabled?: boolean;
}) {
  const { pushToast } = useToast();
  const [text, setText] = useState('');
  const [attachment, setAttachment] = useState<Attachment | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadingName, setUploadingName] = useState('');
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const emojiAnchorRef = useRef<HTMLDivElement>(null);
  const typingTimerRef = useRef<number | null>(null);
  const dragDepthRef = useRef(0);
  const typingRef = useRef(onTyping);
  typingRef.current = onTyping;

  useEffect(() => {
    setText('');
    setAttachment(null);
    setUploading(false);
    setUploadProgress(0);
    setEmojiOpen(false);
    setDragOver(false);
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    typingRef.current(false);
  }, [conversationId]);

  useEffect(() => {
    return () => {
      if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
      typingRef.current(false);
    };
  }, []);

  useEffect(() => {
    if (!emojiOpen) return;
    const handleMouseDown = (event: MouseEvent) => {
      if (!emojiAnchorRef.current?.contains(event.target as Node)) setEmojiOpen(false);
    };
    document.addEventListener('mousedown', handleMouseDown);
    return () => document.removeEventListener('mousedown', handleMouseDown);
  }, [emojiOpen]);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = 'auto';
    textarea.style.height = `${Math.min(textarea.scrollHeight, 168)}px`;
  }, [text]);

  const stopTyping = () => {
    if (typingTimerRef.current) {
      window.clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    typingRef.current(false);
  };

  const signalTyping = (value: string) => {
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    if (value.trim()) {
      typingRef.current(true);
      typingTimerRef.current = window.setTimeout(() => {
        typingTimerRef.current = null;
        typingRef.current(false);
      }, 1600);
    } else {
      typingRef.current(false);
    }
  };

  const handleFiles = async (file: File | null | undefined) => {
    if (!file) return;
    if (uploading) return;
    if (file.size > MAX_UPLOAD_BYTES) {
      pushToast('文件超过 20 MB 上限，请选择更小的文件', 'error');
      return;
    }
    if (file.size === 0) {
      pushToast('不能发送空文件', 'error');
      return;
    }
    setUploading(true);
    setUploadProgress(0);
    setUploadingName(file.name);
    try {
      const uploaded = await uploadAttachment(file, setUploadProgress);
      setAttachment(uploaded);
      window.setTimeout(() => textareaRef.current?.focus(), 30);
    } catch (error) {
      pushToast(error instanceof ApiError ? error.message : '上传失败，请稍后重试', 'error');
    } finally {
      setUploading(false);
      setUploadProgress(0);
      setUploadingName('');
    }
  };

  const submit = () => {
    if (disabled || uploading) return;
    const content = text.trim();
    if (!content && !attachment) return;
    if (Array.from(content).length > MESSAGE_MAX_LENGTH) {
      pushToast(`消息最多 ${MESSAGE_MAX_LENGTH} 个字符`, 'error');
      return;
    }
    const outgoingAttachment = attachment;
    const replyId = replyTarget?.messageId ?? null;
    setText('');
    setAttachment(null);
    setEmojiOpen(false);
    stopTyping();
    onSend(content, outgoingAttachment, replyId);
    window.setTimeout(() => textareaRef.current?.focus(), 20);
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    submit();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Escape') {
      if (emojiOpen) setEmojiOpen(false);
      else if (replyTarget) onCancelReply();
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  };

  const insertEmoji = (emoji: string) => {
    const textarea = textareaRef.current;
    const start = textarea?.selectionStart ?? text.length;
    const end = textarea?.selectionEnd ?? text.length;
    const next = `${text.slice(0, start)}${emoji}${text.slice(end)}`;
    setText(next);
    signalTyping(next);
    window.requestAnimationFrame(() => {
      textarea?.focus();
      const cursor = start + emoji.length;
      textarea?.setSelectionRange(cursor, cursor);
    });
  };

  const handlePaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = Array.from(event.clipboardData.files);
    if (files.length > 0) {
      event.preventDefault();
      void handleFiles(files[0]);
    }
  };

  const handleDragEnter = (event: DragEvent) => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    dragDepthRef.current += 1;
    setDragOver(true);
  };

  const handleDragLeave = (event: DragEvent) => {
    if (!event.dataTransfer.types.includes('Files')) return;
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setDragOver(false);
  };

  const handleDrop = (event: DragEvent) => {
    if (!event.dataTransfer.files.length) return;
    event.preventDefault();
    dragDepthRef.current = 0;
    setDragOver(false);
    void handleFiles(event.dataTransfer.files[0]);
  };

  const canSend = Boolean(text.trim() || attachment) && !uploading && !disabled;
  const showCounter = text.length > MESSAGE_MAX_LENGTH - 300;

  return (
    <div
      className="composer-wrap"
      onDragEnter={handleDragEnter}
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes('Files')) event.preventDefault();
      }}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div className="composer-inner">
        {replyTarget && (
          <div className="composer-reply">
            <CornerUpLeft size={15} />
            <div className="composer-reply-copy">
              <b>回复 {replyTarget.senderName}</b>
              <span>{replyTarget.snippet}</span>
            </div>
            <button type="button" className="tiny-icon-btn" onClick={onCancelReply} aria-label="取消回复">
              <X size={15} />
            </button>
          </div>
        )}

        {(uploading || attachment) && (
          <div className="attachment-tray">
            {uploading ? (
              <>
                <span className="attachment-tray-icon">
                  <LoaderCircle size={18} className="spin" />
                </span>
                <div className="attachment-tray-info">
                  <b>{uploadingName || '正在上传…'}</b>
                  <div className="upload-progress">
                    <span style={{ width: `${uploadProgress}%` }} />
                  </div>
                </div>
                <span className="upload-percent">{uploadProgress}%</span>
              </>
            ) : (
              attachment && (
                <>
                  {attachment.kind === 'image' ? (
                    <img className="attachment-thumb" src={attachment.url} alt={attachment.originalName} />
                  ) : (
                    <span className="attachment-tray-icon file">
                      <FileText size={19} />
                    </span>
                  )}
                  <div className="attachment-tray-info">
                    <b>{attachment.originalName}</b>
                    <small>
                      {attachment.kind === 'image' ? '图片' : '文件'} · {formatFileSize(attachment.size)} · 已就绪
                    </small>
                  </div>
                  <button type="button" className="tiny-icon-btn" onClick={() => setAttachment(null)} aria-label="移除附件">
                    <X size={16} />
                  </button>
                </>
              )
            )}
          </div>
        )}

        <form className={cn('composer', dragOver && 'drag-over')} onSubmit={handleSubmit}>
          <input
            ref={fileInputRef}
            type="file"
            accept={UPLOAD_ACCEPT}
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              void handleFiles(file);
            }}
            tabIndex={-1}
          />
          <button
            type="button"
            className="composer-icon-btn"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading || disabled}
            aria-label="上传图片或文件"
            title="上传图片或文件"
          >
            <Paperclip size={19} />
          </button>

          <div className="emoji-anchor" ref={emojiAnchorRef}>
            <button
              type="button"
              className={cn('composer-icon-btn', emojiOpen && 'active')}
              onClick={() => setEmojiOpen((value) => !value)}
              disabled={disabled}
              aria-label="选择表情"
              aria-expanded={emojiOpen}
              title="表情"
            >
              <Smile size={19} />
            </button>
            {emojiOpen && <EmojiPicker onPick={insertEmoji} className="composer-emoji-popover" />}
          </div>

          <textarea
            ref={textareaRef}
            className="composer-input"
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              signalTyping(event.target.value);
            }}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            placeholder={`发消息到 ${conversationName}…`}
            rows={1}
            maxLength={MESSAGE_MAX_LENGTH * 2}
            disabled={disabled}
            aria-label="输入消息"
            autoComplete="off"
          />

          {showCounter && (
            <span className={cn('char-counter', text.length > MESSAGE_MAX_LENGTH && 'over')}>
              {Array.from(text).length}/{MESSAGE_MAX_LENGTH}
            </span>
          )}

          <button
            type="submit"
            className="composer-send"
            disabled={!canSend}
            aria-label="发送消息"
            title="发送 (Enter)"
          >
            {uploading ? <LoaderCircle size={18} className="spin" /> : <SendHorizontal size={18} />}
          </button>
        </form>
        <div className="composer-hint">
          <span>
            <kbd>Enter</kbd> 发送 · <kbd>Shift</kbd> + <kbd>Enter</kbd> 换行
          </span>
          <span className="composer-hint-files">
            <ImageIcon size={12} /> 支持拖拽、粘贴图片或文件
          </span>
        </div>
      </div>

      {dragOver && (
        <div className="drop-overlay" aria-hidden="true">
          <div className="drop-overlay-card">
            <UploadCloud size={30} />
            <b>松开即可上传</b>
            <span>图片、文档、音视频，最大 20 MB</span>
          </div>
        </div>
      )}
    </div>
  );
}
