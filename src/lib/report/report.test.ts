import { describe, expect, it } from 'vitest';
import { Packer } from 'docx';
import mammoth from 'mammoth';
import type { CaseFile } from '../../types/case';
import {
  createCase,
  setNoteTranslation,
  setReportDraft,
  setReviewFile,
  updateFinding,
} from '../../state/caseModel';
import { autoSplitReview } from '../../state/commentEdits';
import { buildReport, checkGate, draftText } from './reportModel';
import { buildReportDocx } from './reportDocx';
import { itemPlainText, reportPlainText } from './reportText';

const T0 = '2026-12-01T00:00:00.000Z';
const T1 = '2026-12-01T00:01:00.000Z';
const SRC =
  'Reviewer 1\n\n1. Sample size missing.\n\n2. Test not named.\n\n3. Novelty is limited.\n\n4. Lactate not described.';

function setup(): CaseFile {
  let c = createCase({ manuscriptNo: 'M-7', title: 'Heart rate study' }, T0);
  c = setReviewFile(c, 1, { fileName: 'r1.pdf', pageCount: 1, sourceText: SRC }, T0);
  c = autoSplitReview(c, c.reviews[0]!.id, T0);
  const [f1, f2, f3, f4] = c.findings;
  c = updateFinding(
    c,
    f1!.id,
    {
      verdict: 'exact_match',
      reviewed: true,
      evidence: [{ id: 'e1', quote: 'Twenty men', location: { page: 3, line: 120 } }],
      editorNote: 'Sample size is indeed missing.',
    },
    T1,
  );
  c = updateFinding(c, f2!.id, { verdict: 'partial_match', reviewed: true }, T1); // 근거·의견 누락
  c = updateFinding(c, f3!.id, { verdict: 'not_applicable', reviewed: true }, T1);
  c = updateFinding(
    c,
    f4!.id,
    {
      verdict: 'mismatch',
      noEvidenceInManuscript: true,
      searchTerms: ['lactate'],
      editorNote: 'Lactate is described in 2.4.',
    },
    T1,
  ); // 검토 완료 아님 → 리포트 제외
  return c;
}

describe('buildReport', () => {
  it('검토 완료 판정만 넣고 판정별로 나눈다', () => {
    const m = buildReport(setup(), 'en', '2026-12-01');
    expect(m.includedCount).toBe(3);
    expect(m.totalComments).toBe(4);
    expect(m.matched.map((i) => i.label)).toEqual(['1-1']);
    expect(m.mismatched.map((i) => i.label)).toEqual(['1-2']);
    expect(m.notApplicable.map((i) => i.label)).toEqual(['1-3']);
    expect(m.counts).toEqual({ exact_match: 1, partial_match: 1, mismatch: 0, not_applicable: 1 });
    expect(m.matched[0]!.evidence[0]!.location).toBe('p. 3, line 120');
  });

  it('국문 위치 표기', () => {
    const m = buildReport(setup(), 'ko', '2026-12-01');
    expect(m.matched[0]!.evidence[0]!.location).toBe('3쪽, 120행');
  });

  it("'다름' + 원고 내 해당 내용 없음은 검색어를 근거로 싣는다", () => {
    let c = setup();
    c = updateFinding(c, c.findings[3]!.id, { reviewed: true }, T1);
    const it4 = buildReport(c, 'ko', 'x').mismatched.find((i) => i.label === '1-4')!;
    expect(it4.noEvidenceTerms).toEqual(['lactate']);
  });
});

describe('checkGate', () => {
  it('근거·의견이 빈 부분·다름과 리포트에서 빠지는 항목을 찾는다', () => {
    const g = checkGate(setup());
    expect(g.missing).toEqual([
      {
        commentId: expect.any(String),
        label: '1-2',
        verdict: 'partial_match',
        missing: ['evidence', 'note'],
        included: true,
      },
    ]);
    expect(g.excluded.map((e) => e.label)).toEqual(['1-4']);
  });
});

describe('draftText', () => {
  it('판정 수와 항목별 편집위원 의견을 조합하고, 빈 의견은 채우라고 표시한다', () => {
    const ko = draftText(buildReport(setup(), 'ko', 'x'));
    expect(ko).toContain('정확히 일치 1건, 부분만 일치 1건, 다름 0건, 판정 대상 아님 1건');
    expect(ko).toContain('- 심사자 1 1-1 (정확히 일치): Sample size is indeed missing.');
    expect(ko).toContain('- 심사자 1 1-2 (부분만 일치): [편집위원 의견을 입력하세요]');
    const en = draftText(buildReport(setup(), 'en', 'x'));
    expect(en).toContain('1 exact match, 1 partial match, 0 mismatch, and 1 not applicable');
  });
});

