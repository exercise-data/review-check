import type { CaseFile, Comment, Finding, HistoryEntry, Review, TextSpan } from '../types/case';
import { newId } from '../lib/ids';
import { extractLocationRefs } from '../lib/split/locationRefs';
import { splitReviewText } from '../lib/split/splitComments';
import { createFinding } from './caseModel';

/**
 * 지적사항 분리·편집(F3·F4) 상태 전이. 모두 순수 함수.
 *
 * 원문 보존: Comment.text 는 언제나 Review.sourceText 를 spans 대로 잘라 이은 값이다.
 * ID 안정성: 합치기는 기존 ID 하나를(판정 기록이 있으면 그 지적사항을) 그대로 남기고,
 * 나누기는 앞부분이 기존 ID·Finding 을 이어받는다. 구조 편집은 history 에도 남긴다.
 */

/** 여러 구간을 이을 때 사이에 넣는 구분자 (연속 구간은 하나로 합쳐져 원문 공백이 그대로 남는다) */
export const SPAN_JOINER = '\n\n';

export function commentText(source: string, spans: readonly TextSpan[]): string {
  return spans.map((s) => source.slice(s.start, s.end)).join(SPAN_JOINER);
}

/** 판정·근거·의견 등 편집위원이 입력한 내용이 있는가 — 있으면 구조 편집으로 잃지 않게 막는다 */
export function findingHasContent(f: Finding): boolean {
  return (
    f.verdict !== null ||
    f.evidence.length > 0 ||
    f.noEvidenceInManuscript ||
    f.searchTerms.length > 0 ||
    f.editorNote.trim() !== '' ||
    f.reviewed
  );
}

function trimSpan(source: string, s: TextSpan): TextSpan | null {
  const raw = source.slice(s.start, s.end);
  const text = raw.trim();
  if (!text) return null;
  const start = s.start + raw.indexOf(text);
  return { start, end: start + text.length };
}

/** 정렬 후, 사이가 공백뿐인 구간끼리 하나로 잇는다 */
function normalizeSpans(source: string, spans: readonly TextSpan[]): TextSpan[] {
  const sorted = spans
    .map((s) => trimSpan(source, s))
    .filter((s): s is TextSpan => s !== null)
    .sort((a, b) => a.start - b.start);
  const out: TextSpan[] = [];
  for (const s of sorted) {
    const last = out[out.length - 1];
    if (last && source.slice(last.end, s.start).trim() === '') last.end = Math.max(last.end, s.end);
    else out.push({ ...s });
  }
  return out;
}

function makeComment(
  review: Review,
  spans: TextSpan[],
  id: string,
  rest: Partial<Pick<Comment, 'isOpinion' | 'derivedFrom'>> = {},
): Comment {
  const text = commentText(review.sourceText ?? '', spans);
  return {
    id,
    reviewId: review.id,
    reviewerNo: review.reviewerNo,
    order: 0,
    spans,
    text,
    locationRefs: extractLocationRefs(text),
    isOpinion: rest.isOpinion ?? false,
    ...(rest.derivedFrom ? { derivedFrom: rest.derivedFrom } : {}),
  };
}

/** 심사자 번호 → 원문 위치 순으로 정렬하고 심사의견별 order 를 다시 매긴다 */
function arrange(comments: Comment[]): Comment[] {
  const sorted = [...comments].sort(
    (a, b) => a.reviewerNo - b.reviewerNo || (a.spans[0]?.start ?? 0) - (b.spans[0]?.start ?? 0),
  );
  const counters = new Map<string, number>();
  return sorted.map((c) => {
    const order = counters.get(c.reviewId) ?? 0;
    counters.set(c.reviewId, order + 1);
    return c.order === order ? c : { ...c, order };
  });
}

function overlaps(a: readonly TextSpan[], b: readonly TextSpan[]): boolean {
  return a.some((x) => b.some((y) => x.start < y.end && y.start < x.end));
}

function entry(
  at: string,
  kind: HistoryEntry['target']['kind'],
  id: string,
  field: string,
  before: unknown,
  after: unknown,
): HistoryEntry {
  return { id: newId('his'), at, target: { kind, id }, field, before, after };
}

const findingsOf = (c: CaseFile, commentIds: readonly string[]) =>
  c.findings.filter((f) => commentIds.includes(f.commentId));

function replaceReview(c: CaseFile, review: Review): Review[] {
  return c.reviews.map((r) => (r.id === review.id ? review : r));
}

// ── 자동 분리 ─────────────────────────────

/**
 * 아직 자동 분리하지 않은 심사의견을 분리해 지적사항과 빈 Finding 을 만든다.
 * 이미 분리했거나(splitAt) 지적사항이 있으면 아무것도 하지 않는다(재실행해도 안전).
 */
