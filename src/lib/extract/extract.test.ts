import { describe, expect, it } from 'vitest';
import { groupIntoLines, joinItems, paragraphGaps, type TextItemLite } from './layout';
import { marginNumber, recognizePageLineNumbers } from './lineNumbers';
import { allowsTitleCaseHeadings, captionLabel, classifyLine } from './structure';
import { assembleDocx, assemblePdf, isSlanted, toSourceText } from './assemble';

const item = (str: string, x: number, y: number, width = str.length * 5, h = 10): TextItemLite => ({
  str,
  transform: [h, 0, 0, h, x, y],
  width,
  height: h,
});

describe('groupIntoLines', () => {
  it('같은 기준선 조각을 한 줄로, 위에서 아래 순서로 묶는다', () => {
    const lines = groupIntoLines([
      item('world', 110, 700),
      item('second', 72, 686),
      item('Hello', 72, 700),
      item('sup', 140, 703, 10, 6), // 위첨자
    ]);
    expect(lines).toHaveLength(2);
    expect(lines[0]!.items.map((i) => i.text)).toEqual(['Hello', 'world', 'sup']);
    expect(lines[1]!.items.map((i) => i.text)).toEqual(['second']);
  });

  it('공백만 있는 조각은 버린다', () => {
    expect(groupIntoLines([item('  ', 72, 700)])).toHaveLength(0);
  });
});

describe('joinItems', () => {
  it('떨어진 조각 사이에 공백을 넣고, 붙은 조각은 그대로 잇는다', () => {
    expect(
      joinItems(
        [
          { text: 'sample', x: 0, width: 30 },
          { text: 'size', x: 33, width: 20 },
          { text: '.', x: 53, width: 2 },
        ],
        10,
      ),
    ).toBe('sample size.');
  });
});

describe('paragraphGaps', () => {
  it('보통 줄 간격의 1.6배를 넘으면 문단 경계', () => {
    const lines = groupIntoLines([
      item('a', 72, 700),
      item('b', 72, 686),
      item('c', 72, 672),
      item('d', 72, 644),
      item('e', 72, 630),
    ]);
    expect(paragraphGaps(lines)).toEqual([false, false, false, true, false]);
  });

  it('한 줄짜리 문단이 대부분이어도 문단 간격을 잡는다 (심사의견 형태)', () => {
    const lines = groupIntoLines([
      item('Reviewer 2', 72, 740),
      item('Comment 1: ...', 72, 712),
      item('Comment 2: ...', 72, 684),
      item('(Section 2.3).', 72, 670),
      item('Comment 3: ...', 72, 642),
    ]);
    expect(paragraphGaps(lines)).toEqual([false, true, true, false, true]);
  });
});

describe('줄번호 인식', () => {
  it('매 줄 줄번호', () => {
    const r = recognizePageLineNumbers([
      { index: 0, value: null }, // 머리말
      { index: 1, value: 101 },
      { index: 2, value: 102 },
      { index: 3, value: 103 },
      { index: 4, value: 104 },
    ]);
    expect(r.recognized).toBe(true);
    expect(r.lineNos).toEqual([null, 101, 102, 103, 104]);
    expect(r.stripToken).toEqual([false, true, true, true, true]);
  });

  it('5줄마다 찍힌 줄번호는 사이를 보간한다', () => {
    const cands = Array.from({ length: 16 }, (_, i) => ({
      index: i,
      value: (i + 1) % 5 === 0 ? i + 1 : null,
    }));
    const r = recognizePageLineNumbers(cands);
    expect(r.recognized).toBe(true);
    expect(r.lineNos[4]).toBe(5);
    expect(r.lineNos[7]).toBe(8);
    expect(r.lineNos[14]).toBe(15);
  });

  it('본문 속 숫자(표 값 등)는 줄번호로 오인하지 않는다', () => {
    const r = recognizePageLineNumbers([
      { index: 0, value: 12 },
      { index: 1, value: null },
      { index: 2, value: 7 },
      { index: 3, value: 30 },
      { index: 4, value: 2 },
    ]);
    expect(r.recognized).toBe(false);
  });

  it('줄이 적은 쪽은 기본 인식에서 빠지지만 relaxed 로는 인식된다', () => {
    const short = [
      { index: 0, value: 41 },
      { index: 1, value: 42 },
    ];
    expect(recognizePageLineNumbers(short).recognized).toBe(false);
    expect(recognizePageLineNumbers(short, true).lineNos).toEqual([41, 42]);
    // relaxed 라도 일관되지 않으면 거부
    expect(recognizePageLineNumbers([...short, { index: 2, value: 7 }], true).recognized).toBe(
      false,
    );
  });

  it('여백 숫자 후보는 별도 조각이어야 한다', () => {
    expect(marginNumber(['12', 'Participants were'], 'left')).toBe(12);
    expect(marginNumber(['12 participants were'], 'left')).toBeNull();
    expect(marginNumber(['n =', '12'], 'right')).toBe(12);
  });
});

