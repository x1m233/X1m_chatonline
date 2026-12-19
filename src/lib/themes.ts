import type { Density, ThemeId } from '@shared/types';

export interface ThemeMeta {
  id: ThemeId;
  name: string;
  subtitle: string;
  description: string;
  isDark: boolean;
  swatches: [string, string, string];
  mood: string;
}

export const THEMES: ThemeMeta[] = [
  {
    id: 'aurora',
    name: '极光',
    subtitle: 'Aurora',
    description: '清晨的雾紫与一点薄荷绿，轻盈、通透。',
    isDark: false,
    swatches: ['#f4f2fb', '#6157e8', '#14b8a6'],
    mood: '明亮 · 清透',
  },
  {
    id: 'midnight',
    name: '午夜',
    subtitle: 'Midnight',
    description: '深蓝夜空与柔和紫光，适合专注和深夜长谈。',
    isDark: true,
    swatches: ['#0b0d18', '#8b7cff', '#f472b6'],
    mood: '深邃 · 专注',
  },
  {
    id: 'sakura',
    name: '樱花',
    subtitle: 'Sakura',
    description: '奶霜粉与莓果色，柔软但不甜腻。',
    isDark: false,
    swatches: ['#fff4f7', '#e24d7c', '#f59e0b'],
    mood: '温柔 · 浪漫',
  },
  {
    id: 'moss',
    name: '松林',
    subtitle: 'Moss',
    description: '雨后的深绿与暖金，安静、有呼吸感。',
    isDark: true,
    swatches: ['#0c1512', '#46c28d', '#f0b45a'],
    mood: '静谧 · 自然',
  },
  {
    id: 'neon',
    name: '霓虹',
    subtitle: 'Neon',
    description: '电光洋红撞上冰蓝，为灵感加一点失真。',
    isDark: true,
    swatches: ['#090912', '#ff3dc8', '#42e8ff'],
    mood: '大胆 · 未来',
  },
  {
    id: 'clay',
    name: '陶土',
    subtitle: 'Clay',
    description: '纸张般的暖米色与陶土红，像一本旧手账。',
    isDark: false,
    swatches: ['#f3ede4', '#bf593b', '#2e7d6b'],
    mood: '温暖 · 手作',
  },
];

export const THEME_STORAGE_KEY = 'x1m-theme';
export const DENSITY_STORAGE_KEY = 'x1m-density';

export function isThemeId(value: unknown): value is ThemeId {
  return typeof value === 'string' && THEMES.some((theme) => theme.id === value);
}

export function getStoredTheme(): ThemeId {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return isThemeId(stored) ? stored : 'aurora';
  } catch {
    return 'aurora';
  }
}

export function getStoredDensity(): Density {
  try {
    return localStorage.getItem(DENSITY_STORAGE_KEY) === 'compact' ? 'compact' : 'comfortable';
  } catch {
    return 'comfortable';
  }
}

export function applyAppearance(theme: ThemeId, density: Density): void {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.dataset.density = density;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
    localStorage.setItem(DENSITY_STORAGE_KEY, density);
  } catch {
    // Private mode may disallow storage; appearance still applies for this session.
  }
  const meta = THEMES.find((item) => item.id === theme);
  const themeColor = document.querySelector('meta[name="theme-color"]');
  if (themeColor && meta) themeColor.setAttribute('content', meta.swatches[1]);
}
