import type { Box } from './types';

/** PDF.js TextItem 에서 필요한 부분만 — 순수 함수 테스트를 위해 PDF.js 타입과 분리 */
export interface TextItemLite {
  str: string;
  /** [a, b, c, d, e(x), f(y)] */
  transform: number[];
  width: number;
  height: number;
}

export interface RawLine {
  /** 줄을 구성하는 조각 (왼→오 정렬) */
  items: { text: string; x: number; width: number }[];
  y: number;
  height: number;
  box: Box;
}

/**
 * 같은 기준선(y) 근처의 조각을 한 줄로 묶는다.
 * PDF 는 위가 큰 y 이므로 내림차순 정렬 → 위에서 아래 순서가 된다.
 */
export function groupIntoLines(items: TextItemLite[]): RawLine[] {
  const pieces = items
    .filter((it) => it.str.trim().length > 0)
    .map((it) => ({
      text: it.str,
      x: it.transform[4] ?? 0,
      y: it.transform[5] ?? 0,
      width: it.width,
      height: Math.abs(it.height) || Math.abs(it.transform[3] ?? 0) || 10,
    }))
    .sort((a, b) => b.y - a.y || a.x - b.x);

  const lines: RawLine[] = [];
  for (const p of pieces) {
    const last = lines[lines.length - 1];
    // 기준선 차이가 글자 높이의 절반 이하면 같은 줄 (위·아래 첨자 흡수)
    if (last && Math.abs(last.y - p.y) <= Math.max(last.height, p.height) * 0.5) {
      last.items.push({ text: p.text, x: p.x, width: p.width });
      last.height = Math.max(last.height, p.height);
    } else {
      lines.push({
        items: [{ text: p.text, x: p.x, width: p.width }],
        y: p.y,
        height: p.height,
        box: { x: 0, y: 0, width: 0, height: 0 },
      });
    }
  }
  for (const line of lines) {
    line.items.sort((a, b) => a.x - b.x);
    const x0 = Math.min(...line.items.map((i) => i.x));
    const x1 = Math.max(...line.items.map((i) => i.x + i.width));
    line.box = { x: x0, y: line.y, width: x1 - x0, height: line.height };
  }
  return lines;
}

/** 조각을 이어 붙인다. 조각 사이가 떨어져 있으면 공백을 넣는다 */
export function joinItems(items: RawLine['items'], fontSize: number): string {
  let out = '';
  let prevEnd: number | null = null;
  for (const it of items) {
    if (prevEnd !== null) {
      const gap = it.x - prevEnd;
      const needsSpace = gap > fontSize * 0.15 && !/\s$/.test(out) && !/^\s/.test(it.text);
      if (needsSpace) out += ' ';
    }
    out += it.text;
    prevEnd = it.x + it.width;
  }
  return out.replace(/\s+/g, ' ').trim();
}

/**
 * 줄 간격이 보통보다 확연히 크면 문단 경계로 본다.
 * 반환: 각 줄에 대해 앞 줄과의 간격이 큰지 여부
 */
export function paragraphGaps(lines: RawLine[]): boolean[] {
  const steps: number[] = [];
  for (let i = 1; i < lines.length; i++) steps.push(lines[i - 1]!.y - lines[i]!.y);
  // 기준 줄 간격 = 글자 높이의 0.8배 이상인 간격 중 가장 작은 값.
  // (중앙값을 쓰면 한 줄짜리 문단이 많은 심사의견에서 문단 간격 자체가 기준이 되어 버린다)
  const heights = lines.map((l) => l.height).sort((a, b) => a - b);
  const typicalHeight = heights[Math.floor(heights.length / 2)] ?? 0;
  const normal = steps.filter((s) => s >= typicalHeight * 0.8);
  const base = normal.length > 0 ? Math.min(...normal) : 0;
  return lines.map((_, i) => {
    if (i === 0 || base === 0) return false;
    return steps[i - 1]! > base * 1.6;
  });
}
