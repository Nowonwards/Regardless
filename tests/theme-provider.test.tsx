import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import {
  ThemeProvider,
  THEME_MODE_STORAGE_KEY,
  useTheme,
} from '@/components/theme-provider';

function ThemeProbe() {
  const { theme, setTheme, isDark } = useTheme();
  return (
    <div>
      <span data-testid="theme-mode">{theme}</span>
      <span data-testid="theme-is-dark">{String(isDark)}</span>
      <button type="button" onClick={() => setTheme('dark')}>
        set-dark
      </button>
      <button type="button" onClick={() => setTheme('light')}>
        set-light
      </button>
      <button type="button" onClick={() => setTheme('system')}>
        set-system
      </button>
    </div>
  );
}

describe('ThemeProvider (Classic editorial Dark/Light mode)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.classList.remove('dark');
    document.documentElement.dataset.themePreset = 'amber-crt';
    window.matchMedia = jest.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
    }));
  });

  it('defaults to system mode and clears any stale data-theme-preset attribute', () => {
    // Arrange & Act
    render(
      <ThemeProvider>
        <ThemeProbe />
      </ThemeProvider>
    );

    // Assert
    expect(screen.getByTestId('theme-mode').textContent).toBe('system');
    expect(screen.getByTestId('theme-is-dark').textContent).toBe('false');
    expect(document.documentElement.hasAttribute('data-theme-preset')).toBe(false);
  });

  it('toggles dark and light classes on documentElement and persists mode to localStorage', () => {
    // Arrange
    render(
      <ThemeProvider>
        <ThemeProbe />
      </ThemeProvider>
    );

    // Act & Assert (dark)
    fireEvent.click(screen.getByText('set-dark'));
    expect(screen.getByTestId('theme-is-dark').textContent).toBe('true');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(window.localStorage.getItem(THEME_MODE_STORAGE_KEY)).toBe('dark');

    // Act & Assert (light)
    fireEvent.click(screen.getByText('set-light'));
    expect(screen.getByTestId('theme-is-dark').textContent).toBe('false');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(window.localStorage.getItem(THEME_MODE_STORAGE_KEY)).toBe('light');
  });

  it('hydrates saved mode from localStorage on mount', async () => {
    // Arrange
    window.localStorage.setItem(THEME_MODE_STORAGE_KEY, 'dark');

    // Act
    await act(async () => {
      render(
        <ThemeProvider>
          <ThemeProbe />
        </ThemeProvider>
      );
    });

    // Assert
    expect(screen.getByTestId('theme-mode').textContent).toBe('dark');
    expect(screen.getByTestId('theme-is-dark').textContent).toBe('true');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.hasAttribute('data-theme-preset')).toBe(false);
  });
});
