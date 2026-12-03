import { useCallback, useEffect, useState } from 'react';

/** light = the normal white page, dark = dark mode, prosmart = the Prosmart blue page. */
export type AppTheme = 'light' | 'dark' | 'prosmart';

const KEY = 'prosmart_theme';
const EVENT = 'prosmart-theme-change';

export function getStoredTheme(): AppTheme {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'light' || v === 'dark' || v === 'prosmart') return v;
  } catch { /* storage unavailable: use the default */ }
  return 'light';
}

export function applyTheme(t: AppTheme) {
  const root = document.documentElement;
  root.classList.remove('dark', 'theme-prosmart');
  if (t === 'dark') root.classList.add('dark');
  if (t === 'prosmart') root.classList.add('theme-prosmart');
  root.style.colorScheme = t === 'dark' ? 'dark' : 'light';
}

/** Called once before the first render so the page never flashes the wrong colors. */
export function initTheme() {
  applyTheme(getStoredTheme());
}

export function useAppTheme() {
  const [theme, setThemeState] = useState<AppTheme>(getStoredTheme);

  const setTheme = useCallback((t: AppTheme) => {
    try { localStorage.setItem(KEY, t); } catch { /* storage unavailable: the choice lasts until the page is closed */ }
    applyTheme(t);
    setThemeState(t);
    window.dispatchEvent(new Event(EVENT)); // keeps the switcher in the header and the one on the home page in step
  }, []);

  useEffect(() => {
    const sync = () => setThemeState(getStoredTheme());
    window.addEventListener(EVENT, sync);
    return () => window.removeEventListener(EVENT, sync);
  }, []);

  return { theme, setTheme };
}
