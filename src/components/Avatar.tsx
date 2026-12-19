import type { Presence, UserPublic } from '@shared/types';
import { cn } from '@/lib/utils';

type AvatarUser = Pick<UserPublic, 'displayName' | 'avatarEmoji' | 'avatarColor'> & { presence?: Presence };

export function Avatar({
  user,
  size = 'md',
  showPresence = false,
  className,
  ring = false,
}: {
  user: AvatarUser;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  showPresence?: boolean;
  className?: string;
  ring?: boolean;
}) {
  return (
    <span
      className={cn('avatar', `avatar-${size}`, `avatar-tone-${user.avatarColor}`, ring && 'avatar-ring', className)}
      title={user.displayName}
      aria-label={user.displayName}
    >
      <span className="avatar-emoji" aria-hidden="true">
        {user.avatarEmoji || '🌙'}
      </span>
      {showPresence && user.presence && (
        <span className={cn('presence-dot', `presence-${user.presence}`)} aria-label={`状态：${user.presence}`} />
      )}
    </span>
  );
}
