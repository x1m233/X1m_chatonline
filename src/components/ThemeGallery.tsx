import { Check, Moon, Palette, Rows3, Rows4, Sun } from 'lucide-react';
import type { Density, ThemeId } from '@shared/types';
import { THEMES } from '@/lib/themes';
import { cn } from '@/lib/utils';
import { Modal } from './Modal';

export function ThemeGallery({
  currentTheme,
  currentDensity,
  onSelectTheme,
  onSelectDensity,
  onClose,
}: {
  currentTheme: ThemeId;
  currentDensity: Density;
  onSelectTheme: (theme: ThemeId) => void;
  onSelectDensity: (density: Density) => void;
  onClose: () => void;
}) {
  return (
    <Modal
      title="主题皮肤"
      subtitle="六种气质，同一个舒服的聊天空间。点击即可实时预览。"
      icon={<Palette size={20} />}
      onClose={onClose}
      size="lg"
    >
      <div className="theme-grid">
        {THEMES.map((theme) => {
          const active = theme.id === currentTheme;
          return (
            <button
              key={theme.id}
              type="button"
              className={cn('theme-card', active && 'active')}
              onClick={() => onSelectTheme(theme.id)}
              aria-pressed={active}
              data-testid={`theme-${theme.id}`}
            >
              <div className="theme-preview" data-theme={theme.id} aria-hidden="true">
                <div className="tp-sidebar">
                  <span className="tp-logo" />
                  <span className="tp-nav active" />
                  <span className="tp-nav" />
                  <span className="tp-nav short" />
                  <span className="tp-avatar" />
                </div>
                <div className="tp-main">
                  <div className="tp-top">
                    <span />
                    <i />
                  </div>
                  <div className="tp-messages">
                    <div className="tp-msg other">
                      <span className="tp-mini-avatar" />
                      <p />
                    </div>
                    <div className="tp-msg own">
                      <p />
                    </div>
                    <div className="tp-msg other">
                      <span className="tp-mini-avatar" />
                      <p className="short" />
                    </div>
                  </div>
                  <div className="tp-composer">
                    <span />
                    <i />
                  </div>
                </div>
              </div>
              <div className="theme-card-body">
                <div className="theme-card-title">
                  <div>
                    <strong>{theme.name}</strong>
                    <span>{theme.subtitle}</span>
                  </div>
                  <span className="theme-mode-icon">{theme.isDark ? <Moon size={14} /> : <Sun size={14} />}</span>
                </div>
                <p>{theme.description}</p>
                <div className="theme-card-foot">
                  <div className="theme-swatches">
                    {theme.swatches.map((color) => (
                      <i key={color} style={{ background: color }} />
                    ))}
                  </div>
                  <span>{theme.mood}</span>
                </div>
              </div>
              {active && (
                <span className="theme-check">
                  <Check size={14} strokeWidth={3} />
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="density-row">
        <div>
          <b>界面密度</b>
          <span>决定消息列表的留白与节奏</span>
        </div>
        <div className="segmented-control" role="group" aria-label="界面密度">
          <button
            type="button"
            className={cn(currentDensity === 'comfortable' && 'active')}
            onClick={() => onSelectDensity('comfortable')}
            aria-pressed={currentDensity === 'comfortable'}
          >
            <Rows3 size={15} /> 舒适
          </button>
          <button
            type="button"
            className={cn(currentDensity === 'compact' && 'active')}
            onClick={() => onSelectDensity('compact')}
            aria-pressed={currentDensity === 'compact'}
          >
            <Rows4 size={15} /> 紧凑
          </button>
        </div>
      </div>
    </Modal>
  );
}
