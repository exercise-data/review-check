import { describe, expect, it } from 'vitest';
import { Document, Packer, Paragraph, TextRun } from 'docx';
import { docxElementText, docxRawText } from './docx';
import { assembleDocx, toSourceText } from './assemble';
import { splitReviewText } from '../split/splitComments';

/**
 * 실제 심사의견 Word 에서 본 형식: 문서 전체가 문단 하나이고 항목을 줄바꿈(Shift+Enter, w:br)으로 나눈다.
 * 줄바꿈 1개 = 줄, 줄바꿈 2개(빈 줄) = 문단 간격. 내용은 형식만 본뜬 합성 텍스트.
 */
async function singleParagraphDocx(segments: string[]): Promise<Uint8Array> {
  const runs = segments.map((text, i) => new TextRun({ text, break: i === 0 ? 0 : 1 }));
  const doc = new Document({ sections: [{ children: [new Paragraph({ children: runs })] }] });
  return new Uint8Array(await Packer.toBuffer(doc));
}

async function reviewFromDocx(segments: string[]) {
  const doc = assembleDocx(await docxRawText({ buffer: await singleParagraphDocx(segments) }));
  const source = toSourceText(doc);
  return { doc, source, split: splitReviewText(source) };
}

describe('docxElementText', () => {
  it('문단 끝은 빈 줄, 줄바꿈은 \\n, 탭은 \\t', () => {
    const text = docxElementText({
      type: 'document',
      children: [
        {
          type: 'paragraph',
          children: [
            { type: 'run', children: [{ type: 'text', value: 'A' }, { type: 'break' }] },
            { type: 'run', children: [{ type: 'tab' }, { type: 'text', value: 'B' }] },
          ],
        },
        {
          type: 'paragraph',
          children: [{ type: 'run', children: [{ type: 'text', value: 'C' }] }],
        },
      ],
    });
    expect(text).toBe('A\n\tB\n\nC\n\n');
  });
});

describe('줄바꿈으로만 나눈 Word 심사의견', () => {
  it('번호 항목이 줄바꿈 1개로 이어져도 항목별로 나뉜다', async () => {
    const { doc, split } = await reviewFromDocx([
      '1. The title does not describe the sample.',
      '2. The novelty of the findings is unclear.',
      '3. Repeated measures need a clearer variance structure.',
    ]);
    expect(doc.lines).toHaveLength(3);
    expect(split.spans).toHaveLength(3);
  });

  it('번호 없이 빈 줄(줄바꿈 2개)로 나눈 문단이 각각 지적사항이 된다', async () => {
    const { doc, split } = await reviewFromDocx([
      'Please clarify the random-effects structure used in the model.',
      '',
      'The authors should report how missing observations were handled.',
      '',
      'Relative power outcomes may be coupled with body mass.',
    ]);
    expect(doc.lines.map((l) => l.gapBefore)).toEqual([false, true, true]);
    expect(split.spans).toHaveLength(3);
  });
});