describe('줄 종류', () => {
  it.each([
    ['Table 2. Baseline characteristics', 'caption'],
    ['Fig. 3 Heart rate response', 'caption'],
    ['Figure S1 Flow diagram', 'caption'],
    ['2.1 Participants', 'heading'],
    ['2.1. Statistical analysis', 'heading'],
    ['METHODS', 'heading'],
    ['Discussion', 'heading'],
    ['12 participants were excluded because of injury.', 'body'],
    ['The sample size was calculated a priori.', 'body'],
    // 번호 없는 Title Case 소제목
    ['Study Design', 'heading'],
    ['Statistical Analysis', 'heading'],
    ['Blood Sample Collection and Analysis', 'heading'],
    ['Body-Composition Assessment', 'heading'],
    ['Strengths and Limitations:', 'heading'],
    // 표 칸·단어 하나·본문 줄은 제목이 아니다
    ['Red blood cell count', 'body'],
    ['Age (years) 19.85 ± 2.16', 'body'],
    ['Taekwondo', 'body'],
    ['Model/module and included or', 'body'],
    ['were Measured Before Training.', 'body'],
  ])('%s → %s', (text, kind) => {
    expect(classifyLine(text)).toBe(kind);
  });

  it('참고문헌 절에서는 Title Case 줄을 제목으로 보지 않는다', () => {
    expect(allowsTitleCaseHeadings('References')).toBe(false);
    expect(allowsTitleCaseHeadings('7. References')).toBe(false);
    expect(allowsTitleCaseHeadings('Methods')).toBe(true);
    expect(classifyLine('Journal of Sports Sciences', false)).toBe('body');
  });

  it('캡션 라벨 정규화', () => {
    expect(captionLabel('Tab. 2 Results')).toBe('Table 2');
    expect(captionLabel('Fig.3a Something')).toBe('Figure 3A');
    expect(captionLabel('Results')).toBeNull();
  });
});

describe('assemblePdf', () => {
  const page = (texts: [string, number, number][]) => ({
    items: texts.map(([s, x, y]) => item(s, x, y)),
    width: 612,
    height: 792,
  });

  it('줄번호를 본문에서 떼고, 절·캡션·문단 간격을 붙인다', () => {
    const doc = assemblePdf([
      page([
        ['1', 40, 700],
        ['2 Methods', 72, 700],
        ['2', 40, 686],
        ['2.1 Participants', 72, 686],
        ['3', 40, 672],
        ['Forty adults took part.', 72, 672],
        ['4', 40, 644],
        ['Table 1. Characteristics', 72, 644],
      ]),
    ]);
    expect(doc.lineNumbered).toBe(true);
    expect(doc.lines.map((l) => [l.lineNo, l.text, l.kind, l.section, l.gapBefore])).toEqual([
      [1, '2 Methods', 'heading', '2 Methods', false],
      [2, '2.1 Participants', 'heading', '2.1 Participants', false],
      [3, 'Forty adults took part.', 'body', '2.1 Participants', false],
      [4, 'Table 1. Characteristics', 'caption', '2.1 Participants', true],
    ]);
  });

  it('텍스트가 거의 없는 쪽은 스캔본 의심으로 표시', () => {
    const doc = assemblePdf([page([['Enough text on this page to count.', 72, 700]]), page([])]);
    expect(doc.pages.map((p) => p.noText)).toEqual([false, true]);
  });

  it('비스듬한 워터마크("In review")는 본문 줄에 붙지 않는다', () => {
    // 약 16° 기운 90pt 글자 — 심사용 PDF 의 대각선 워터마크 형식
    const watermark = {
      str: 'In review',
      transform: [86.5, 24.8, -24.8, 86.5, 300, 700],
      width: 338,
      height: 90,
    };
    const p = page([['The design precludes causal inference.', 72, 700]]);
    const doc = assemblePdf([{ ...p, items: [...p.items, watermark] }]);
    expect(doc.lines.map((l) => l.text)).toEqual(['The design precludes causal inference.']);
  });

  it('기울기 판별: 0·90·180°는 유지, 비스듬한 각도만 워터마크', () => {
    expect(isSlanted([10, 0, 0, 10, 0, 0])).toBe(false);
    expect(isSlanted([0, 10, -10, 0, 0, 0])).toBe(false);
    expect(isSlanted([-10, 0, 0, -10, 0, 0])).toBe(false);
    expect(isSlanted([86.5, 24.8, -24.8, 86.5, 0, 0])).toBe(true);
    expect(isSlanted([7, 7, -7, 7, 0, 0])).toBe(true);
  });
});

describe('assembleDocx', () => {
  it('문단 단위, 빈 문단은 간격으로', () => {
    const doc = assembleDocx('Introduction\n\nFirst para.\nSecond para.\n\n\nMethods\nThird.');
    expect(doc.lines.map((l) => [l.text, l.kind, l.gapBefore, l.page])).toEqual([
      ['Introduction', 'heading', false, null],
      ['First para.', 'body', true, null],
      ['Second para.', 'body', false, null],
      ['Methods', 'heading', true, null],
      ['Third.', 'body', false, null],
    ]);
    expect(doc.lines[2]!.section).toBe('Introduction');
  });
});

describe('toSourceText', () => {
  it('문단 간격은 빈 줄로 표현', () => {
    const doc = assembleDocx('1. First comment\ncontinues here\n\n2. Second comment');
    expect(toSourceText(doc)).toBe('1. First comment\ncontinues here\n\n2. Second comment');
  });
});
