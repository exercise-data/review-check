import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { DEFAULT_SETTINGS, type AppSettings } from '../types/settings';
import { loadSettings, saveSettings } from '../lib/storage/db';
import { SettingsContext } from './caseContext';

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);

  useEffect(() => {
    loadSettings()
      .then(setSettings)
      .catch(() => {
        /* IndexedDB 사용 불가 시 기본값으로 동작 */
      });
  }, []);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      void saveSettings(next);
      return next;
    });
  }, []);

  return (
    <SettingsContext.Provider value={{ settings, updateSettings }}>
      {children}
    </SettingsContext.Provider>
  );
}
