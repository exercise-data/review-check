import type { ExtractedDoc, ExtractedLine } from '../extract/types';

/**
 * 위치 표기 해석과 원고 내 위치 찾기 — F5 위치 이동.
 * 심사의견의 "p. 5", "lines 120-125", "Table 2", "Fig. 1B", "Section 2.3" 을 원고 줄로 바꾼다.
 * 찾은 위치는 이동·하이라이트용일 뿐, 지적이 맞는지에 대한 판단이 아니다.
 */

export interface NumRange {
  from: number;
  to: number;
}

export type ParsedRef =
  | { kind: 'page'; ranges: NumRange[] }
  | { kind: 'line'; ranges: NumRange[] }
  | { kind: 'table' | 'figure'; label: string }
  | { kind: 'section'; number: string }
  | { kind: 'equation'; number: number };

function parseRanges(s: string): NumRange[] {
  const out: NumRange[] = [];
  for (const m of s.matchAll(/(\d+)(?:\s*[-–]\s*(\d+))?/g)) {
    const from = Number(m[1]);
    let to = m[2] ? Number(m[2]) : from;
    // "120-25" 처럼 뒤 번호를 줄여 쓴 경우 → 125
    if (m[2] && to < from && m[2].length < m[1]!.length) {
      to = Number(m[1]!.slice(0, m[1]!.length - m[2].length) + m[2]);
    }
    out.push(to >= from ? { from, to } : { from: to, to: from });
  }
  return out;
}

export function parseLocationRef(ref: string): ParsedRef | null {
  const t = ref.trim();
  let m = /^(?:pp?\.|pages?)\s*(.+)$/i.exec(t);
  if (m) return { kind: 'page', ranges: parseRanges(m[1]!) };
  m = /^(?:lines?|ll?\.)\s*(.+)$/i.exec(t);
  if (m) return { kind: 'line', ranges: parseRanges(m[1]!) };
  m = /^(?:Table|Tab\.)\s*(S?\d+[A-Za-z]?)$/i.exec(t);
  if (m) return { kind: 'table', label: m[1]!.toUpperCase() };
  m = /^(?:Figure|Figs?\.)\s*(S?\d+)[A-Za-z]?$/i.exec(t);
  // 그림 패널(1B)은 캡션이 "Figure 1" 하나뿐인 경우가 대부분이라 번호까지만 찾는다
  if (m) return { kind: 'figure', label: m[1]!.toUpperCase() };
  m = /^(?:Section|Sect?\.)\s*(\d+(?:\.\d+)*)$/i.exec(t);
  if (m) return { kind: 'section', number: m[1]! };
  m = /^(?:Equation|Eqs?\.)\s*\(?(\d+)\)?$/i.exec(t);
  if (m) return { kind: 'equation', number: Number(m[1]) };
  return null;
}

export type LocateResult =
  | {
      ok: true;
      /** 스크롤 기준 줄 */
      anchor: number;
      /** 하이라이트할 줄 (쪽 이동은 비어 있을 수 있음) */
      lineIds: number[];
      /** 찾은 위치 설명 */
      note: string;
    }
  | { ok: false; reason: string };

const inRanges = (n: number, ranges: readonly NumRange[]) =>
  ranges.some((r) => n >= r.from && n <= r.to);

function found(lines: ExtractedLine[], note: string, highlight = true): LocateResult {
  return {
    ok: true,
    anchor: lines[0]!.id,
    lineIds: highlight ? lines.map((l) => l.id) : [],
    note,
  };
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function locate(
  ref: string,
  doc: Pick<ExtractedDoc, 'lines' | 'source' | 'lineNumbered'>,
): LocateResult {
  const p = parseLocationRef(ref);
  if (!p) return { ok: false, reason: '위치 표기를 해석하지 못했습니다.' };
  const { lines } = doc;

  switch (p.kind) {
    case 'page': {
      if (doc.source === 'docx') {
        return { ok: false, reason: 'Word 원고에는 쪽 구분이 없어 쪽 번호로 이동할 수 없습니다.' };
      }
      const hit = lines.filter((l) => l.page !== null && inRanges(l.page, p.ranges));
      return hit.length
        ? found(hit, `${hit[0]!.page}쪽`, false)
        : { ok: false, reason: '원고에 해당 쪽이 없습니다.' };
    }
    case 'line': {
      if (!doc.lineNumbered) {
        return { ok: false, reason: '줄번호가 인식되지 않은 원고라 줄 번호로 이동할 수 없습니다.' };
      }
      const hit = lines.filter((l) => l.lineNo !== null && inRanges(l.lineNo, p.ranges));
      return hit.length
        ? found(hit, `${hit[0]!.page}쪽 ${hit[0]!.lineNo}행`)
        : { ok: false, reason: '원고에 해당 줄번호가 없습니다.' };
    }
    case 'table':
    case 'figure': {
      const word = p.kind === 'table' ? String.raw`(?:Table|Tab\.)` : String.raw`(?:Figure|Fig\.?)`;
      const re = new RegExp(String.raw`\b${word}\s*${escapeRe(p.label)}(?![0-9])`, 'i');
      const caption = lines.filter((l) => l.kind === 'caption' && re.test(l.text));
      if (caption.length) return found(caption.slice(0, 1), '캡션');
      const mention = lines.filter((l) => re.test(l.text));
      return mention.length
        ? found(mention, `캡션은 없고 본문 언급 ${mention.length}곳`)
        : { ok: false, reason: '원고에서 해당 표·그림을 찾지 못했습니다.' };
    }
    case 'section': {
      const re = new RegExp(String.raw`^${escapeRe(p.number)}\.?\s`);
      const hit = lines.filter((l) => l.kind === 'heading' && re.test(l.text));
      return hit.length
        ? found(hit.slice(0, 1), '절 제목')
        : { ok: false, reason: '원고에서 해당 절 제목을 찾지 못했습니다.' };
    }
    case 'equation': {
      const re = new RegExp(String.raw`\(${p.number}\)\s*$`);
      const hit = lines.filter((l) => re.test(l.text));
      return hit.length
        ? found(hit.slice(0, 1), '식 번호')
        : { ok: false, reason: '원고에서 해당 식 번호를 찾지 못했습니다.' };
    }
  }
}
