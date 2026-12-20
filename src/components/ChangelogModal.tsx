import { useMemo, useState } from 'react';
import { ScrollText } from 'lucide-react';
import currentRaw from '../../CHANGELOG.md?raw';
import legacy0Raw from '../../CHANGELOG.0.x-server.md?raw';
import legacy1Raw from '../../CHANGELOG.1.x.md?raw';
import { cn } from '@/lib/utils';
import { Modal } from './Modal';

type Block =
  | { kind: 'section'; text: string }
  | { kind: 'bullet'; text: string; level: number }
  | { kind: 'numbered'; text: string; marker: string; level: number }
  | { kind: 'paragraph'; text: string };

interface ChangelogEntry {
  version: string;
  date: string;
  blocks: Block[];
}

type ChangelogGroupId = 'current' | 'legacy0' | 'legacy1';

interface ChangelogGroup {
  id: ChangelogGroupId;
  label: string;
  caption: string;
  note: string;
  entries: ChangelogEntry[];
}

function parseChangelog(raw: string): ChangelogEntry[] {
  const entries: ChangelogEntry[] = [];
  let current: ChangelogEntry | null = null;
  for (const rawLine of raw.replace(/\r\n/g, '\n').split('\n')) {
    if (rawLine.startsWith('# ') || rawLine.startsWith('>')) continue;
    if (rawLine.startsWith('## ')) {
      const heading = rawLine.slice(3).trim();
      const match = heading.match(/^(.*?)\s*[-—]\s*(\d{4}-\d{2}-\d{2})\s*$/);
      const version = (match ? match[1]! : heading).trim().replace(/^\[|\]$/g, '');
      current = { version, date: match?.[2] ?? '', blocks: [] };
      entries.push(current);
      continue;
    }
    if (!current) continue;
    const line = rawLine.replace(/\s+$/, '');
    if (!line.trim()) continue;
    if (line.startsWith('### ')) {
      current.blocks.push({ kind: 'section', text: line.slice(4).trim() });
      continue;
    }
    const bullet = line.match(/^(\s*)[-*]\s+(.*)$/);
    if (bullet) {
      current.blocks.push({ kind: 'bullet', text: bullet[2]!.trim(), level: bullet[1]!.length >= 2 ? 1 : 0 });
      continue;
    }
    const numbered = line.match(/^(\s*)(\d+)\.\s+(.*)$/);
    if (numbered) {
      current.blocks.push({
        kind: 'numbered',
        text: numbered[3]!.trim(),
        marker: `${numbered[2]}.`,
        level: numbered[1]!.length >= 2 ? 1 : 0,
      });
      continue;
    }
    current.blocks.push({ kind: 'paragraph', text: line.trim() });
  }
  return entries;
}

const GROUPS: ChangelogGroup[] = [
  {
    id: 'current',
    label: '2.0 新版',
    caption: '2026-12-20',
    note: '当前 X1M Chat 2.0 的更新日志。旧版网页里的更新日志也已完整迁移，可切换到「旧站 0.x」和「原版 1.x」查看。',
    entries: parseChangelog(currentRaw),
  },
  {
    id: 'legacy0',
    label: '旧站 0.x',
    caption: '2026-02-19 — 2026-04-05',
    note: '恢复自 2026-04-05 旧版线上部署（v0.1.8-alpha）的网页更新日志；管理员账号等敏感标识已脱敏，其余内容保持原样。',
    entries: parseChangelog(legacy0Raw),
  },
  {
    id: 'legacy1',
    label: '原版 1.x',
    caption: '2025-10-21 — 2025-11-21',
    note: '恢复自原 GitHub 仓库 1.x 版本的网页更新日志，从 Beta v0.1.0 到 Release 1.0.1 完整保留。',
    entries: parseChangelog(legacy1Raw),
  },
];

function InlineText({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter(Boolean);
  return (
    <>
      {parts.map((part, index) => {
        if (part.startsWith('**') && part.endsWith('**')) {
          return <strong key={index}>{part.slice(2, -2)}</strong>;
        }
        if (part.startsWith('`') && part.endsWith('`')) {
          return <code key={index}>{part.slice(1, -1)}</code>;
        }
        return <span key={index}>{part}</span>;
      })}
    </>
  );
}

export function ChangelogModal({ onClose }: { onClose: () => void }) {
  const [activeTab, setActiveTab] = useState<ChangelogGroupId>('current');
  const group = useMemo(() => GROUPS.find((item) => item.id === activeTab) ?? GROUPS[0]!, [activeTab]);

  return (
    <Modal
      title="更新日志"
      subtitle="从 0.0.1-alpha 到 2.0，每一步都留在这里。"
      icon={<ScrollText size={20} />}
      onClose={onClose}
      size="lg"
      className="changelog-modal"
    >
      <div className="changelog-tabs" role="tablist" aria-label="更新日志分组">
        {GROUPS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={activeTab === item.id}
            className={cn('changelog-tab', activeTab === item.id && 'active')}
            onClick={() => setActiveTab(item.id)}
            data-testid={`changelog-tab-${item.id}`}
          >
            <b>{item.label}</b>
            <small>{item.caption}</small>
          </button>
        ))}
      </div>

      <div className="changelog-context">
        <ScrollText size={14} />
        <span>{group.note}</span>
      </div>

      <div className="changelog-list" role="tabpanel" aria-label={group.label}>
        {group.entries.map((entry, entryIndex) => (
          <article key={`${group.id}-${entry.version}`} className="changelog-entry">
            <div className="changelog-rail" aria-hidden="true">
              <span className="changelog-dot" />
              {entryIndex < group.entries.length - 1 && <span className="changelog-line" />}
            </div>
            <div className="changelog-card">
              <header className="changelog-entry-head">
                <div className="changelog-version-line">
                  <h3>{entry.version}</h3>
                  {group.id === 'current' && entryIndex === 0 && <span className="changelog-latest">当前版本</span>}
                </div>
                {entry.date && <time dateTime={entry.date}>{entry.date}</time>}
              </header>

              {entry.blocks.map((block, blockIndex) => {
                if (block.kind === 'section') {
                  return (
                    <h4 key={blockIndex} className="cl-section">
                      {block.text}
                    </h4>
                  );
                }
                if (block.kind === 'bullet' || block.kind === 'numbered') {
                  return (
                    <div key={blockIndex} className={cn('cl-item', block.level > 0 && 'nested')}>
                      <span className="cl-marker">{block.kind === 'bullet' ? (block.level > 0 ? '◦' : '•') : block.marker}</span>
                      <span>
                        <InlineText text={block.text} />
                      </span>
                    </div>
                  );
                }
                return (
                  <p key={blockIndex} className="cl-paragraph">
                    <InlineText text={block.text} />
                  </p>
                );
              })}
            </div>
          </article>
        ))}
      </div>
    </Modal>
  );
}
