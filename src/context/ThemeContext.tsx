import React, { createContext, useContext, useEffect, useState } from 'react';

export type Theme = 'light' | 'dark';
export type DarkVariant = 'slate' | 'midnight' | 'coolgray' | 'chromegray';

export interface DarkThemePreset {
  id: DarkVariant;
  name: string;
  description: string;
  swatches: [string, string, string]; // [background, card, border/accent]
}

export const DARK_THEME_PRESETS: DarkThemePreset[] = [
  {
    id: 'slate',
    name: 'Classic Slate',
    description: 'Tiefes, klares Dunkelblau-Grau (Standard)',
    swatches: ['#020617', '#0f172a', '#3b82f6'],
  },
  {
    id: 'midnight',
    name: 'Midnight Indigo',
    description: 'Tiefes Nachtblau mit Indigo-Tiefe',
    swatches: ['#060818', '#0e132b', '#6366f1'],
  },
  {
    id: 'coolgray',
    name: 'Kühles Grau',
    description: 'Ausgewogenes kühles Anthrazit-Grau',
    swatches: ['#13171d', '#1c2128', '#3b82f6'],
  },
  {
    id: 'chromegray',
    name: 'Chrome Grau',
    description: 'Klassisches Chrome-Dunkelgrau (#202124)',
    swatches: ['#202124', '#292a2d', '#4285f4'],
  },
];

interface ThemeContextValue {
  theme: Theme;
  darkVariant: DarkVariant;
  toggleTheme: () => void;
  setTheme: (theme: Theme) => void;
  setDarkVariant: (variant: DarkVariant) => void;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = localStorage.getItem('fairfamily-theme');
    if (saved === 'light' || saved === 'dark') return saved;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  const [darkVariant, setDarkVariantState] = useState<DarkVariant>(() => {
    const saved = localStorage.getItem('fairfamily-dark-variant');
    if (saved === 'teal') return 'midnight';
    if (
      saved === 'slate' ||
      saved === 'midnight' ||
      saved === 'coolgray' ||
      saved === 'chromegray'
    ) {
      return saved;
    }
    return 'slate';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
      root.setAttribute('data-dark-theme', darkVariant);
    } else {
      root.classList.remove('dark');
      root.removeAttribute('data-dark-theme');
    }
    localStorage.setItem('fairfamily-theme', theme);
    localStorage.setItem('fairfamily-dark-variant', darkVariant);
  }, [theme, darkVariant]);

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  const setDarkVariant = (variant: DarkVariant) => {
    setDarkVariantState(variant);
    setTheme('dark');
  };

  return (
    <ThemeContext.Provider
      value={{ theme, darkVariant, toggleTheme, setTheme, setDarkVariant }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}
