import { useEffect, useRef, useState } from 'react';
import { EMOJI_GROUPS, REACTION_EMOJIS } from '@shared/constants';
import { cn } from '@/lib/utils';

export function EmojiPicker({
  onPick,
  mode = 'full',
  onClose,
  className,
}: {
  onPick: (emoji: string) => void;
  mode?: 'full' | 'compact';
  onClose?: () => void;
  className?: string;
}) {
  const [group, setGroup] = useState(EMOJI_GROUPS[0]!.id);
  const rootRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!onClose) return;
    const handleMouseDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) onCloseRef.current?.();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current?.();
    };
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  if (mode === 'compact') {
    return (
      <div ref={rootRef} className={cn('emoji-compact', className)} role="menu" aria-label="选择表情回应">
        {REACTION_EMOJIS.map((emoji) => (
          <button
            key={emoji}
            type="button"
            className="emoji-compact-btn"
            onClick={() => onPick(emoji)}
            aria-label={`用 ${emoji} 回应`}
          >
            {emoji}
          </button>
        ))}
      </div>
    );
  }

  const activeGroup = EMOJI_GROUPS.find((item) => item.id === group) ?? EMOJI_GROUPS[0]!;

  return (
    <div ref={rootRef} className={cn('emoji-panel-popover', className)} role="dialog" aria-label="表情选择器">
      <div className="emoji-group-tabs" role="tablist" aria-label="表情分类">
        {EMOJI_GROUPS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={group === item.id}
            className={cn('emoji-group-tab', group === item.id && 'active')}
            onClick={() => setGroup(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div className="emoji-grid">
        {activeGroup.emojis.map((emoji) => (
          <button key={emoji} type="button" className="emoji-btn" onClick={() => onPick(emoji)} aria-label={`插入表情 ${emoji}`}>
            {emoji}
          </button>
        ))}
      </div>
    </div>
  );
}
