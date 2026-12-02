import type { Evidence, ManuscriptLocation } from '../../types/case';
import type { ExtractedDoc } from '../extract/types';
import { newId } from '../ids';

/** 원고 뷰어에서 고른 구절 → 근거(원문 구절 + 위치). 위치는 첫 줄 기준 */
export function makeEvidence(
  doc: Pick<ExtractedDoc, 'lines' | 'source'>,
  firstLineId: number,
  lastLineId: number,
  quote: string,
): Evidence | null {
  const [a, b] = firstLineId <= lastLineId ? [firstLineId, lastLineId] : [lastLineId, firstLineId];
  const first = doc.lines[a];
  if (!first || !doc.lines[b]) return null;
  const text = quote.replace(/\s+/g, ' ').trim();
  if (!text) return null;
  const location: ManuscriptLocation = { page: first.page };
  if (first.section) location.section = first.section;
  if (first.lineNo !== null) location.line = first.lineNo;
  if (doc.source === 'docx') location.paragraph = first.indexInPage + 1;
  return { id: newId('evd'), quote: text, location, lineRange: { first: a, last: b } };
}

/** "5쪽 · 120행 · 2.1 Participants" / "문단 12 · Methods" */
export function formatLocation(loc: ManuscriptLocation): string {
  const parts: string[] = [];
  if (loc.page !== null) parts.push(`${loc.page}쪽`);
  if (loc.paragraph !== undefined) parts.push(`문단 ${loc.paragraph}`);
  if (loc.line !== undefined) parts.push(`${loc.line}행`);
  if (loc.section) parts.push(loc.section);
  return parts.join(' · ') || '위치 정보 없음';
}

const squash = (s: string) => s.replace(/\s+/g, '').toLowerCase();

/**
 * 근거가 가리키는 원고 줄 ID. 저장된 lineRange 가 지금 원고의 그 줄들에 실제로 구절을 담고 있을 때만
 * 믿는다(원고 파일을 다시 열어 줄이 달라졌으면 null — 하이라이트하지 않는다).
 */
export function evidenceLineIds(
  doc: Pick<ExtractedDoc, 'lines'>,
  e: Pick<Evidence, 'quote' | 'lineRange'>,
): number[] | null {
  const r = e.lineRange;
  if (!r || r.first < 0 || r.last >= doc.lines.length || r.first > r.last) return null;
  const ids: number[] = [];
  for (let i = r.first; i <= r.last; i++) ids.push(i);
  const text = squash(ids.map((i) => doc.lines[i]!.text).join(' '));
  // 줄 끝 하이픈 등으로 완전히 같지 않을 수 있어 앞부분으로 확인
  return text.includes(squash(e.quote).slice(0, 30)) ? ids : null;
}

/** 줄 안 글자 범위 [start, end) */
export interface CharRange {
  start: number;
  end: number;
}

/**
 * 근거 구절이 각 줄에서 차지하는 글자 범위 — 뷰어가 줄 전체가 아니라 구절만 칠하도록.
 * 공백을 무시하고 맞춘다(선택 영역의 줄바꿈·줄 끝 하이픈 차이 흡수). 대소문자가 다른 경우만 한 번 더 시도.
 * 구절을 찾지 못하면 null — 뷰어는 줄 단위 표시로 돌아간다.
 */
export function evidenceRanges(
  doc: Pick<ExtractedDoc, 'lines'>,
  e: Pick<Evidence, 'quote' | 'lineRange'>,
): Map<number, CharRange> | null {
  const ids = evidenceLineIds(doc, e);
  if (!ids) return null;
  // 공백이 아닌 글자마다 (줄 ID, 줄 안 위치)
  const pos: { id: number; i: number }[] = [];
  let flat = '';
  for (const id of ids) {
    const text = doc.lines[id]!.text;
    for (let i = 0; i < text.length; i++) {
      if (/\s/.test(text[i]!)) continue;
      flat += text[i];
      pos.push({ id, i });
    }
  }
  const q = e.quote.replace(/\s+/g, '');
  if (!q) return null;
  let at = flat.indexOf(q);
  if (at < 0) at = flat.toLowerCase().indexOf(q.toLowerCase());
  if (at < 0) return null;
  const out = new Map<number, CharRange>();
  for (const p of pos.slice(at, at + q.length)) {
    const r = out.get(p.id);
    if (r) r.end = p.i + 1;
    else out.set(p.id, { start: p.i, end: p.i + 1 });
  }
  return out;
}
