import { cn } from '@/lib/utils';

export function Logo({ compact = false, className }: { compact?: boolean; className?: string }) {
  return (
    <div className={cn('brand', compact && 'brand-compact', className)}>
      <div className="brand-mark" aria-hidden="true">
        <svg viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path
            d="M10.5 11.5C10.5 9.57 12.07 8 14 8H26C27.93 8 29.5 9.57 29.5 11.5V22C29.5 23.93 27.93 25.5 26 25.5H19.2L13.3 30.2C12.43 30.89 11.15 30.27 11.15 29.16L11.05 25.36C10.73 25.19 10.5 24.86 10.5 24.5V11.5Z"
            fill="white"
            fillOpacity="0.96"
          />
          <path d="M26.8 6.2L28.1 9.5L31.4 10.8L28.1 12.1L26.8 15.4L25.5 12.1L22.2 10.8L25.5 9.5L26.8 6.2Z" fill="#FFE59A" />
          <circle cx="16" cy="15.5" r="1.65" fill="#6C5CE7" />
          <circle cx="20.5" cy="15.5" r="1.65" fill="#6C5CE7" fillOpacity="0.72" />
          <circle cx="25" cy="15.5" r="1.65" fill="#6C5CE7" fillOpacity="0.42" />
        </svg>
      </div>
      {!compact && (
        <div className="brand-type">
          <span className="brand-name">X1M</span>
          <span className="brand-suffix">Chat</span>
        </div>
      )}
    </div>
  );
}
