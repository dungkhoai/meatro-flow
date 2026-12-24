// Theme tối/sáng, nhớ theo trình duyệt. Trong app desktop, nút cửa sổ của hệ điều hành đổi màu theo.
import { useSyncExternalStore } from 'react';
import { store } from './util.js';

const KEY = 'mflow.theme';
const media = matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set();
export const THEMES = { dark: 'Tối', light: 'Sáng', system: 'Theo hệ thống' };

export const themeChoice = () => (THEMES[store.get(KEY)] ? store.get(KEY) : 'dark');
const effective = () => { const t = themeChoice(); return t === 'system' ? (media.matches ? 'dark' : 'light') : t; };

function apply() {
  document.documentElement.dataset.theme = effective();
  window.meatro?.setTheme?.(effective());
  for (const l of listeners) l();
}
export function setTheme(t) { store.set(KEY, t); apply(); }
media.addEventListener('change', apply);
apply();

const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };
/** 'dark' | 'light' đang hiển thị. */
export const useTheme = () => useSyncExternalStore(subscribe, effective);
/** Lựa chọn của người dùng (có thể là 'system'). */
export const useThemeChoice = () => useSyncExternalStore(subscribe, themeChoice);
