import type { TextSpan } from '../../types/case';
import { classifyLine } from '../extract/structure';

/**
 * 심사의견 원문(Review.sourceText)을 지적사항 구간(span)으로 나눈다 — F3 자동 분리.
 * 경계만 정하고 텍스트는 다시 쓰지 않는다(원문 보존). 결과 구간 밖의 원문(머리말, 소제목 등)은
 * 버리지 않고 화면에서 "분리에서 제외된 원문"으로 보여 준다.
 *
 * 규칙
 * 1. 줄 머리 표지: `1.` `1)` / `(1)` `[1]` / `Comment 1:` `Point 2.` … / 글머리표(`-` `•` `*` …)
 * 2. 문서에서 2번 이상 나오는 표지 종류 중 가장 먼저 나온 것을 최상위 표지로 삼는다
 *    (최상위가 `1.` 이면 그 안의 `(a)`·글머리표는 하위 항목으로 보고 나누지 않음).
 * 3. 번호 표지는 1 또는 직전 번호+1 일 때만 새 지적사항으로 본다(줄바꿈으로 줄 머리에 온 숫자 오인 방지).
 * 4. 첫 표지 이전(머리말)과 소제목("Major comments" 등)·맺음말("Sincerely" 등)은 제외한다.
 * 5. 표지가 하나도 없으면 빈 줄(문단) 단위로 나누고, 머리말형 문단은 제외한다.
 */

export type MarkerKind = 'number' | 'paren' | 'word' | 'bullet';

interface Marker {
  kind: MarkerKind;
  n: number | null;
}

const WORD_RE =
  /^(?:comment|point|issue|question|query|remark|concern|item)s?\s*(?:no\.?\s*)?#?\s*(\d{1,3})(?=\s|[:.)\-–]|$)/i;
const NUMBER_RE = /^(\d{1,2})[.)](?=\s|$)/;
const PAREN_RE = /^(?:\((\d{1,2})\)|\[(\d{1,2})\])(?=\s|$)/;
const BULLET_RE = /^[-–—•*·▪●◦‣](?=\s)/;

export function detectMarker(line: string): Marker | null {
  const t = line.trimStart();
  let m = WORD_RE.exec(t);
  if (m) return { kind: 'word', n: Number(m[1]) };
  m = NUMBER_RE.exec(t);
  if (m) return { kind: 'number', n: Number(m[1]) };
  m = PAREN_RE.exec(t);
  if (m) return { kind: 'paren', n: Number(m[1] ?? m[2]) };
  if (BULLET_RE.test(t)) return { kind: 'bullet', n: null };
  return null;
}

