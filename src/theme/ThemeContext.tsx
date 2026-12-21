import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';

export type ThemeMode = 'light' | 'dark';

export type Palette = {
  background: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  text: string;
  textMuted: string;
  primary: string;
  primaryText: string;
  danger: string;
  success: string;
  warning: string;
};

const light: Palette = {
  background: '#F6F7F9',
  surface: '#FFFFFF',
  surfaceAlt: '#EEF1F5',
  border: '#E2E6EC',
  text: '#11151C',
  textMuted: '#6B7280',
  primary: '#3B5BDB',
  primaryText: '#FFFFFF',
  danger: '#D6336C',
  success: '#2F9E44',
  warning: '#E67700',
};

const dark: Palette = {
  background: '#0E1116',
  surface: '#171B22',
  surfaceAlt: '#1F2530',
  border: '#2A313D',
  text: '#F1F3F5',
  textMuted: '#9AA4B2',
  primary: '#748FFC',
  primaryText: '#0E1116',
  danger: '#F06595',
  success: '#69DB7C',
  warning: '#FFC078',
};

const STORAGE_KEY = 'polyfile.theme';

type ThemeContextValue = {
  mode: ThemeMode;
  colors: Palette;
  toggle: () => void;
  setMode: (mode: ThemeMode) => void;
  ready: boolean;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [mode, setMode] = useState<ThemeMode>(system === 'dark' ? 'dark' : 'light');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((stored) => {
        if (stored === 'light' || stored === 'dark') setMode(stored);
      })
      .finally(() => setReady(true));
  }, []);

  const setAndPersist = useCallback((next: ThemeMode) => {
    setMode(next);
    AsyncStorage.setItem(STORAGE_KEY, next).catch(() => undefined);
  }, []);

  const toggle = useCallback(() => {
    setAndPersist(mode === 'dark' ? 'light' : 'dark');
  }, [mode, setAndPersist]);

  const value = useMemo<ThemeContextValue>(
    () => ({ mode, colors: mode === 'dark' ? dark : light, toggle, setMode: setAndPersist, ready }),
    [mode, toggle, setAndPersist, ready],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
