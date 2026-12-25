import type { PlannerThemeId } from '../types';

export interface PlannerThemeMeta {
  id: PlannerThemeId;
  name: string;
  mood: string;
  swatchBg: string;
  swatchAccent: string;
}

export const PLANNER_THEMES: PlannerThemeMeta[] = [
  { id: 'pastel', name: 'Pastel Notebook', mood: 'Cream dot-grid stationery', swatchBg: '#FDF9EE', swatchAccent: '#F5B7CB' },
  { id: 'lavender', name: 'Lavender & Wisteria', mood: 'Quiet lilac botanical paper', swatchBg: '#F6F4FA', swatchAccent: '#8D7BB8' },
  { id: 'mauve', name: 'Dusty Mauve (Migra)', mood: 'Warm muted rose parchment', swatchBg: '#F4EEF0', swatchAccent: '#9A6E7D' },
  { id: 'sage', name: 'Botanical Sage & Oat', mood: 'Warm natural paper', swatchBg: '#F3EFEA', swatchAccent: '#5C7163' },
  { id: 'palm', name: 'Golden Palm & Cream', mood: 'Warm editorial', swatchBg: '#FCFBF7', swatchAccent: '#9A8438' },
  { id: 'blush', name: 'Blush Rose & Olive', mood: 'Refined serif stationery', swatchBg: '#F9F1EE', swatchAccent: '#C88A8E' },
  { id: 'coral', name: 'Coral & Aqua Planner', mood: 'Fresh crisp grid', swatchBg: '#FFFFFF', swatchAccent: '#F4A6A3' },
  { id: 'slate', name: 'Midnight Slate', mood: 'Clean dark matte', swatchBg: '#121417', swatchAccent: '#648DE5' },
  { id: 'espresso', name: 'Espresso & Brass', mood: 'Warm dark editorial', swatchBg: '#181512', swatchAccent: '#C59B5F' },
];

export const THEME_STORAGE_KEY = 'studyflow_planner_theme';

export function getSavedTheme(): PlannerThemeId {
  if (typeof window === 'undefined') return 'sage';
  const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
  return PLANNER_THEMES.some((t) => t.id === raw) ? (raw as PlannerThemeId) : 'sage';
}

export function applyTheme(theme: PlannerThemeId): void {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', theme);
  }
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  }
}
