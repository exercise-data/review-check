import type { ReportItem, ReportModel } from './reportModel';
import { REPORT_STRINGS } from './i18n';

/**
 * 리포트의 일반 텍스트 — 투고시스템마다 제출 양식이 달라 편집위원이 필요한 부분을 복사·편집해
 * 붙여 넣는다(PRD 결정 2026-12-02: 저자 결정서에는 리포트 전체를 받아 골라 쓴다).
 * 미리보기·Word 와 같은 구성·순서. 클립보드 복사는 이 컴퓨터 안의 동작이며 외부로 보내지 않는다.
 */

/** 지적사항 한 건 — 머리(심사자·번호·판정), 지적사항 원문, 원고 근거, 편집위원 의견 */
export function itemPlainText(model: ReportModel, it: ReportItem): string {
  const s = REPORT_STRINGS[model.lang];
  const out = [`${s.reviewer(it.reviewerNo)} ${it.label} — ${s.verdicts[it.verdict]}`];
  out.push(`${s.comment}: ${it.commentText.replace(/\s*\n\s*/g, ' ').trim()}`);
  if (it.evidence.length > 0) {
    out.push(`${s.evidence}:`);
    for (const e of it.evidence) out.push(`- "${e.quote}" (${e.location})`);
  } else if (it.noEvidenceTerms) {
    out.push(`${s.evidence}: ${s.noEvidence(it.noEvidenceTerms.join(', ') || s.none)}`);
  }
  out.push(`${s.note}: ${it.note || s.none}`);
  return out.join('\n');
}

/** 리포트 전체 */
export function reportPlainText(model: ReportModel, draft: string): string {
  const s = REPORT_STRINGS[model.lang];
  const out: string[] = [
    s.title,
    '',
    `${s.manuscriptNo}: ${model.manuscriptNo || s.none}`,
    `${s.manuscriptTitle}: ${model.title || s.none}`,
    `${s.round}: R${model.round}`,
    `${s.date}: ${model.date}`,
    '',
    s.scope,
    '',
    `[${s.summary}]`,
    (['exact_match', 'partial_match', 'mismatch', 'not_applicable'] as const)
      .filter((v) => v !== 'not_applicable' || model.counts[v] > 0)
      .map((v) => `${s.verdicts[v]}: ${model.counts[v]}`)
      .join(' / '),
  ];
  const section = (title: string, lead: string, items: ReportItem[]) => {
    if (items.length === 0) return;
    out.push('', `[${title}]`, lead);
    for (const it of items) out.push('', itemPlainText(model, it));
  };
  section(s.matchedSection, s.matchedLead, model.matched);
  section(s.mismatchedSection, s.mismatchedLead, model.mismatched);
  section(s.naSection, s.naLead, model.notApplicable);
  out.push('', `[${s.draftSection}]`, draft.trim());
  return out.join('\n');
}
