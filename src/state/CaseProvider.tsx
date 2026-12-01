import { useEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import type { CaseFile } from '../types/case';
import { saveCase } from '../lib/storage/db';
import { caseReducer } from './caseReducer';
import { CaseContext, type SaveStatus } from './caseContext';

const AUTOSAVE_DELAY_MS = 400;

/**
 * 작업 1건을 메모리에 들고, 변경될 때마다 debounce 후 IndexedDB 에 자동 저장한다.
 */
export function CaseProvider({ initial, children }: { initial: CaseFile; children: ReactNode }) {
  const [state, dispatch] = useReducer(caseReducer, initial);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const lastSaved = useRef<CaseFile | null>(initial);

  useEffect(() => {
    if (!state || state === lastSaved.current) return;
    setSaveStatus('saving');
    const timer = window.setTimeout(() => {
      saveCase(state)
        .then(() => {
          lastSaved.current = state;
          setSaveStatus('saved');
        })
        .catch(() => setSaveStatus('error'));
    }, AUTOSAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [state]);

  if (!state) return null;
  return (
    <CaseContext.Provider value={{ caseFile: state, dispatch, saveStatus }}>
      {children}
    </CaseContext.Provider>
  );
}
