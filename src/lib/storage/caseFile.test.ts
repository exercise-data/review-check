import { describe, expect, it } from 'vitest';
import { caseFileName, parseCaseFile, serializeCase } from './caseFile';
import { createCase } from '../../state/caseModel';
import { SCHEMA_VERSION } from '../../types/case';

const T0 = '2026-12-01T00:00:00.000Z';

describe('작업 파일 .json', () => {
  it('내보낸 파일을 그대로 다시 불러올 수 있다', () => {
    const c = createCase({ manuscriptNo: 'JNL-2026-0123', title: 'A study' }, T0);
    const parsed = parseCaseFile(serializeCase(c));
    expect(parsed).toEqual({ ok: true, case: c });
  });

  it('schemaVersion 을 포함한다', () => {
    const c = createCase({ manuscriptNo: 'X', title: '' }, T0);
    expect(JSON.parse(serializeCase(c)).schemaVersion).toBe(SCHEMA_VERSION);
  });

  it('JSON 이 아니면 한국어 오류를 돌려준다', () => {
    const r = parseCaseFile('not json');
    expect(r.ok).toBe(false);
  });

  it('더 새로운 스키마 버전은 거부하고 안내한다', () => {
    const c = createCase({ manuscriptNo: 'X', title: '' }, T0);
    const r = parseCaseFile(JSON.stringify({ ...c, schemaVersion: SCHEMA_VERSION + 1 }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('더 새로운 버전');
  });

  it('필수 항목이 빠지면 거부한다', () => {
    const r = parseCaseFile(JSON.stringify({ schemaVersion: 1, id: 'x' }));
    expect(r.ok).toBe(false);
  });

  it('파일명에 원고번호와 라운드를 쓴다', () => {
    const c = createCase({ manuscriptNo: 'JNL/2026 0123', title: '' }, T0);
    expect(caseFileName(c)).toBe('JNL_2026_0123_R1.case.json');
  });
});
