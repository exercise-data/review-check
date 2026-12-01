import { SCHEMA_VERSION, type CaseFile } from '../../types/case';

/**
 * 작업 파일(.json) 내보내기/불러오기. 포맷은 types/case.ts 의 CaseFile 과 1:1.
 * 파일 저장은 로컬 다운로드(Blob)로만 이루어진다.
 */

export function serializeCase(c: CaseFile): string {
  return JSON.stringify(c, null, 2);
}

export function caseFileName(c: CaseFile): string {
  const no = c.manuscript.manuscriptNo.replace(/[^\w.-]+/g, '_') || 'untitled';
  return `${no}_R${c.manuscript.round}.case.json`;
}

export type ParseResult = { ok: true; case: CaseFile } | { ok: false; error: string };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

export function parseCaseFile(text: string): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return {
      ok: false,
      error: 'JSON 형식이 아닙니다. 이 프로그램에서 내보낸 작업 파일(.json)인지 확인하세요.',
    };
  }
  if (!isObj(raw) || typeof raw.schemaVersion !== 'number') {
    return { ok: false, error: '작업 파일 형식이 아닙니다(schemaVersion 없음).' };
  }
  if (raw.schemaVersion > SCHEMA_VERSION) {
    return {
      ok: false,
      error: `더 새로운 버전에서 만든 작업 파일입니다(파일 v${raw.schemaVersion}, 현재 v${SCHEMA_VERSION}). 프로그램을 최신으로 갱신하세요.`,
    };
  }
  const migrated = migrate(raw);
  const missing = ['id', 'manuscript', 'reviews', 'comments', 'findings', 'history'].filter(
    (k) => !(k in migrated),
  );
  if (missing.length > 0) {
    return { ok: false, error: `작업 파일에 필요한 항목이 없습니다: ${missing.join(', ')}` };
  }
  if (
    !Array.isArray(migrated.reviews) ||
    !Array.isArray(migrated.comments) ||
    !Array.isArray(migrated.findings) ||
    !Array.isArray(migrated.history)
  ) {
    return { ok: false, error: '작업 파일의 목록 항목 형식이 올바르지 않습니다.' };
  }
  return { ok: true, case: migrated as unknown as CaseFile };
}

/** schemaVersion 별 마이그레이션 자리. v1 이 첫 버전이라 아직 변환 없음. */
function migrate(raw: Record<string, unknown>): Record<string, unknown> {
  return raw;
}