export function autoSplitReview(c: CaseFile, reviewId: string, at: string): CaseFile {
  const review = c.reviews.find((r) => r.id === reviewId);
  if (!review || review.splitAt || review.sourceText == null) return c;
  if (c.comments.some((x) => x.reviewId === reviewId)) return c;
  const source = review.sourceText;
  const added = splitReviewText(source).spans.map((s) => makeComment(review, [s], newId('cmt')));
  return {
    ...c,
    reviews: replaceReview(c, { ...review, splitAt: at, splitConfirmedAt: null }),
    comments: arrange([...c.comments, ...added]),
    findings: [...c.findings, ...added.map((x) => createFinding(x.id))],
    updatedAt: at,
  };
}

/** 자동 분리 다시 하기가 가능한가 — 판정 기록이 하나라도 있으면 불가 */
export function canResplit(c: CaseFile, reviewId: string): boolean {
  const ids = c.comments.filter((x) => x.reviewId === reviewId).map((x) => x.id);
  return !findingsOf(c, ids).some(findingHasContent);
}

/** 이 심사의견의 지적사항을 모두 지우고 규칙대로 다시 나눈다 (편집 내용은 history 에 남는다) */
export function resplitReview(c: CaseFile, reviewId: string, at: string): CaseFile {
  const review = c.reviews.find((r) => r.id === reviewId);
  if (!review || review.sourceText == null || !canResplit(c, reviewId)) return c;
  const old = c.comments.filter((x) => x.reviewId === reviewId);
  const oldIds = old.map((x) => x.id);
  const cleared: CaseFile = {
    ...c,
    reviews: replaceReview(c, { ...review, splitAt: null }),
    comments: c.comments.filter((x) => x.reviewId !== reviewId),
    findings: c.findings.filter((f) => !oldIds.includes(f.commentId)),
  };
  const next = autoSplitReview(cleared, reviewId, at);
  const log = entry(
    at,
    'review',
    reviewId,
    'resplit',
    old.map((x) => ({ id: x.id, text: x.text })),
    next.comments.filter((x) => x.reviewId === reviewId).map((x) => ({ id: x.id, text: x.text })),
  );
  return { ...next, history: [...c.history, log] };
}

export function confirmSplit(
  c: CaseFile,
  reviewId: string,
  confirmed: boolean,
  at: string,
): CaseFile {
  const review = c.reviews.find((r) => r.id === reviewId);
  if (!review || Boolean(review.splitConfirmedAt) === confirmed) return c;
  return {
    ...c,
    reviews: replaceReview(c, { ...review, splitConfirmedAt: confirmed ? at : null }),
    updatedAt: at,
  };
}

// ── 합치기 ─────────────────────────────

/** 합칠 수 없으면 이유(화면 표시용), 가능하면 null */
export function mergeBlockReason(c: CaseFile, ids: readonly string[]): string | null {
  const targets = c.comments.filter((x) => ids.includes(x.id));
  if (targets.length < 2) return '합칠 지적사항을 2개 이상 고르세요.';
  if (new Set(targets.map((x) => x.reviewId)).size > 1) {
    return '같은 심사자의 지적사항끼리만 합칠 수 있습니다.';
  }
  const withContent = findingsOf(c, ids).filter(findingHasContent);
  if (withContent.length > 1) {
    return '판정 기록이 있는 지적사항이 2개 이상이라 합치면 기록이 섞입니다.';
  }
  return null;
}

export function mergeComments(c: CaseFile, ids: readonly string[], at: string): CaseFile {
  if (mergeBlockReason(c, ids)) return c;
  const targets = c.comments.filter((x) => ids.includes(x.id)).sort((a, b) => a.order - b.order);
  const review = c.reviews.find((r) => r.id === targets[0]!.reviewId);
  if (!review) return c;
  // 판정 기록이 있는 지적사항이 있으면 그 ID 를, 없으면 가장 앞의 ID 를 남긴다
  const keptFinding = findingsOf(c, ids).find(findingHasContent);
  const keeper = targets.find((x) => x.id === keptFinding?.commentId) ?? targets[0]!;
  const absorbed = targets.filter((x) => x !== keeper).map((x) => x.id);

  const merged = makeComment(
    review,
    normalizeSpans(
      review.sourceText ?? '',
      targets.flatMap((x) => x.spans),
    ),
    keeper.id,
    {
      isOpinion: targets.every((x) => x.isOpinion),
      derivedFrom: [...(keeper.derivedFrom ?? []), ...absorbed],
    },
  );
  const comments = c.comments
    .filter((x) => !absorbed.includes(x.id))
    .map((x) => (x.id === keeper.id ? merged : x));
  return {
    ...c,
    comments: arrange(comments),
    findings: c.findings.filter((f) => !absorbed.includes(f.commentId)),
    history: [
      ...c.history,
      entry(
        at,
        'comment',
        keeper.id,
        'merge',
        targets.map((x) => ({ id: x.id, text: x.text })),
        { id: keeper.id, text: merged.text },
      ),
    ],
    updatedAt: at,
  };
}

// ── 나누기 ─────────────────────────────

