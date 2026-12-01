import { describe, expect, it } from 'vitest';
import type { CaseFile } from '../types/case';
import { createCase, setReviewFile, updateFinding } from './caseModel';
import {
  addCommentFromSpan,
  autoSplitReview,
  commentText,
  deleteComment,
  mergeBlockReason,
  mergeComments,
  previewSplit,
  resplitReview,
  restoreComment,
  splitComment,
} from './commentEdits';
import { caseReducer } from './caseReducer';

const T0 = '2026-12-01T00:00:00.000Z';
const T1 = '2026-12-01T00:01:00.000Z';
const T2 = '2026-12-01T00:02:00.000Z';

const SRC1 =
  'Reviewer 1\n\n1. Sample size is missing (p. 3).\n\n2. Line 245: test is not named\nfor the main comparison.\n\n3. Table 1 mismatch.';
const SRC2 = 'Reviewer 2\n\n- Figure 1 lacks error bars.\n\n- Novelty is limited.';

function setup(): CaseFile {
  let c = createCase({ manuscriptNo: 'M-1', title: 'T' }, T0);
  c = setReviewFile(c, 1, { fileName: 'r1.pdf', pageCount: 1, sourceText: SRC1 }, T0);
  c = setReviewFile(c, 2, { fileName: 'r2.pdf', pageCount: 1, sourceText: SRC2 }, T0);
  for (const r of c.reviews) c = autoSplitReview(c, r.id, T0);
  return c;
}

/** 원문 보존 불변조건: 모든 지적사항의 text 는 spans 로 원문을 자른 값과 같다 */
function expectTextPreserved(c: CaseFile) {
  for (const x of c.comments) {
    const src = c.reviews.find((r) => r.id === x.reviewId)!.sourceText!;
    expect(x.text).toBe(commentText(src, x.spans));
  }
  // 지적사항마다 Finding 이 정확히 1개
  for (const x of c.comments) {
    expect(c.findings.filter((f) => f.commentId === x.id)).toHaveLength(1);
  }
  expect(c.findings).toHaveLength(c.comments.length);
}

const ids = (c: CaseFile, reviewerNo: number) =>
  c.comments.filter((x) => x.reviewerNo === reviewerNo).map((x) => x.id);

describe('autoSplitReview', () => {
  it('지적사항·빈 Finding 을 만들고 위치 표기를 추출한다', () => {
    const c = setup();
    expect(c.comments.map((x) => [x.reviewerNo, x.order])).toEqual([
      [1, 0],
      [1, 1],
      [1, 2],
      [2, 0],
      [2, 1],
    ]);
    expect(c.comments[0]!.locationRefs).toEqual(['p. 3']);
    expect(c.comments[1]!.locationRefs).toEqual(['Line 245']);
    expect(c.reviews.every((r) => r.splitAt === T0)).toBe(true);
    expectTextPreserved(c);
  });

  it('이미 분리한 심사의견은 다시 분리하지 않는다 (모두 지운 뒤에도)', () => {
    let c = setup();
    const rid = c.reviews[1]!.id;
    for (const id of ids(c, 2)) c = deleteComment(c, id, T1);
    expect(autoSplitReview(c, rid, T2)).toBe(c);
  });

  it('지적사항이 생긴 심사의견은 파일 교체가 막힌다', () => {
    const c = setup();
    expect(setReviewFile(c, 1, { fileName: 'x.pdf', pageCount: 1, sourceText: 'x' }, T1)).toBe(c);
  });
});

describe('mergeComments', () => {
  it('앞 ID 를 남기고, 연속 구간은 원문 공백 그대로 하나로 잇는다', () => {
    const c0 = setup();
    const [a, b] = ids(c0, 1);
    const c1 = mergeComments(c0, [b!, a!], T1);
    const merged = c1.comments.find((x) => x.id === a)!;
    expect(merged.spans).toHaveLength(1);
    expect(merged.text).toBe(
      '1. Sample size is missing (p. 3).\n\n2. Line 245: test is not named\nfor the main comparison.',
    );
    expect(merged.derivedFrom).toEqual([b]);
    expect(merged.locationRefs).toEqual(['p. 3', 'Line 245']);
    expect(c1.comments.filter((x) => x.reviewerNo === 1).map((x) => x.order)).toEqual([0, 1]);
    expect(c1.history.at(-1)).toMatchObject({ field: 'merge', target: { id: a } });
    expectTextPreserved(c1);
  });

  it('떨어진 지적사항을 합치면 구간을 따로 보관한다', () => {
    const c0 = setup();
    const [a, , c] = ids(c0, 1);
    const c1 = mergeComments(c0, [a!, c!], T1);
    expect(c1.comments.find((x) => x.id === a)!.spans).toHaveLength(2);
    expectTextPreserved(c1);
  });

  it('판정 기록이 있는 지적사항의 ID·Finding 을 남긴다', () => {
    let c = setup();
    const [a, b] = ids(c, 1);
    const fb = c.findings.find((f) => f.commentId === b)!;
    c = updateFinding(c, fb.id, { verdict: 'mismatch' }, T1);
    c = mergeComments(c, [a!, b!], T2);
    expect(c.comments.map((x) => x.id)).not.toContain(a);
    expect(c.findings.find((f) => f.commentId === b)!.verdict).toBe('mismatch');
    expectTextPreserved(c);
  });

  it('다른 심사자끼리, 판정 기록 2개 이상이면 막는다', () => {
    let c = setup();
    expect(mergeBlockReason(c, [ids(c, 1)[0]!, ids(c, 2)[0]!])).toMatch(/같은 심사자/);
    const [a, b] = ids(c, 1);
    for (const id of [a, b]) {
      const f = c.findings.find((x) => x.commentId === id)!;
      c = updateFinding(c, f.id, { editorNote: 'n' }, T1);
    }
    expect(mergeBlockReason(c, [a!, b!])).toMatch(/판정 기록/);
    expect(mergeComments(c, [a!, b!], T2)).toBe(c);
  });
});

