'use client';

import { createContext, useContext, useEffect, useState, ReactNode } from 'react';

export type ThemeMode = 'dark' | 'light' | 'system';

export const THEME_MODE_STORAGE_KEY = 'regardless-theme';

const VALID_MODES = new Set<ThemeMode>(['dark', 'light', 'system']);

interface ThemeContextType {
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  isDark: boolean;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

function isThemeMode(value: string | null): value is ThemeMode {
  return value !== null && VALID_MODES.has(value as ThemeMode);
}

/**
 * Provides Dark, Light, and System color mode management for the Classic editorial theme.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>('system');
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    try {
      const savedMode = localStorage.getItem(THEME_MODE_STORAGE_KEY);
      if (isThemeMode(savedMode)) {
        setThemeState(savedMode);
      }
    } catch {
      // Ignore storage access errors in restricted contexts
    }
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.removeAttribute('data-theme-preset');
    const mediaQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-color-scheme: dark)')
        : null;

    const applyMode = (systemMatchesDark: boolean) => {
      const shouldBeDark = theme === 'dark' || (theme === 'system' && systemMatchesDark);
      setIsDark(shouldBeDark);
      if (shouldBeDark) {
        root.classList.add('dark');
      } else {
        root.classList.remove('dark');
      }
    };

    applyMode(Boolean(mediaQuery?.matches));

    if (theme !== 'system' || !mediaQuery) {
      return;
    }

    const handleChange = (event: MediaQueryListEvent) => applyMode(event.matches);
    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', handleChange);
      return () => mediaQuery.removeEventListener('change', handleChange);
    }
    return undefined;
  }, [theme]);

  const setTheme = (newTheme: ThemeMode) => {
    setThemeState(newTheme);
    try {
      localStorage.setItem(THEME_MODE_STORAGE_KEY, newTheme);
    } catch {
      // Ignore storage errors
    }
  };

  return (
    <ThemeContext.Provider value={{ theme, setTheme, isDark }}>
      {children}
    </ThemeContext.Provider>
  );
}

/**
 * Returns the active theme mode and setter from the nearest ThemeProvider.
 */
export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}
