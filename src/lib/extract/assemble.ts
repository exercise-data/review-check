import { groupIntoLines, joinItems, paragraphGaps, type TextItemLite } from './layout';
import {
  isLineNumberedDoc,
  marginNumber,
  recognizePageLineNumbers,
  type PageLineNumbers,
} from './lineNumbers';
import { allowsTitleCaseHeadings, classifyLine } from './structure';
import type { ExtractedDoc, ExtractedLine, ExtractedPage } from './types';

export interface RawPdfPage {
  items: TextItemLite[];
  width: number;
  height: number;
}

const SIDES: readonly ('left' | 'right')[] = ['left', 'right'];

/** 텍스트 조각 수가 이보다 적으면 텍스트 레이어 없는 쪽(스캔본 의심)으로 본다 */
const MIN_TEXT_CHARS = 20;

/**
 * 비스듬히 기운 글자(0·90·180·270°가 아닌 각도)는 본문이 아니라 워터마크로 본다.
 * 예: 심사용 PDF 의 대각선 "In review" — 그대로 두면 각 쪽 본문 줄 끝에 붙는다. 90° 회전한 표는 유지.
 */
export function isSlanted(transform: readonly number[]): boolean {
  const [a = 1, b = 0] = transform;
  if (Math.abs(a) < 1e-6 && Math.abs(b) < 1e-6) return false;
  const deg = Math.abs((Math.atan2(b, a) * 180) / Math.PI) % 90;
  return Math.min(deg, 90 - deg) > 2;
}

/** PDF.js 에서 받은 쪽별 텍스트 조각 → 공통 포맷. PDF.js 에 의존하지 않는 순수 함수 */
export function assemblePdf(raw: RawPdfPage[]): Omit<ExtractedDoc, 'elapsedMs'> {
  const pages: ExtractedPage[] = [];
  const perPage = raw.map((p, i) => {
    const lines = groupIntoLines(p.items.filter((it) => !isSlanted(it.transform)));
    const chars = lines.reduce(
      (n, l) => n + l.items.reduce((m, it) => m + it.text.trim().length, 0),
      0,
    );
    pages.push({ page: i + 1, noText: chars < MIN_TEXT_CHARS, width: p.width, height: p.height });
    return lines;
  });

  // 왼쪽 여백 → 안 되면 오른쪽 여백 순으로 줄번호 인식
  const recognize = (lines: (typeof perPage)[number], relaxed: boolean, sides = SIDES) => {
    for (const side of sides) {
      const result = recognizePageLineNumbers(
        lines.map((l, index) => ({
          index,
          value: marginNumber(
            l.items.map((it) => it.text),
            side,
          ),
        })),
        relaxed,
      );
      if (result.recognized) return { side, result };
    }
    return {
      side: 'left' as const,
      result: {
        lineNos: lines.map(() => null),
        stripToken: lines.map(() => false),
        recognized: false,
      },
    };
  };
  const numbering: { side: 'left' | 'right'; result: PageLineNumbers }[] = perPage.map((lines) =>
    recognize(lines, false),
  );
  const lineNumbered = isLineNumberedDoc(numbering.map((n) => n.result));
  if (lineNumbered) {
    // 줄이 적은 쪽(마지막 쪽 등)은 문서의 줄번호 위치(좌/우)를 따라 느슨하게 다시 인식
    const docSide = numbering.find((n) => n.result.recognized)?.side ?? 'left';
    perPage.forEach((lines, i) => {
      if (!numbering[i]!.result.recognized) numbering[i] = recognize(lines, true, [docSide]);
    });
  }

  const out: ExtractedLine[] = [];
  let section: string | null = null;
  perPage.forEach((lines, pi) => {
    const gaps = paragraphGaps(lines);
    const { side, result } = numbering[pi]!;
    lines.forEach((line, li) => {
      let items = line.items;
      if (lineNumbered && result.stripToken[li]) {
        items = side === 'left' ? items.slice(1) : items.slice(0, -1);
      }
      const text = joinItems(items, line.height);
      if (!text) return;
      const kind = classifyLine(text, allowsTitleCaseHeadings(section));
      if (kind === 'heading') section = text;
      out.push({
        id: out.length,
        page: pi + 1,
        indexInPage: li,
        lineNo: lineNumbered ? (result.lineNos[li] ?? null) : null,
        text,
        kind,
        section: kind === 'heading' ? text : section,
        gapBefore: gaps[li] ?? false,
        box: line.box,
      });
    });
  });

  return { source: 'pdf', pageCount: raw.length, pages, lines: out, lineNumbered };
}

/** Word 원고: 문단 단위. 쪽·좌표 개념이 없다 */
export function assembleDocx(rawText: string): Omit<ExtractedDoc, 'elapsedMs'> {
  const out: ExtractedLine[] = [];
  let section: string | null = null;
  let blankBefore = false;
  for (const para of rawText.split(/\r?\n/)) {
    const text = para.replace(/\s+/g, ' ').trim();
    if (!text) {
      blankBefore = true;
      continue;
    }
    const kind = classifyLine(text, allowsTitleCaseHeadings(section));
    if (kind === 'heading') section = text;
    out.push({
      id: out.length,
      page: null,
      indexInPage: out.length,
      lineNo: null,
      text,
      kind,
      section,
      gapBefore: blankBefore && out.length > 0,
      box: null,
    });
    blankBefore = false;
  }
  return { source: 'docx', pageCount: null, pages: [], lines: out, lineNumbered: false };
}

/**
 * 심사의견 원문 텍스트. 지적사항(Comment)의 span 은 이 문자열 기준이다.
 * 문단 간격은 빈 줄로, 쪽 경계는 줄바꿈 하나로 표현한다(쪽이 바뀌었다고 지적사항이 끊기지 않도록).
 */
export function toSourceText(doc: Pick<ExtractedDoc, 'lines'>): string {
  return doc.lines.map((l, i) => (i > 0 && l.gapBefore ? '\n' : '') + l.text).join('\n');
}