describe('splitComment', () => {
  it('앞부분은 기존 ID·Finding, 뒷부분은 새 ID — 원문 보존', () => {
    const c0 = setup();
    const target = c0.comments[1]!;
    const offset = target.text.indexOf('for the');
    const c1 = splitComment(c0, target.id, offset, T1);
    const r1 = c1.comments.filter((x) => x.reviewerNo === 1);
    expect(r1.map((x) => x.text)).toEqual([
      '1. Sample size is missing (p. 3).',
      '2. Line 245: test is not named',
      'for the main comparison.',
      '3. Table 1 mismatch.',
    ]);
    expect(r1[1]!.id).toBe(target.id);
    expect(r1[2]!.derivedFrom).toEqual([target.id]);
    expect(c1.history.at(-1)).toMatchObject({ field: 'split' });
    expectTextPreserved(c1);
  });

  it('합친 지적사항을 구간 경계에서 다시 나눌 수 있다', () => {
    const c0 = setup();
    const [a, , c] = ids(c0, 1);
    const c1 = mergeComments(c0, [a!, c!], T1);
    const m = c1.comments.find((x) => x.id === a)!;
    const offset = m.text.indexOf('3. Table');
    const c2 = splitComment(c1, a!, offset, T2);
    expect(c2.comments.filter((x) => x.reviewerNo === 1)).toHaveLength(3);
    expectTextPreserved(c2);
  });

  it('맨 앞·맨 뒤에서는 나눌 수 없다', () => {
    const c = setup();
    const t = c.comments[0]!;
    expect(previewSplit(c, t.id, 0)).toBeNull();
    expect(previewSplit(c, t.id, t.text.length)).toBeNull();
    expect(splitComment(c, t.id, 0, T1)).toBe(c);
  });
});

describe('삭제·되돌리기·추가', () => {
  it('삭제는 Finding 까지 지우고 history 에 남기며, 되돌리면 그대로 복원된다', () => {
    const c0 = setup();
    const target = c0.comments[0]!;
    const finding = c0.findings.find((f) => f.commentId === target.id)!;
    const c1 = deleteComment(c0, target.id, T1);
    expect(c1.comments.map((x) => x.id)).not.toContain(target.id);
    expect(c1.history.at(-1)).toMatchObject({ field: 'delete', after: null });
    const c2 = restoreComment(c1, target, [finding], T2);
    expect(c2.comments.map((x) => x.id)).toEqual(c0.comments.map((x) => x.id));
    expect(c2.history.map((h) => h.field)).toEqual(['delete', 'restore']);
    expectTextPreserved(c2);
  });

  it('제외된 원문을 지적사항으로 추가 — 겹치면 거부', () => {
    const c0 = setup();
    const rid = c0.reviews[0]!.id;
    const c1 = addCommentFromSpan(c0, rid, { start: 0, end: 10 }, T1);
    expect(c1.comments[0]!.text).toBe('Reviewer 1');
    expect(c1.comments[0]!.order).toBe(0);
    expectTextPreserved(c1);
    expect(addCommentFromSpan(c1, rid, { start: 5, end: 20 }, T2)).toBe(c1);
  });
});

describe('resplitReview', () => {
  it('판정 기록이 없으면 처음 규칙대로 다시 나눈다', () => {
    let c = setup();
    const rid = c.reviews[0]!.id;
    c = mergeComments(c, ids(c, 1), T1);
    c = resplitReview(c, rid, T2);
    expect(ids(c, 1)).toHaveLength(3);
    expect(c.history.at(-1)).toMatchObject({ field: 'resplit', target: { kind: 'review' } });
    expectTextPreserved(c);
  });

  it('판정 기록이 있으면 하지 않는다', () => {
    let c = setup();
    c = updateFinding(c, c.findings[0]!.id, { verdict: 'exact_match' }, T1);
    expect(resplitReview(c, c.reviews[0]!.id, T2)).toBe(c);
  });
});

describe('caseReducer — 지적사항 액션', () => {
  it('confirmSplit 은 확인 시각을 기록·해제한다', () => {
    const c0 = setup();
    const rid = c0.reviews[0]!.id;
    const c1 = caseReducer(c0, {
      type: 'review/confirmSplit',
      reviewId: rid,
      confirmed: true,
      at: T1,
    })!;
    expect(c1.reviews[0]!.splitConfirmedAt).toBe(T1);
    const c2 = caseReducer(c1, {
      type: 'review/confirmSplit',
      reviewId: rid,
      confirmed: false,
      at: T2,
    })!;
    expect(c2.reviews[0]!.splitConfirmedAt).toBeNull();
  });
});