/** 심사의견 머리말·서식 줄 (심사자 표기, 원고번호, 수신인 등) */
const HEADER_LINE_RES: readonly RegExp[] = [
  /^reviewer\s*(?:#|no\.?)?\s*\d*\s*:?$/i,
  /^(?:manuscript|ms|paper|submission)\s*(?:id|no\.?|number|#)\b/i,
  /^(?:title|date|recommendation|decision|journal)\s*:/i,
  /^(?:comments?|remarks?|report)\s+(?:to|for)\s+(?:the\s+)?(?:authors?|editors?)\b/i,
  /^(?:reviewer'?s?\s+)?(?:comments?|report)\s*:?$/i,
  /^dear\b/i,
];

/** 지적사항 묶음을 가르는 소제목 */
const HEADING_RE =
  /^(?:major|minor|general|specific|other|additional|technical|editorial|small)\b[^.]{0,50}$/i;

const SIGNOFF_RE =
  /^(?:sincerely|best regards|kind regards|regards|yours (?:sincerely|faithfully))\b/i;

const isHeaderLine = (t: string) => HEADER_LINE_RES.some((re) => re.test(t));
const isHeading = (t: string) =>
  t.length <= 60 && (HEADING_RE.test(t) || isHeaderLine(t) || (t.length <= 40 && t.endsWith(':')));

/** 문단 머리의 소제목 — 위 규칙 + 원고와 같은 Title Case 소제목 규칙("Evaluation of Methods, Results, and Data Interpretation") */
const isParagraphHeading = (t: string) => isHeading(t) || classifyLine(t) === 'heading';

interface Line {
  start: number;
  end: number;
  /** 앞뒤 공백을 뺀 내용의 구간 */
  textStart: number;
  textEnd: number;
  text: string;
  blank: boolean;
}

function toLines(source: string): Line[] {
  const lines: Line[] = [];
  let start = 0;
  while (start <= source.length) {
    let end = source.indexOf('\n', start);
    if (end === -1) end = source.length;
    const raw = source.slice(start, end);
    const lead = raw.length - raw.trimStart().length;
    const text = raw.trim();
    lines.push({
      start,
      end,
      textStart: start + lead,
      textEnd: start + lead + text.length,
      text,
      blank: text.length === 0,
    });
    start = end + 1;
  }
  return lines;
}

function pickTopKind(markers: (Marker | null)[]): MarkerKind | null {
  const counts = new Map<MarkerKind, number>();
  const order: MarkerKind[] = [];
  for (const m of markers) {
    if (!m) continue;
    if (!counts.has(m.kind)) order.push(m.kind);
    counts.set(m.kind, (counts.get(m.kind) ?? 0) + 1);
  }
  return order.find((k) => (counts.get(k) ?? 0) >= 2) ?? order[0] ?? null;
}

export interface SplitResult {
  /** 지적사항별 원문 구간(자동 분리 결과는 항상 연속 구간 1개) */
  spans: TextSpan[];
  /** 분리에 쓴 규칙 — 화면 안내용 */
  mode: MarkerKind | 'paragraph' | 'empty';
}

export function splitReviewText(source: string): SplitResult {
  const lines = toLines(source);
  const markers = lines.map((l) => (l.blank ? null : detectMarker(l.text)));
  const top = pickTopKind(markers);
  return top ? splitByMarkers(lines, markers, top) : splitByParagraphs(lines);
}

function splitByMarkers(lines: Line[], markers: (Marker | null)[], top: MarkerKind): SplitResult {
  const spans: TextSpan[] = [];
  let cur: TextSpan | null = null;
  let prevN: number | null = null;
  let ended = false;
  const close = () => {
    if (cur) spans.push(cur);
    cur = null;
  };

  lines.forEach((line, i) => {
    if (line.blank || ended) return;
    const m = markers[i];
    const startsParagraph = i === 0 || lines[i - 1]!.blank;
    let isNew = false;
    if (m && m.kind === top) {
      if (m.n === null || prevN === null || m.n === 1 || m.n === prevN + 1) {
        isNew = true;
        prevN = m.n;
      }
    }
    if (isNew) {
      close();
      cur = { start: line.textStart, end: line.textEnd };
      return;
    }
    if (startsParagraph && !m && (isHeading(line.text) || SIGNOFF_RE.test(line.text))) {
      // 소제목·맺음말은 지적사항을 끊고 제외. 맺음말 이후는 모두 제외
      close();
      if (SIGNOFF_RE.test(line.text)) ended = true;
      return;
    }
    if (cur) (cur as TextSpan).end = line.textEnd;
  });
  close();
  return { spans, mode: top };
}

function splitByParagraphs(lines: Line[]): SplitResult {
  const spans: TextSpan[] = [];
  let para: Line[] = [];
  let ended = false;
  const flush = () => {
    // 문단 첫 줄이 소제목("General Assessment: ...", "Concluding Remarks")이고 아래에 내용이 이어지면
    // 소제목 줄은 지적사항에서 빼고 '제외된 원문'으로 남긴다
    while (para.length > 1 && isParagraphHeading(para[0]!.text)) para = para.slice(1);
    if (para.length === 0) return;
    const first = para[0]!;
    const last = para[para.length - 1]!;
    const allHeader = para.every((l) => isParagraphHeading(l.text));
    if (SIGNOFF_RE.test(first.text)) ended = true;
    if (!allHeader && !ended) spans.push({ start: first.textStart, end: last.textEnd });
    para = [];
  };
  for (const line of lines) {
    if (line.blank) flush();
    else para.push(line);
  }
  flush();
  return { spans, mode: spans.length > 0 ? 'paragraph' : 'empty' };
}

/** 지적사항 구간들이 덮지 않는 원문을 문단(빈 줄) 단위로 돌려준다 (앞뒤 공백 제외) */
export function uncoveredSpans(source: string, covered: readonly TextSpan[]): TextSpan[] {
  const sorted = [...covered].sort((a, b) => a.start - b.start);
  const out: TextSpan[] = [];
  let pos = 0;
  const pushGap = (start: number, end: number) => {
    const re = /\n[ \t]*\n/g;
    let from = start;
    const gap = source.slice(start, end);
    const pushPart = (a: number, b: number) => {
      const raw = source.slice(a, b);
      const text = raw.trim();
      if (!text) return;
      const s = a + raw.indexOf(text);
      out.push({ start: s, end: s + text.length });
    };
    for (const m of gap.matchAll(re)) {
      pushPart(from, start + m.index);
      from = start + m.index + m[0].length;
    }
    pushPart(from, end);
  };
  for (const s of sorted) {
    if (s.start > pos) pushGap(pos, s.start);
    pos = Math.max(pos, s.end);
  }
  if (pos < source.length) pushGap(pos, source.length);
  return out;
}
