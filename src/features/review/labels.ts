import type { Comment } from '../../types/case';
import type { ExtractedLine } from '../../lib/extract/types';

/** 지적사항 번호 "심사자-순번" (예: 2-3) */
export const commentLabel = (c: Pick<Comment, 'reviewerNo' | 'order'>) =>
  `${c.reviewerNo}-${c.order + 1}`;

/** 원고 줄 위치 "5쪽 · 120행 · 2.1 Participants" */
export function lineLabel(l: ExtractedLine): string {
  const parts: string[] = [];
  if (l.page !== null) parts.push(`${l.page}쪽`);
  else parts.push(`문단 ${l.indexInPage + 1}`);
  if (l.lineNo !== null) parts.push(`${l.lineNo}행`);
  if (l.kind === 'caption') parts.push('캡션');
  else if (l.section) parts.push(l.section);
  return parts.join(' · ');
}
