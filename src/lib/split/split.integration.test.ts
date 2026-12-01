import { describe, expect, it } from 'vitest';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { TextItem } from 'pdfjs-dist/types/src/display/api';
import { assemblePdf, toSourceText, type RawPdfPage } from '../extract/assemble';
import { layoutLines, makePdf } from '../../test-utils/minipdf';
import { splitReviewText } from './splitComments';

/** 심사의견 PDF → PDF.js 추출 → sourceText → 자동 분리 (샘플 생성기와 같은 형식) */
async function splitPdf(lines: string[]) {
  const task = getDocument({
    data: makePdf([{ texts: layoutLines(lines, { top: 740, step: 14 }) }]),
    verbosity: 0,
  });
  const pdf = await task.promise;
  const raw: RawPdfPage[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const vp = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    raw.push({
      items: content.items
        .filter((it): it is TextItem => 'str' in it)
        .map((it) => ({
          str: it.str,
          transform: it.transform,
          width: it.width,
          height: it.height,
        })),
      width: vp.width,
      height: vp.height,
    });
  }
  await task.destroy();
  const src = toSourceText(assemblePdf(raw));
  return splitReviewText(src).spans.map((s) => src.slice(s.start, s.end));
}

describe('실제 PDF.js 추출 결과로 자동 분리', () => {
  it('번호 형식 — 머리말 제외, 두 줄 지적사항 유지', async () => {
    const out = await splitPdf([
      'Reviewer 1',
      'Manuscript ID: SAMPLE-2026-001',
      'Comments to the Authors',
      '',
      '1. The sample size is not reported in the Methods.',
      '',
      '2. Line 245: the statistical analysis section does not specify which test',
      'was used for the main comparison.',
      '',
      '3. Table 1 reports values that do not match the text (p. 6).',
    ]);
    expect(out).toHaveLength(3);
    expect(out[0]).toMatch(/^1\. The sample/);
    expect(out[1]).toMatch(/^2\. Line 245.*\nwas used for the main comparison\.$/s);
  });

  it('"Comment N:" 형식', async () => {
    const out = await splitPdf([
      'Reviewer 2',
      '',
      'Comment 1: The ANOVA is appropriate.',
      '',
      'Comment 2: Post hoc tests are not described',
      '(Section 2.3).',
      '',
      'Comment 3: Figure 1 lacks error bars.',
    ]);
    expect(out.map((t) => t.slice(0, 9))).toEqual(['Comment 1', 'Comment 2', 'Comment 3']);
  });

  it('글머리표 형식', async () => {
    const out = await splitPdf([
      'Reviewer #3',
      '',
      '- The statistical approach is inappropriate.',
      '',
      '- p. 3, lines 120-125: inclusion criteria are vague.',
      '',
      '- Blood lactate measurements are not described.',
    ]);
    expect(out).toHaveLength(3);
    expect(out[1]).toMatch(/^- p\. 3, lines 120-125/);
  });
});
