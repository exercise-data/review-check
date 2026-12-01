import type { ManuscriptLocation, ReportLanguage, Verdict } from '../../types/case';

/**
 * 리포트 문구 템플릿 2벌(영문·국문). 판정 축은 '사실 부합'임을 문구에서 흐리지 않는다 —
 * 지적의 학술적 타당성 평가가 아니라, 지적이 전제한 원고의 사실이 맞는지에 대한 대조 결과다.
 */
export interface ReportStrings {
  title: string;
  manuscriptNo: string;
  manuscriptTitle: string;
  round: string;
  date: string;
  scope: string;
  verdicts: Record<Verdict, string>;
  summary: string;
  matchedSection: string;
  matchedLead: string;
  mismatchedSection: string;
  mismatchedLead: string;
  naSection: string;
  naLead: string;
  draftSection: string;
  reviewer: (n: number) => string;
  comment: string;
  evidence: string;
  noEvidence: (terms: string) => string;
  note: string;
  none: string;
  location: (loc: ManuscriptLocation) => string;
}

export const REPORT_STRINGS: Record<ReportLanguage, ReportStrings> = {
  en: {
    title: 'Fact-Consistency Check of Reviewer Comments',
    manuscriptNo: 'Manuscript ID',
    manuscriptTitle: 'Title',
    round: 'Round',
    date: 'Date',
    scope:
      'This report checks whether the facts each reviewer comment assumes about the manuscript are consistent with the manuscript itself. It does not assess the scientific merit of the comments. Only items the handling editor marked as reviewed are included.',
    verdicts: {
      exact_match: 'Exact match',
      partial_match: 'Partial match',
      mismatch: 'Mismatch',
      not_applicable: 'Not applicable (opinion)',
    },
    summary: 'Summary',
    matchedSection: 'Comments consistent with the manuscript',
    matchedLead: 'The facts assumed by these comments match the manuscript.',
    mismatchedSection: 'Comments only partly consistent or inconsistent with the manuscript',
    mismatchedLead:
      'The facts assumed by these comments are only partly correct or differ from the manuscript.',
    naSection: 'Comments not checked against the manuscript',
    naLead: 'Evaluative opinions that cannot be verified against the manuscript.',
    draftSection: "Basis for the 'Major revision' decision",
    reviewer: (n) => `Reviewer ${n}`,
    comment: 'Comment',
    evidence: 'Manuscript evidence',
    noEvidence: (terms) =>
      `No corresponding content found in the manuscript (search terms used: ${terms})`,
    note: "Editor's note",
    none: '—',
    location: (loc) => {
      const parts: string[] = [];
      if (loc.page !== null) parts.push(`p. ${loc.page}`);
      if (loc.paragraph !== undefined) parts.push(`para. ${loc.paragraph}`);
      if (loc.line !== undefined) parts.push(`line ${loc.line}`);
      if (loc.section) parts.push(loc.section);
      return parts.join(', ');
    },
  },
  ko: {
    title: '심사의견 사실 부합도 점검 리포트',
    manuscriptNo: '원고번호',
    manuscriptTitle: '제목',
    round: '심사 라운드',
    date: '작성일',
    scope:
      '이 리포트는 각 심사의견이 전제한 원고의 사실이 원고 내용과 부합하는지를 대조한 결과이며, 지적의 학술적 타당성을 평가한 것이 아니다. 편집위원이 검토 완료로 표시한 항목만 포함한다.',
    verdicts: {
      exact_match: '정확히 일치',
      partial_match: '부분만 일치',
      mismatch: '다름',
      not_applicable: '판정 대상 아님',
    },
    summary: '요약',
    matchedSection: '원고 내용과 일치하는 지적사항',
    matchedLead: '지적이 전제한 사실이 원고와 맞는 항목이다.',
    mismatchedSection: '원고 내용과 부분만 일치하거나 다른 지적사항',
    mismatchedLead: '지적이 전제한 사실이 일부만 맞거나 원고와 다른 항목이다.',
    naSection: '판정 대상이 아닌 지적사항',
    naLead: '원고 사실로 확인할 수 없는 평가·의견이다.',
    draftSection: "'수정후 재심사' 판정 근거",
    reviewer: (n) => `심사자 ${n}`,
    comment: '지적사항',
    evidence: '원고 근거',
    noEvidence: (terms) => `원고 내 해당 내용 없음 (사용한 검색어: ${terms})`,
    note: '편집위원 의견',
    none: '—',
    location: (loc) => {
      const parts: string[] = [];
      if (loc.page !== null) parts.push(`${loc.page}쪽`);
      if (loc.paragraph !== undefined) parts.push(`문단 ${loc.paragraph}`);
      if (loc.line !== undefined) parts.push(`${loc.line}행`);
      if (loc.section) parts.push(loc.section);
      return parts.join(', ');
    },
  },
};
