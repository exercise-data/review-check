import { describe, expect, it } from 'vitest';
import type { ExtractedDoc } from './types';
import mammoth from 'mammoth';
import { assembleDocx, toSourceText } from './assemble';
import { extractPdfInNode } from '../../test-utils/pdfNode';
import {
  sampleManuscriptDocx,
  sampleManuscriptPdf,
  sampleReviewPdf,
} from '../../test-utils/sampleDocs';
import { splitReviewText } from '../split/splitComments';
import { extractLocationRefs } from '../split/locationRefs';
import { locate } from '../locate/locationRef';

/**
 * 추출 회귀 테스트 — `npm run samples` 와 같은 합성 원고(30쪽 줄번호 PDF, Word)·심사의견 3건을
 * 실제 PDF.js·mammoth 로 추출해 핵심 결과를 고정한다. 추출·분리 규칙을 고친 뒤 결과가 달라지면
 * 이 테스트가 알려 준다(의도한 변화면 `npx vitest run -u` 로 스냅샷 갱신 후 차이를 검토).
 */

function summarize(doc: Pick<ExtractedDoc, 'lines' | 'pageCount' | 'lineNumbered' | 'pages'>) {
  const kinds = { body: 0, heading: 0, caption: 0 };
  for (const l of doc.lines) kinds[l.kind] += 1;
  const lineNos = doc.lines.map((l) => l.lineNo).filter((n): n is number => n !== null);
  return {
    pageCount: doc.pageCount,
    noTextPages: doc.pages.filter((p) => p.noText).map((p) => p.page),
    lineNumbered: doc.lineNumbered,
    lines: doc.lines.length,
    kinds,
    firstLineNo: lineNos[0] ?? null,
    lastLineNo: lineNos.at(-1) ?? null,
    headings: [...new Set(doc.lines.filter((l) => l.kind === 'heading').map((l) => l.text))],
    captions: doc.lines.filter((l) => l.kind === 'caption').map((l) => l.text),
  };
}

describe('합성 원고 PDF (30쪽, 줄번호)', async () => {
  const sample = sampleManuscriptPdf();
  const doc = await extractPdfInNode(sample.bytes);

  it('쪽·줄번호·절·캡션 요약', () => {
    expect(doc.pageCount).toBe(30);
    expect(doc.lineNumbered).toBe(true);
    expect(summarize(doc)).toMatchSnapshot();
  });

  it('줄번호가 빠짐없이 1부터 이어진다', () => {
    const nos = doc.lines.map((l) => l.lineNo).filter((n): n is number => n !== null);
    expect(nos[0]).toBe(1);
    expect(nos.at(-1)).toBe(sample.lastLineNo);
    expect(nos.every((n, i) => i === 0 || n === nos[i - 1]! + 1)).toBe(true);
  });

  it('위치 표기가 같은 곳으로 해석된다', () => {
    const at = (ref: string) => {
      const r = locate(ref, doc);
      if (!r.ok) return r.reason;
      const l = doc.lines[r.anchor]!;
      return `${l.page}쪽 ${l.lineNo}행 ${l.kind}: ${l.text.slice(0, 50)}`;
    };
    expect({
      'Line 245': at('Line 245'),
      'lines 120-125': at('lines 120-125'),
      'Table 1': at('Table 1'),
      'Figure 1': at('Figure 1'),
      'Section 2.3': at('Section 2.3'),
      'p. 6': at('p. 6'),
    }).toMatchSnapshot();
  });
});

describe('합성 원고 Word', async () => {
  // 브라우저 경로(docx.ts)는 { arrayBuffer } 로 읽는다 — Node 의 mammoth 는 { buffer } 를 받으므로 여기서만 다르다
  const { value } = await mammoth.extractRawText({
    buffer: Buffer.from(await sampleManuscriptDocx()),
  });
  const doc = assembleDocx(value);

  it('문단·절·캡션 요약 — PDF 와 같은 절 제목·캡션을 인식', async () => {
    const pdfDoc = await extractPdfInNode(sampleManuscriptPdf().bytes);
    const s = summarize(doc);
    expect(s.pageCount).toBeNull();
    expect(s.lineNumbered).toBe(false);
    expect(s.headings).toEqual(summarize(pdfDoc).headings);
    expect(s.captions).toEqual(summarize(pdfDoc).captions);
    expect(s).toMatchSnapshot();
  });
});

describe('합성 심사의견 3건 → 자동 분리', () => {
  it.each([0, 1, 2] as const)('심사자 %i', async (i) => {
    const doc = await extractPdfInNode(sampleReviewPdf(i));
    const src = toSourceText(doc);
    const r = splitReviewText(src);
    const comments = r.spans.map((s) => {
      const text = src.slice(s.start, s.end);
      return { text: text.replace(/\s+/g, ' '), refs: extractLocationRefs(text) };
    });
    expect({ mode: r.mode, comments }).toMatchSnapshot();
  });
});
