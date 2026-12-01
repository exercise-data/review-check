import { describe, expect, it } from 'vitest';
import type { Comment, Finding } from '../types/case';
import { createFinding } from './caseModel';
import { DEFAULT_FILTER, matchesFilter, missingForReport, relatedByLocation } from './reviewRules';

const f = (patch: Partial<Finding>): Finding => ({ ...createFinding('c'), ...patch });

describe('missingForReport', () => {
  it('일치·미판정은 점검 대상이 아니다', () => {
    expect(missingForReport(f({ verdict: 'exact_match' }))).toEqual([]);
    expect(missingForReport(f({}))).toEqual([]);
  });
  it('부분·다름은 근거와 의견이 모두 있어야 한다', () => {
    expect(missingForReport(f({ verdict: 'partial_match' }))).toEqual(['evidence', 'note']);
    expect(
      missingForReport(
        f({
          verdict: 'partial_match',
          editorNote: 'x',
          evidence: [{ id: 'e', quote: 'q', location: { page: 1 } }],
        }),
      ),
    ).toEqual([]);
  });
  it("'다름' + 원고 내 해당 내용 없음은 검색어가 있어야 근거를 대신한다", () => {
    const base = { verdict: 'mismatch' as const, editorNote: 'x', noEvidenceInManuscript: true };
    expect(missingForReport(f(base))).toEqual(['evidence']);
    expect(missingForReport(f({ ...base, searchTerms: ['lactate'] }))).toEqual([]);
    // '부분만 일치'에는 이 경로가 없다
    expect(
      missingForReport(f({ ...base, verdict: 'partial_match', searchTerms: ['lactate'] })),
    ).toEqual(['evidence']);
  });
});

describe('matchesFilter', () => {
  const c = { reviewerNo: 2 } as Comment;
  it('심사자·판정·검토 미완료 조건', () => {
    expect(matchesFilter(c, f({}), DEFAULT_FILTER)).toBe(true);
    expect(matchesFilter(c, f({}), { ...DEFAULT_FILTER, reviewer: 1 })).toBe(false);
    expect(matchesFilter(c, f({}), { ...DEFAULT_FILTER, verdict: 'none' })).toBe(true);
    expect(
      matchesFilter(c, f({ verdict: 'mismatch' }), { ...DEFAULT_FILTER, verdict: 'none' }),
    ).toBe(false);
    expect(
      matchesFilter(c, f({ verdict: 'mismatch' }), { ...DEFAULT_FILTER, verdict: 'mismatch' }),
    ).toBe(true);
    expect(
      matchesFilter(c, f({ reviewed: true }), { ...DEFAULT_FILTER, onlyUnreviewed: true }),
    ).toBe(false);
  });
});

describe('relatedByLocation', () => {
  it('같은 줄을 가리키는 다른 심사자의 지적사항만 잇는다', () => {
    const m = relatedByLocation([
      { commentId: 'a', reviewerNo: 1, lineIds: [10, 11] },
      { commentId: 'b', reviewerNo: 1, lineIds: [11] },
      { commentId: 'c', reviewerNo: 3, lineIds: [11, 12] },
      { commentId: 'd', reviewerNo: 2, lineIds: [99] },
    ]);
    expect(m.get('a')).toEqual(['c']);
    expect(m.get('c')?.sort()).toEqual(['a', 'b']);
    expect(m.has('d')).toBe(false);
  });
});