describe('영문 리포트 — 한국어 의견의 영어 문안', () => {
  const KO = '원고 2.1절에 표본 수가 없다.';
  const withKoreanNote = () => {
    const c = setup();
    return updateFinding(c, c.findings[0]!.id, { editorNote: KO }, T1);
  };

  it('영어 문안이 없으면 한국어 의견을 그대로 두고 미번역으로 표시', () => {
    const m = buildReport(withKoreanNote(), 'en', 'x');
    expect(m.matched[0]).toMatchObject({ note: KO, noteTranslation: 'missing', noteSource: KO });
    expect(m.untranslated).toEqual(['1-1']);
  });

  it('지금 의견으로 만든 영어 문안이 있으면 영문 리포트·초안에 그것을 쓴다', () => {
    let c = withKoreanNote();
    const id = c.findings[0]!.id;
    c = setNoteTranslation(
      c,
      id,
      { source: KO, text: 'Sample size is missing in 2.1.', machine: true, updatedAt: T1 },
      T1,
    );
    const m = buildReport(c, 'en', 'x');
    expect(m.matched[0]).toMatchObject({
      note: 'Sample size is missing in 2.1.',
      noteTranslation: 'translated',
    });
    expect(m.untranslated).toEqual([]);
    expect(draftText(m)).toContain('1-1 (Exact match): Sample size is missing in 2.1.');
    // 국문 리포트는 원래 의견
    expect(buildReport(c, 'ko', 'x').matched[0]!.note).toBe(KO);
  });

  it('영어 문안을 만든 뒤 의견이 바뀌면 낡은 문안으로 보고 한국어 의견 + 경고', () => {
    let c = withKoreanNote();
    const id = c.findings[0]!.id;
    c = setNoteTranslation(c, id, { source: KO, text: 'old', machine: false, updatedAt: T1 }, T1);
    c = updateFinding(c, id, { editorNote: '표본 수가 2.1절에 없다(수정).' }, T1);
    const m = buildReport(c, 'en', 'x');
    expect(m.matched[0]!.noteTranslation).toBe('stale');
    expect(m.matched[0]!.note).toBe('표본 수가 2.1절에 없다(수정).');
    expect(m.untranslated).toEqual(['1-1']);
  });

  it('처음부터 영어로 쓴 의견은 변환 대상이 아니다', () => {
    const m = buildReport(setup(), 'en', 'x');
    expect(m.matched[0]!.noteTranslation).toBeNull();
    expect(m.untranslated).toEqual([]);
  });

  it('setNoteTranslation 은 저장·삭제하고, 지울 것이 없으면 그대로', () => {
    const c0 = withKoreanNote();
    const id = c0.findings[0]!.id;
    const t = { source: KO, text: 'x', machine: true, updatedAt: T1 };
    const c1 = setNoteTranslation(c0, id, t, T1);
    expect(c1.noteTranslations?.[id]).toEqual(t);
    const c2 = setNoteTranslation(c1, id, null, T1);
    expect(c2.noteTranslations?.[id]).toBeUndefined();
    expect(setNoteTranslation(c2, id, null, T1)).toBe(c2);
  });
});

describe('복사용 일반 텍스트 (결정서에는 리포트 전체를 받아 골라 쓴다)', () => {
  it('지적사항 한 건: 머리·원문·근거·의견', () => {
    const m = buildReport(setup(), 'ko', '2026-12-01');
    expect(itemPlainText(m, m.matched[0]!)).toBe(
      [
        '심사자 1 1-1 — 정확히 일치',
        '지적사항: 1. Sample size missing.',
        '원고 근거:',
        '- "Twenty men" (3쪽, 120행)',
        '편집위원 의견: Sample size is indeed missing.',
      ].join('\n'),
    );
  });

  it('리포트 전체: 미리보기와 같은 순서로 모든 절과 근거 문안을 담는다', () => {
    const m = buildReport(setup(), 'en', '2026-12-01');
    const t = reportPlainText(m, 'Draft body.');
    const order = [
      'Fact-Consistency Check of Reviewer Comments',
      'Manuscript ID: M-7',
      '[Summary]',
      'Exact match: 1 / Partial match: 1 / Mismatch: 0 / Not applicable (opinion): 1',
      '[Comments consistent with the manuscript]',
      'Reviewer 1 1-1 — Exact match',
      '[Comments only partly consistent or inconsistent with the manuscript]',
      'Reviewer 1 1-2 — Partial match',
      "Editor's note: —",
      '[Comments not checked against the manuscript]',
      "[Basis for the 'Major revision' decision]",
      'Draft body.',
    ];
    let at = -1;
    for (const part of order) {
      const next = t.indexOf(part, at + 1);
      expect(next, part).toBeGreaterThan(at);
      at = next;
    }
  });
});

describe('setReportDraft', () => {
  it('언어별로 저장하고 null 이면 지운다', () => {
    const c0 = setup();
    const d = { text: 't', generatedFrom: 'g', updatedAt: T1 };
    const c1 = setReportDraft(c0, 'ko', d, T1);
    expect(c1.reportDrafts?.ko).toEqual(d);
    const c2 = setReportDraft(c1, 'ko', null, T1);
    expect(c2.reportDrafts?.ko).toBeUndefined();
    expect(setReportDraft(c2, 'en', null, T1)).toBe(c2);
  });
});

describe('Word 리포트', () => {
  it('docx 를 만들고 본문에 판정·근거·문안이 들어간다', async () => {
    const m = buildReport(setup(), 'en', '2026-12-01');
    const doc = await buildReportDocx(m, 'Line one\n- bullet item');
    const buf = await Packer.toBuffer(doc);
    // 만든 Word 파일을 Word 원고 추출기(mammoth)로 다시 읽어 본문을 확인
    const xml = (await mammoth.extractRawText({ buffer: buf })).value;
    expect(xml).toContain('Fact-Consistency Check');
    expect(xml).toContain('Exact match');
    expect(xml).toContain('Twenty men');
    expect(xml).toContain('bullet item');
  });
});
