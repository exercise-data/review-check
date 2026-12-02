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
 * 근거가 가리키는 원고 줄 ID.
 * 1) 저장된 lineRange 가 지금 원고의 그 줄들에 실제로 구절을 담고 있으면 그대로 쓴다.
 * 2) 아니면(원고를 다시 열었거나 추출 규칙이 바뀌어 줄 구성이 달라짐) 근거 구절로 원고 전체에서 찾는다 —
 *    근거의 기준은 구절이고 lineRange 는 보조 정보이기 때문. 여러 곳이면 원래 위치에 가장 가까운 곳.
 * 3) 구절도 못 찾으면 null(하이라이트하지 않음). 작업 파일의 근거 기록은 바꾸지 않는다.
 */
export function evidenceLineIds(
  doc: Pick<ExtractedDoc, 'lines'>,
  e: Pick<Evidence, 'quote' | 'lineRange'>,
): number[] | null {
  const r = e.lineRange;
  if (r && r.first >= 0 && r.last < doc.lines.length && r.first <= r.last) {
    const ids: number[] = [];
    for (let i = r.first; i <= r.last; i++) ids.push(i);
    const text = squash(ids.map((i) => doc.lines[i]!.text).join(' '));
    // 줄 끝 하이픈 등으로 완전히 같지 않을 수 있어 앞부분으로 확인
    if (text.includes(squash(e.quote).slice(0, 30))) return ids;
  }
  return findQuoteLines(doc, e.quote, r?.first ?? 0);
}

interface FlatText {
  /** 공백을 뺀 소문자 원고 전체 */
  flat: string;
  /** flat 의 글자마다 원고 줄 ID */
  lineOf: Int32Array;
}

/** 원고별로 한 번만 만든다(뷰어가 렌더마다 근거 여러 건을 찾으므로) */
const flatCache = new WeakMap<readonly unknown[], FlatText>();

function flatText(lines: ExtractedDoc['lines']): FlatText {
  const hit = flatCache.get(lines);
  if (hit) return hit;
  let flat = '';
  const ids: number[] = [];
  for (const l of lines) {
    const s = squash(l.text);
    flat += s;
    for (let k = 0; k < s.length; k++) ids.push(l.id);
  }
  const out = { flat, lineOf: Int32Array.from(ids) };
  flatCache.set(lines, out);
  return out;
}

function findQuoteLines(
  doc: Pick<ExtractedDoc, 'lines'>,
  quote: string,
  near: number,
): number[] | null {
  const q = squash(quote);
  if (q.length < 8) return null; // 너무 짧은 구절은 엉뚱한 곳과 맞을 수 있다
  const { flat, lineOf } = flatText(doc.lines);
  let best: number | null = null;
  for (let at = flat.indexOf(q); at >= 0; at = flat.indexOf(q, at + 1)) {
    if (best === null || Math.abs(lineOf[at]! - near) < Math.abs(lineOf[best]! - near)) best = at;
  }
  if (best === null) return null;
  const first = lineOf[best]!;
  const last = lineOf[best + q.length - 1]!;
  const ids: number[] = [];
  for (let i = first; i <= last; i++) ids.push(i);
  return ids;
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
