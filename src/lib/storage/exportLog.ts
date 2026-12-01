import type { CaseFile } from '../../types/case';
import { saveBlob } from '../download';
import { caseFileName, serializeCase } from './caseFile';

/**
 * 작업 파일(.json)을 마지막으로 내보낸 시각 — 이 브라우저에서 "내보내기 권장" 안내를 띄우는 데만 쓴다.
 * 작업 파일 내용을 바꾸지 않도록(내보내자마자 '변경됨'이 되지 않도록) localStorage 에 따로 둔다.
 */
const key = (caseId: string) => `review-check:exported:${caseId}`;

export function lastExportedAt(caseId: string): string | null {
  try {
    return localStorage.getItem(key(caseId));
  } catch {
    return null;
  }
}

export function forgetExport(caseId: string): void {
  try {
    localStorage.removeItem(key(caseId));
  } catch {
    /* 저장소를 못 쓰면 안내만 덜 정확해진다 */
  }
}

/** 작업 파일을 이 컴퓨터에 내려받고 내보낸 시각을 기록 */
export function exportCaseFile(c: CaseFile): void {
  saveBlob(new Blob([serializeCase(c)], { type: 'application/json' }), caseFileName(c));
  try {
    localStorage.setItem(key(c.id), new Date().toISOString());
  } catch {
    /* 무시 */
  }
}

/** 작업 시작 후 이 시간이 지나도록 한 번도 내보내지 않았으면 안내 */
export const FIRST_EXPORT_AFTER_MS = 10 * 60_000;
/** 마지막 내보내기 이후 변경이 있고 이 시간이 지났으면 안내 */
export const REEXPORT_AFTER_MS = 30 * 60_000;

export type ExportReminder = 'never' | 'stale' | null;

/**
 * 브라우저 데이터 삭제로 작업이 날아갈 위험(PRD 리스크)에 대비한 ".json 내보내기 권장" 판단.
 */
export function exportReminder(
  c: Pick<CaseFile, 'createdAt' | 'updatedAt'>,
  exportedAt: string | null,
  nowMs: number,
): ExportReminder {
  if (!exportedAt) {
    return nowMs - Date.parse(c.createdAt) >= FIRST_EXPORT_AFTER_MS ? 'never' : null;
  }
  const changedSince = Date.parse(c.updatedAt) > Date.parse(exportedAt);
  return changedSince && nowMs - Date.parse(exportedAt) >= REEXPORT_AFTER_MS ? 'stale' : null;
}
