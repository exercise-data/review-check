import { createContext, useContext, type Dispatch } from 'react';
import type { CaseFile } from '../types/case';
import type { AppSettings } from '../types/settings';
import type { CaseAction } from './caseReducer';

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export interface CaseContextValue {
  caseFile: CaseFile;
  dispatch: Dispatch<CaseAction>;
  saveStatus: SaveStatus;
}

export const CaseContext = createContext<CaseContextValue | null>(null);

/** /case/:caseId 하위 화면에서만 사용 */
export function useCase(): CaseContextValue {
  const v = useContext(CaseContext);
  if (!v) throw new Error('useCase 는 CaseProvider 안에서만 사용할 수 있습니다.');
  return v;
}

export interface SettingsContextValue {
  settings: AppSettings;
  updateSettings: (patch: Partial<AppSettings>) => void;
}

export const SettingsContext = createContext<SettingsContextValue | null>(null);

export function useSettings(): SettingsContextValue {
  const v = useContext(SettingsContext);
  if (!v) throw new Error('useSettings 는 SettingsProvider 안에서만 사용할 수 있습니다.');
  return v;
}
