import { describe, expect, it } from 'vitest';
import { detectMarker, splitReviewText, uncoveredSpans } from './splitComments';
import { extractLocationRefs } from './locationRefs';

const texts = (src: string) => splitReviewText(src).spans.map((s) => src.slice(s.start, s.end));

describe('detectMarker', () => {
  it.each([
    ['1. The sample', 'number', 1],
    ['12) Results', 'number', 12],
    ['(3) Figure', 'paren', 3],
    ['[2] Table', 'paren', 2],
    ['Comment 1: The', 'word', 1],
    ['Point #4. The', 'word', 4],
    ['- The study', 'bullet', null],
    ['• The study', 'bullet', null],
  ])('%s → %s', (line, kind, n) => {
    expect(detectMarker(line)).toEqual({ kind, n });
  });

  it.each(['1.5 mg was used', '2019. The', 'Comments to the Authors', 'Reviewer 1', '-5 dB'])(
    '%s 는 표지가 아니다',
    (line) => {
      expect(detectMarker(line)).toBeNull();
    },
  );
});

describe('splitReviewText — 샘플 형식', () => {
  it('번호(1.) — 머리말 제외, 줄바꿈된 지적사항은 하나로', () => {
    const src = [
      'Reviewer 1',
      'Manuscript ID: SAMPLE-2026-001',
      'Comments to the Authors',
      '',
      '1. The sample size is not reported.',
      '',
      '2. Line 245: the statistical analysis section does not specify which test was used for the',
      'main comparison.',
      '',
      '3. Table 1 values do not match the text (p. 6).',
    ].join('\n');
    const r = splitReviewText(src);
    expect(r.mode).toBe('number');
    expect(texts(src)).toEqual([
      '1. The sample size is not reported.',
      '2. Line 245: the statistical analysis section does not specify which test was used for the\nmain comparison.',
      '3. Table 1 values do not match the text (p. 6).',
    ]);
  });

  it('"Comment 1:" 형식', () => {
    const src = 'Reviewer 2\n\nComment 1: A.\n\nComment 2: B is\n(Section 2.3).\n\nComment 3: C.';
    expect(texts(src)).toEqual([
      'Comment 1: A.',
      'Comment 2: B is\n(Section 2.3).',
      'Comment 3: C.',
    ]);
  });

  it('글머리표 형식', () => {
    const src = 'Reviewer #3\n\n- One.\n\n- Two\ncontinued.\n\n- Three.';
    expect(texts(src)).toEqual(['- One.', '- Two\ncontinued.', '- Three.']);
  });
});

describe('splitReviewText — 다양한 형식', () => {
  it('최상위 번호 안의 (a)·글머리표는 나누지 않는다', () => {
    const src = '1. Methods:\n(a) sample size\n(b) test\n2. Results:\n- Table 2\n- Figure 3';
    expect(texts(src)).toEqual([
      '1. Methods:\n(a) sample size\n(b) test',
      '2. Results:\n- Table 2\n- Figure 3',
    ]);
  });

  it('줄바꿈으로 줄 머리에 온 숫자는 번호 순서가 맞지 않으면 무시', () => {
    const src = '1. Results in Table\n7. are inconsistent.\n2. Second point.';
    expect(texts(src)).toEqual(['1. Results in Table\n7. are inconsistent.', '2. Second point.']);
  });

  it('Major/Minor 소제목은 제외하고 번호가 1부터 다시 시작해도 나눈다', () => {
    const src =
      'Major comments\n\n1. A.\n\n2. B.\n\nMinor comments:\n\n1. C.\n\nSincerely,\nReviewer';
    expect(texts(src)).toEqual(['1. A.', '2. B.', '1. C.']);
  });

  it('여러 문단에 걸친 지적사항은 다음 표지까지 이어진다', () => {
    const src = '1. First.\n\nMore about first.\n\n2. Second.';
    expect(texts(src)).toEqual(['1. First.\n\nMore about first.', '2. Second.']);
  });

  it('표지가 없으면 문단 단위로 나누고 머리말 문단은 제외', () => {
    const src =
      'Reviewer 1\n\nThe sample is small.\n\nThe statistics are unclear\nin section 2.\n\nBest regards';
    const r = splitReviewText(src);
    expect(r.mode).toBe('paragraph');
    expect(texts(src)).toEqual([
      'The sample is small.',
      'The statistics are unclear\nin section 2.',
    ]);
  });

  it('문단 첫 줄의 소제목은 지적사항에서 빼고 제외된 원문으로 남긴다', () => {
    const src =
      'General Assessment: Strengths and Limitations\nThe design is appropriate.\nThe sample is small.\n\n' +
      'Evaluation of Methods, Results, and Data Interpretation\nThe model choice is not justified.\n\n' +
      'Concluding Remarks\nThe contribution is meaningful.';
    const r = splitReviewText(src);
    expect(r.mode).toBe('paragraph');
    expect(texts(src)).toEqual([
      'The design is appropriate.\nThe sample is small.',
      'The model choice is not justified.',
      'The contribution is meaningful.',
    ]);
    expect(uncoveredSpans(src, r.spans).map((s) => src.slice(s.start, s.end))).toEqual([
      'General Assessment: Strengths and Limitations',
      'Evaluation of Methods, Results, and Data Interpretation',
      'Concluding Remarks',
    ]);
  });

  it('소제목 한 줄만 있는 문단은 그대로 남지 않는다(내용 없는 문단 제외 규칙 유지)', () => {
    const src = 'Concluding Remarks\n\nThe contribution is meaningful.';
    expect(texts(src)).toEqual(['The contribution is meaningful.']);
  });

  it('빈 원문', () => {
    expect(splitReviewText('').spans).toEqual([]);
    expect(splitReviewText('').mode).toBe('empty');
  });
});

describe('uncoveredSpans', () => {
  it('지적사항이 덮지 않은 원문을 문단 단위로 돌려준다', () => {
    const src = 'Reviewer 1\nID: X\n\nIntro para.\n\n1. A.\n\nMinor\n\n2. B.';
    const spans = splitReviewText(src).spans;
    expect(uncoveredSpans(src, spans).map((s) => src.slice(s.start, s.end))).toEqual([
      'Reviewer 1\nID: X',
      'Intro para.',
      'Minor',
    ]);
  });
});

describe('extractLocationRefs', () => {
  it('쪽·줄·표·그림·절 표기를 원문 순서대로 찾는다', () => {
    expect(
      extractLocationRefs(
        'p. 3, lines 120-125: see Table 1 and Fig. 2B (Section 2.3); also pp. 5–6 and Eq. (4).',
      ),
    ).toEqual(['p. 3', 'lines 120-125', 'Table 1', 'Fig. 2B', 'Section 2.3', 'pp. 5–6', 'Eq. (4)']);
  });

  it('통계 표기·일반 단어는 위치로 보지 않는다', () => {
    expect(extractLocationRefs('p < 0.05 at step 5, the tables and figures, et al. 2019')).toEqual(
      [],
    );
  });

  it('중복은 한 번만', () => {
    expect(extractLocationRefs('Table 1 … table 1 … Line 245 and line 245')).toEqual([
      'Table 1',
      'Line 245',
    ]);
  });
});
