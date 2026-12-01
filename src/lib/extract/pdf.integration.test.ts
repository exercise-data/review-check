import { describe, expect, it } from 'vitest';
// Node 에서는 legacy 빌드를 쓴다 (브라우저 경로 pdf.ts 와 같은 assemblePdf 를 거친다)
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { TextItem } from 'pdfjs-dist/types/src/display/api';
import { assemblePdf, type RawPdfPage } from './assemble';
import { layoutLines, makePdf } from '../../test-utils/minipdf';

async function extractInNode(bytes: Uint8Array) {
  const task = getDocument({ data: bytes, verbosity: 0 });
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
  return assemblePdf(raw);
}

describe('실제 PDF.js 로 추출 (생성한 가짜 원고)', () => {
  it('쪽·줄번호·절·캡션을 인식한다', async () => {
    const bytes = makePdf([
      {
        texts: layoutLines(
          [
            '2 Methods',
            '2.1 Participants',
            'Forty healthy adults (20 men, 20 women) took part.',
            '',
            'Table 1. Participant characteristics',
          ],
          { startLineNo: 1 },
        ),
      },
      {
        texts: layoutLines(['3 Results', 'Heart rate increased (p < 0.05).'], { startLineNo: 6 }),
      },
    ]);
    const doc = await extractInNode(bytes);

    expect(doc.pageCount).toBe(2);
    expect(doc.lineNumbered).toBe(true);
    const byText = (t: string) => doc.lines.find((l) => l.text.startsWith(t));
    expect(byText('Forty healthy')).toMatchObject({
      page: 1,
      lineNo: 3,
      section: '2.1 Participants',
    });
    expect(byText('Table 1.')).toMatchObject({ kind: 'caption', lineNo: 4, gapBefore: true });
    expect(byText('Heart rate')).toMatchObject({ page: 2, lineNo: 7, section: '3 Results' });
  });
});
