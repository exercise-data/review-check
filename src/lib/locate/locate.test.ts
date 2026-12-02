import { describe, expect, it } from 'vitest';
import type { ExtractedDoc, ExtractedLine } from '../extract/types';
import { locate, parseLocationRef } from './locationRef';
import { evidenceLineIds, evidenceRanges, formatLocation, makeEvidence } from './evidence';
import { autoLocate, keywordsOf, mentionsTitle } from './autoLocate';
import { ManuscriptIndex } from '../search/manuscriptIndex';
import { expandQuery } from '../search/synonyms';

function line(
  id: number,
  page: number | null,
  lineNo: number | null,
  text: string,
  kind: ExtractedLine['kind'] = 'body',
  section: string | null = null,
): ExtractedLine {
  return { id, page, indexInPage: id, lineNo, text, kind, section, gapBefore: false, box: null };
}

const DOC: Pick<ExtractedDoc, 'lines' | 'source' | 'lineNumbered'> = {
  source: 'pdf',
  lineNumbered: true,
  lines: [
    line(0, 1, 1, '2 Methods', 'heading', '2 Methods'),
    line(1, 1, 2, '2.1 Participants', 'heading', '2.1 Participants'),
    line(2, 1, 3, 'Twenty healthy male participants volunteered.', 'body', '2.1 Participants'),
    line(3, 2, 4, 'Mean age was 24 years (SD 3).', 'body', '2.1 Participants'),
    line(4, 2, 5, '2.3 Statistical analysis', 'heading', '2.3 Statistical analysis'),
    line(
      5,
      2,
      6,
      'A repeated-measures ANOVA was used, as shown in Table 1.',
      'body',
      '2.3 Statistical analysis',
    ),
    line(6, 3, 7, 'Table 1. Participant characteristics', 'caption', '2.3 Statistical analysis'),
    line(7, 3, 8, 'Figure 1 shows heart rate responses.', 'body', '2.3 Statistical analysis'),
    line(8, 3, 9, 'y = a + bx (2)', 'body', '2.3 Statistical analysis'),
  ],
};

describe('parseLocationRef', () => {
  it.each([
    ['p. 5', { kind: 'page', ranges: [{ from: 5, to: 5 }] }],
    ['pp. 5–6', { kind: 'page', ranges: [{ from: 5, to: 6 }] }],
    [
      'lines 120-125, 130',
      {
        kind: 'line',
        ranges: [
          { from: 120, to: 125 },
          { from: 130, to: 130 },
        ],
      },
    ],
    ['lines 120-25', { kind: 'line', ranges: [{ from: 120, to: 125 }] }],
    ['Table S2', { kind: 'table', label: 'S2' }],
    ['Fig. 1B', { kind: 'figure', label: '1' }],
    ['Section 2.3', { kind: 'section', number: '2.3' }],
    ['Eq. (4)', { kind: 'equation', number: 4 }],
  ])('%s', (ref, expected) => {
    expect(parseLocationRef(ref)).toEqual(expected);
  });

  it('모르는 표기는 null', () => {
    expect(parseLocationRef('Appendix A')).toBeNull();
  });
});

describe('locate', () => {
  const ids = (ref: string) => {
    const r = locate(ref, DOC);
    return r.ok ? { anchor: r.anchor, lineIds: r.lineIds } : r.reason;
  };

  it('쪽 → 그 쪽 첫 줄로 이동(하이라이트 없음)', () => {
    expect(ids('p. 2')).toEqual({ anchor: 3, lineIds: [] });
  });
  it('줄번호 범위', () => {
    expect(ids('lines 3-4')).toEqual({ anchor: 2, lineIds: [2, 3] });
  });
  it('표는 본문 언급보다 캡션', () => {
    expect(ids('Table 1')).toEqual({ anchor: 6, lineIds: [6] });
  });
  it('캡션이 없으면 본문 언급', () => {
    expect(ids('Figure 1')).toEqual({ anchor: 7, lineIds: [7] });
  });
  it('Table 1 은 Table 10 과 구분', () => {
    expect(locate('Table 10', DOC).ok).toBe(false);
  });
  it('절 제목과 식 번호', () => {
    expect(ids('Section 2.3')).toEqual({ anchor: 4, lineIds: [4] });
    expect(ids('Eq. (2)')).toEqual({ anchor: 8, lineIds: [8] });
  });
  it('없는 위치·해석 불가 사유를 돌려준다', () => {
    expect(ids('p. 9')).toMatch(/쪽이 없습니다/);
    expect(locate('lines 1-2', { ...DOC, lineNumbered: false }).ok).toBe(false);
    expect(locate('p. 1', { ...DOC, source: 'docx' }).ok).toBe(false);
  });
});