/** Comment.text 안의 위치 → 원문 위치. 구간 사이 구분자 위치면 다음 구간 시작으로 본다 */
function sourcePosOf(comment: Comment, textOffset: number): { span: number; pos: number } | null {
  let base = 0;
  for (let i = 0; i < comment.spans.length; i++) {
    const s = comment.spans[i]!;
    const len = s.end - s.start;
    if (textOffset <= base + len) return { span: i, pos: s.start + (textOffset - base) };
    base += len;
    if (textOffset < base + SPAN_JOINER.length) {
      const next = comment.spans[i + 1];
      return next ? { span: i + 1, pos: next.start } : null;
    }
    base += SPAN_JOINER.length;
  }
  return null;
}

/** text 의 textOffset 위치에서 둘로 나눴을 때 앞·뒤 구간. 한쪽이 비면 null */
export function previewSplit(
  c: CaseFile,
  commentId: string,
  textOffset: number,
): { before: TextSpan[]; after: TextSpan[] } | null {
  const comment = c.comments.find((x) => x.id === commentId);
  const source = c.reviews.find((r) => r.id === comment?.reviewId)?.sourceText;
  if (!comment || source == null) return null;
  const at = sourcePosOf(comment, textOffset);
  if (!at) return null;
  const before = normalizeSpans(source, [
    ...comment.spans.slice(0, at.span),
    { start: comment.spans[at.span]!.start, end: at.pos },
  ]);
  const after = normalizeSpans(source, [
    { start: at.pos, end: comment.spans[at.span]!.end },
    ...comment.spans.slice(at.span + 1),
  ]);
  return before.length > 0 && after.length > 0 ? { before, after } : null;
}

export function splitComment(
  c: CaseFile,
  commentId: string,
  textOffset: number,
  at: string,
): CaseFile {
  const parts = previewSplit(c, commentId, textOffset);
  const comment = c.comments.find((x) => x.id === commentId);
  const review = c.reviews.find((r) => r.id === comment?.reviewId);
  if (!parts || !comment || !review) return c;
  const first = makeComment(review, parts.before, comment.id, {
    isOpinion: comment.isOpinion,
    derivedFrom: comment.derivedFrom,
  });
  const second = makeComment(review, parts.after, newId('cmt'), {
    isOpinion: comment.isOpinion,
    derivedFrom: [comment.id],
  });
  return {
    ...c,
    comments: arrange([...c.comments.map((x) => (x.id === comment.id ? first : x)), second]),
    findings: [...c.findings, createFinding(second.id)],
    history: [
      ...c.history,
      entry(at, 'comment', comment.id, 'split', { id: comment.id, text: comment.text }, [
        { id: first.id, text: first.text },
        { id: second.id, text: second.text },
      ]),
    ],
    updatedAt: at,
  };
}

// ── 삭제·되돌리기·추가 ─────────────────────────────

export function deleteComment(c: CaseFile, commentId: string, at: string): CaseFile {
  const comment = c.comments.find((x) => x.id === commentId);
  if (!comment) return c;
  const removed = findingsOf(c, [commentId]);
  return {
    ...c,
    comments: arrange(c.comments.filter((x) => x.id !== commentId)),
    findings: c.findings.filter((f) => f.commentId !== commentId),
    history: [
      ...c.history,
      entry(at, 'comment', commentId, 'delete', { comment, findings: removed }, null),
    ],
    updatedAt: at,
  };
}

/** 방금 지운 지적사항을 Finding 과 함께 되살린다 (원문 구간이 다른 지적사항과 겹치면 불가) */
export function restoreComment(
  c: CaseFile,
  comment: Comment,
  findings: readonly Finding[],
  at: string,
): CaseFile {
  if (c.comments.some((x) => x.id === comment.id)) return c;
  if (!c.reviews.some((r) => r.id === comment.reviewId)) return c;
  const sameReview = c.comments.filter((x) => x.reviewId === comment.reviewId);
  if (sameReview.some((x) => overlaps(x.spans, comment.spans))) return c;
  return {
    ...c,
    comments: arrange([...c.comments, comment]),
    findings: [...c.findings, ...findings],
    history: [...c.history, entry(at, 'comment', comment.id, 'restore', null, comment.text)],
    updatedAt: at,
  };
}

/** 분리에서 제외된 원문 구간을 지적사항으로 추가 */
export function addCommentFromSpan(
  c: CaseFile,
  reviewId: string,
  span: TextSpan,
  at: string,
): CaseFile {
  const review = c.reviews.find((r) => r.id === reviewId);
  if (!review || review.sourceText == null) return c;
  const spans = normalizeSpans(review.sourceText, [span]);
  if (spans.length === 0) return c;
  const sameReview = c.comments.filter((x) => x.reviewId === reviewId);
  if (sameReview.some((x) => overlaps(x.spans, spans))) return c;
  const added = makeComment(review, spans, newId('cmt'));
  return {
    ...c,
    comments: arrange([...c.comments, added]),
    findings: [...c.findings, createFinding(added.id)],
    history: [...c.history, entry(at, 'comment', added.id, 'add', null, added.text)],
    updatedAt: at,
  };
}
