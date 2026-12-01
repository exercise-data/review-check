import { describe, expect, it } from 'vitest';
import {
  createCase,
  createFinding,
  summarize,
  updateFinding,
  setCommentOpinion,
} from './caseModel';
import { caseReducer } from './caseReducer';
import type { CaseFile, Comment } from '../types/case';

const T0 = '2026-12-01T00:00:00.000Z';
const T1 = '2026-12-01T00:01:00.000Z';
const T2 = '2026-12-01T00:02:00.000Z';

function caseWithOneFinding(): CaseFile {
  const c = createCase({ manuscriptNo: 'JNL-1', title: 'T' }, T0);
  const comment: Comment = {
    id: 'cmt_1',
    reviewId: 'rev_1',
    reviewerNo: 1,
    order: 0,
    spans: [{ start: 0, end: 5 }],
    text: 'hello',
    locationRefs: [],
    isOpinion: false,
  };
  return { ...c, comments: [comment], findings: [createFinding('cmt_1')] };
}

describe('updateFinding — 감사 추적', () => {
  it('판정 변경마다 이전 값·새 값·시각을 history 에 덧붙인다', () => {
    const c0 = caseWithOneFinding();
    const fid = c0.findings[0]!.id;
    const c1 = updateFinding(c0, fid, { verdict: 'mismatch' }, T1);
    const c2 = updateFinding(c1, fid, { verdict: 'partial_match' }, T2);

    expect(c2.findings[0]!.verdict).toBe('partial_match');
    expect(c2.history).toHaveLength(2);
    expect(c2.history[0]).toMatchObject({
      at: T1,
      field: 'verdict',
      before: null,
      after: 'mismatch',
    });
    expect(c2.history[1]).toMatchObject({
      at: T2,
      field: 'verdict',
      before: 'mismatch',
      after: 'partial_match',
    });
  });

  it('append-only — 이전 history 배열을 변경하지 않는다', () => {
    const c0 = caseWithOneFinding();
    const fid = c0.findings[0]!.id;
    const c1 = updateFinding(c0, fid, { editorNote: 'a' }, T1);
    const snapshot = [...c1.history];
    const c2 = updateFinding(c1, fid, { editorNote: 'b' }, T2);
    expect(c1.history).toEqual(snapshot);
    expect(c2.history.slice(0, snapshot.length)).toEqual(snapshot);
  });

  it('값이 같으면 기록하지 않고 원본을 그대로 반환한다', () => {
    const c0 = caseWithOneFinding();
    const fid = c0.findings[0]!.id;
    expect(updateFinding(c0, fid, { verdict: null }, T1)).toBe(c0);
  });

  it('여러 필드를 한 번에 바꾸면 필드별로 기록한다', () => {
    const c0 = caseWithOneFinding();
    const fid = c0.findings[0]!.id;
    const c1 = updateFinding(
      c0,
      fid,
      { verdict: 'mismatch', noEvidenceInManuscript: true, searchTerms: ['sample size'] },
      T1,
    );
    expect(c1.history.map((h) => h.field)).toEqual(['verdict', 'noEvidenceInManuscript']);
    expect(c1.findings[0]!.searchTerms).toEqual(['sample size']);
  });

  it('검색어만 바뀌어도 상태는 갱신된다(이력 대상은 아님)', () => {
    const c0 = caseWithOneFinding();
    const fid = c0.findings[0]!.id;
    const c1 = updateFinding(c0, fid, { searchTerms: ['n ='] }, T1);
    expect(c1).not.toBe(c0);
    expect(c1.history).toHaveLength(0);
  });
});

describe('setCommentOpinion', () => {
  it('의견형 표시 변경을 history 에 남긴다', () => {
    const c1 = setCommentOpinion(caseWithOneFinding(), 'cmt_1', true, T1);
    expect(c1.comments[0]!.isOpinion).toBe(true);
    expect(c1.history[0]).toMatchObject({ target: { kind: 'comment', id: 'cmt_1' }, after: true });
  });
});

describe('summarize', () => {
  it('진행률은 검토 완료 수 / 전체', () => {
    const c0 = caseWithOneFinding();
    const c1 = updateFinding(c0, c0.findings[0]!.id, { reviewed: true }, T1);
    expect(summarize(c1)).toMatchObject({ totalFindings: 1, reviewedFindings: 1, updatedAt: T1 });
  });
});

describe('caseReducer', () => {
  it('finding/update 액션이 이력과 함께 반영된다', () => {
    const c0 = caseWithOneFinding();
    const next = caseReducer(c0, {
      type: 'finding/update',
      findingId: c0.findings[0]!.id,
      patch: { verdict: 'exact_match' },
      at: T1,
    });
    expect(next?.findings[0]?.verdict).toBe('exact_match');
    expect(next?.history).toHaveLength(1);
  });
});