describe('makeEvidence', () => {
  it('첫 줄 기준 위치(쪽·줄·절)와 줄 범위를 담는다', () => {
    const e = makeEvidence(DOC, 3, 2, ' Twenty healthy\n male ')!;
    expect(e.quote).toBe('Twenty healthy male');
    expect(e.location).toEqual({ page: 1, line: 3, section: '2.1 Participants' });
    expect(e.lineRange).toEqual({ first: 2, last: 3 });
    expect(formatLocation(e.location)).toBe('1쪽 · 3행 · 2.1 Participants');
  });
  it('Word 원고는 문단 번호', () => {
    const e = makeEvidence(
      { ...DOC, source: 'docx', lines: [line(0, null, null, 'Hello')] },
      0,
      0,
      'Hello',
    )!;
    expect(formatLocation(e.location)).toBe('문단 1');
  });
  it('빈 구절은 null', () => {
    expect(makeEvidence(DOC, 0, 0, '  ')).toBeNull();
  });
});

describe('동의어 확장 검색', () => {
  it('사전의 여러 단어 표현을 한 단위로 묶는다', () => {
    expect(expandQuery('Sample size of males').map((u) => u.text)).toEqual([
      'sample size',
      'of',
      'males',
    ]);
    expect(expandQuery('males')[0]!.alternatives).toContain('men');
  });

  const index = new ManuscriptIndex(DOC);

  it('동의어로 찾는다 (subjects → participants)', () => {
    const r = index.searchExpanded('subjects');
    expect(r.hits.map((h) => h.line.id)).toEqual(expect.arrayContaining([2]));
    expect(index.searchExpanded('subjects', { synonyms: false }).hits).toHaveLength(0);
  });

  it('여러 단어는 AND, 결과가 없으면 OR 로 다시', () => {
    const and = index.searchExpanded('analysis of variance');
    expect(and.combinedWith).toBe('AND');
    expect(and.hits.map((h) => h.line.id)).toContain(5);
    const or = index.searchExpanded('participants zebra');
    expect(or.combinedWith).toBe('OR');
    expect(or.hits.length).toBeGreaterThan(0);
  });

  it('짧은 약어는 앞부분 일치를 하지 않는다 (sd ≠ sdk…, se ≠ section)', () => {
    const r = index.searchExpanded('se');
    expect(r.hits.map((h) => h.line.id)).not.toContain(4);
  });
});

describe('evidenceLineIds', () => {
  it('저장된 줄 범위가 지금 원고의 구절과 맞으면 그대로 쓴다', () => {
    const e = makeEvidence(DOC, 2, 3, 'Twenty healthy male participants volunteered. Mean age')!;
    expect(evidenceLineIds(DOC, e)).toEqual([2, 3]);
  });

  it('줄 범위가 맞지 않거나 없으면(재추출로 줄 구성이 바뀜) 구절로 새 위치를 찾는다', () => {
    const e = makeEvidence(DOC, 2, 3, 'Twenty healthy male participants volunteered. Mean age')!;
    expect(evidenceLineIds(DOC, { ...e, lineRange: { first: 5, last: 6 } })).toEqual([2, 3]);
    expect(evidenceLineIds(DOC, { ...e, lineRange: { first: 50, last: 51 } })).toEqual([2, 3]);
    expect(evidenceLineIds(DOC, { quote: e.quote })).toEqual([2, 3]);
  });

  it('줄이 하나 끼어들어 ID 가 밀린 원고에서도 구절 위치를 찾는다', () => {
    const shifted = {
      lines: [line(0, 1, null, 'In review'), ...DOC.lines.map((l) => ({ ...l, id: l.id + 1 }))],
    };
    const e = makeEvidence(DOC, 5, 5, 'repeated-measures ANOVA was used')!;
    expect(evidenceLineIds(shifted, e)).toEqual([6]);
  });

  it('구절이 원고에 없거나 너무 짧으면 null', () => {
    expect(evidenceLineIds(DOC, { quote: 'not in this manuscript at all' })).toBeNull();
    expect(evidenceLineIds(DOC, { quote: 'Mean' })).toBeNull();
  });

  it('같은 구절이 여러 곳이면 원래 위치에 가장 가까운 곳', () => {
    const twice = {
      lines: [
        line(0, 1, null, 'The sample size was small.'),
        line(1, 1, null, 'Other text here.'),
        line(2, 2, null, 'Other text here.'),
        line(3, 2, null, 'The sample size was small.'),
      ],
    };
    expect(
      evidenceLineIds(twice, { quote: 'sample size was small', lineRange: { first: 4, last: 4 } }),
    ).toEqual([3]);
    expect(
      evidenceLineIds(twice, { quote: 'sample size was small', lineRange: { first: 9, last: 9 } }),
    ).toEqual([3]);
    expect(evidenceLineIds(twice, { quote: 'sample size was small' })).toEqual([0]);
  });
});

