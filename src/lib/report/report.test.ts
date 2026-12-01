import { describe, expect, it } from 'vitest';
import { Packer } from 'docx';
import mammoth from 'mammoth';
import type { CaseFile } from '../../types/case';
import { createCase, setReportDraft, setReviewFile, updateFinding } from '../../state/caseModel';
import { autoSplitReview } from '../../state/commentEdits';
import { buildReport, checkGate, draftText } from './reportModel';
import { buildReportDocx } from './reportDocx';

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
