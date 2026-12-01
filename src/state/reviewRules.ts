import type { Comment, Finding, ReviewerNo, Verdict } from '../types/case';

/**
 * 상세 검토 화면의 규칙 — 순수 함수.
 * 판정 자체는 편집위원이 한다. 여기서는 기록이 빠졌는지, 무엇을 보여 줄지만 정한다.
 */

export type MissingItem = 'evidence' | 'note';

/**
 * 리포트 게이트(PLAN 8절)의 판단 기준: '부분만 일치'·'다름'인데 근거나 의견이 빈 경우.
 * '다름' + "원고 내 해당 내용 없음"은 사용한 검색어가 있어야 근거를 대신한다.
 */
export function missingForReport(f: Finding): MissingItem[] {
  if (f.verdict !== 'partial_match' && f.verdict !== 'mismatch') return [];
  const out: MissingItem[] = [];
  const evidenceOk =
    f.evidence.length > 0 ||
    (f.verdict === 'mismatch' && f.noEvidenceInManuscript && f.searchTerms.length > 0);
  if (!evidenceOk) out.push('evidence');
  if (f.editorNote.trim() === '') out.push('note');
  return out;
}

export const MISSING_LABEL: Record<MissingItem, string> = {
  evidence: '근거 없음',
  note: '의견 없음',
};

export interface ReviewFilter {
  reviewer: ReviewerNo | 'all';
  /** 'none' = 미판정 */
  verdict: Verdict | 'none' | 'all';
  onlyUnreviewed: boolean;
}

export const DEFAULT_FILTER: ReviewFilter = {
  reviewer: 'all',
  verdict: 'all',
  onlyUnreviewed: false,
};

export function matchesFilter(c: Comment, f: Finding | undefined, filter: ReviewFilter): boolean {
  if (filter.reviewer !== 'all' && c.reviewerNo !== filter.reviewer) return false;
  const verdict = f?.verdict ?? null;
  if (filter.verdict === 'none' && verdict !== null) return false;
  if (filter.verdict !== 'all' && filter.verdict !== 'none' && verdict !== filter.verdict) {
    return false;
  }
  if (filter.onlyUnreviewed && f?.reviewed) return false;
  return true;
}

export interface LocatedComment {
  commentId: string;
  reviewerNo: ReviewerNo;
  /** 위치 표기로 찾은 줄 + 근거로 지정한 줄 */
  lineIds: readonly number[];
}

/**
 * 같은 원고 위치를 가리키는 다른 심사자의 지적사항 (F11 교차 비교 대비 최소 연결 고리).
 * 같은 심사자끼리는 묶지 않는다.
 */
export function relatedByLocation(items: readonly LocatedComment[]): Map<string, string[]> {
  const byLine = new Map<number, LocatedComment[]>();
  for (const it of items) {
    for (const id of new Set(it.lineIds)) {
      const list = byLine.get(id) ?? [];
      list.push(it);
      byLine.set(id, list);
    }
  }
  const out = new Map<string, string[]>();
  for (const it of items) {
    const related = new Set<string>();
    for (const id of it.lineIds) {
      for (const other of byLine.get(id) ?? []) {
        if (other.reviewerNo !== it.reviewerNo) related.add(other.commentId);
      }
    }
    if (related.size) out.set(it.commentId, [...related]);
  }
  return out;
}