describe('evidenceRanges — 줄 안에서 구절이 차지하는 범위', () => {
  it('줄 중간에서 시작해 다음 줄 중간에서 끝나는 구절', () => {
    // 선택 영역은 줄바꿈을 포함해 들어온다
    const e = makeEvidence(DOC, 2, 3, 'participants volunteered.\nMean age')!;
    const r = evidenceRanges(DOC, e)!;
    const l2 = DOC.lines[2]!.text;
    expect(l2.slice(r.get(2)!.start, r.get(2)!.end)).toBe('participants volunteered.');
    expect(r.get(2)!.end).toBe(l2.length);
    expect(r.get(3)).toEqual({ start: 0, end: 'Mean age'.length });
  });

  it('한 줄 안의 일부', () => {
    const e = makeEvidence(DOC, 5, 5, 'repeated-measures ANOVA')!;
    const r = evidenceRanges(DOC, e)!;
    const t = DOC.lines[5]!.text;
    expect(t.slice(r.get(5)!.start, r.get(5)!.end)).toBe('repeated-measures ANOVA');
  });

  it('줄 범위가 어긋나도 구절로 찾은 위치에서 범위를 계산한다', () => {
    const e = makeEvidence(DOC, 5, 5, 'repeated-measures ANOVA')!;
    const r = evidenceRanges(DOC, { ...e, lineRange: { first: 2, last: 3 } })!;
    expect([...r.keys()]).toEqual([5]);
  });

  it('구절을 못 찾으면 null(뷰어는 표시하지 않음)', () => {
    expect(evidenceRanges(DOC, { quote: 'not in this manuscript at all' })).toBeNull();
  });
});

describe('autoLocate — 카드를 열 때 보여 줄 원고 위치', () => {
  const index = new ManuscriptIndex(DOC);
  const comment = (text: string, locationRefs: string[] = []) => ({ text, locationRefs });

  it('근거가 있으면 근거 위치', () => {
    const e = makeEvidence(DOC, 3, 3, 'Mean age was 24 years')!;
    const r = autoLocate(comment('x', ['Table 1']), { evidence: [e] }, DOC, index);
    expect(r).toMatchObject({ source: 'evidence', anchor: 3 });
  });

  it('근거가 없으면 구체적인 위치 표기(줄·표)를 쪽보다 먼저', () => {
    const r = autoLocate(
      comment('see p. 3 and Table 1', ['p. 3', 'Table 1']),
      undefined,
      DOC,
      index,
    );
    expect(r).toMatchObject({ source: 'ref', anchor: 6, lineIds: [6] });
  });

  it('위치 표기가 없으면 지적사항 단어로 추정', () => {
    const r = autoLocate(
      comment('The authors should explain why a repeated-measures ANOVA was chosen.'),
      undefined,
      DOC,
      index,
    );
    expect(r).toMatchObject({ source: 'guess', anchor: 5 });
    expect(r && r.note).toContain('추정');
  });

  it('첫 문장이 원고 제목을 말하면 원고 첫머리(추정, 칠하지 않음)', () => {
    const r = autoLocate(
      comment(
        '1. The manuscript title does not describe the participants. A repeated-measures ANOVA was used.',
      ),
      undefined,
      DOC,
      index,
    );
    expect(r).toMatchObject({ source: 'guess', anchor: 0, lineIds: [] });
    expect(r && r.note).toContain('추정');
  });

  it.each([
    ['The title does not reflect the design.', true],
    ['Title: consider adding the sample.', true],
    ["The paper's title overstates the findings.", true],
    ['The title of Table 1 is unclear.', false],
    ['A repeated-measures ANOVA was used. As the title suggests, this is a pilot.', false],
    ['Entitled participants were excluded.', false],
  ])('mentionsTitle(%s) → %s', (text, expected) => {
    expect(mentionsTitle(text)).toBe(expected);
  });

  it('찾을 단어가 없으면 null', () => {
    expect(autoLocate(comment('Please clarify this.'), undefined, DOC, index)).toBeNull();
  });

  it('keywordsOf 는 흔한 단어·심사 상투어를 뺀다', () => {
    expect(keywordsOf('The authors should explain the statistical analysis of lactate.')).toEqual([
      'statistical',
      'analysis',
      'lactate',
    ]);
  });
});
