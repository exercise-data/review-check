import { describe, expect, it } from 'vitest';
// Node 에서는 legacy 빌드를 쓴다 (브라우저 경로 pdf.ts 와 같은 assemblePdf 를 거친다)
import { extractPdfInNode as extractInNode } from '../../test-utils/pdfNode';
import { layoutLines, makePdf } from '../../test-utils/minipdf';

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
