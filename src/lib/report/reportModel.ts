import type { CaseFile, ReportLanguage, ReviewerNo, Verdict } from '../../types/case';
import { missingForReport, type MissingItem } from '../../state/reviewRules';
import { REPORT_STRINGS } from './i18n';
import { isKoreanText } from '../translate/translator';

/**
 * 리포트 데이터 — 미리보기·Word·인쇄가 모두 이 모델 하나를 그린다.
 * 판정·근거·의견은 편집위원이 기록한 그대로 옮길 뿐, 새 판단을 덧붙이지 않는다.
 */

export interface ReportItem {
  commentId: string;
  findingId: string;
  /** "1-3" */
  label: string;
  reviewerNo: ReviewerNo;
  commentText: string;
  verdict: Verdict;
  evidence: { quote: string; location: string }[];
  /** "원고 내 해당 내용 없음" + 사용한 검색어 (다름 판정일 때만) */
  noEvidenceTerms: string[] | null;
  note: string;
  /**
   * 영문 리포트에서 의견 문안 상태. translated = 영어 문안 사용, missing = 한국어 의견인데 영어 문안 없음,
   * stale = 영어 문안을 만든 뒤 한국어 의견이 바뀜. 둘 다 리포트에는 한국어 의견이 그대로 들어간다.
   * 국문 리포트이거나 의견이 비었거나 처음부터 영어면 null.
   */
  noteTranslation: 'translated' | 'missing' | 'stale' | null;
  /** 편집위원이 쓴 원래 의견(한국어) */
  noteSource: string;
}

export interface ReportModel {
  lang: ReportLanguage;
  manuscriptNo: string;
  title: string;
  round: number;
  date: string;
  reviewerCount: number;
  totalComments: number;
  /** 리포트에 들어간(검토 완료) 판정 수 */
  includedCount: number;
  counts: Record<Verdict, number>;
  matched: ReportItem[];
  mismatched: ReportItem[];
  notApplicable: ReportItem[];
  /** 영문 리포트인데 영어 문안이 없거나 낡은 의견의 항목 라벨 — 제출 전 경고용 */
  untranslated: string[];
}

const labelOf = (reviewerNo: number, order: number) => `${reviewerNo}-${order + 1}`;

export function buildReport(c: CaseFile, lang: ReportLanguage, date: string): ReportModel {
  const s = REPORT_STRINGS[lang];
  const findingOf = new Map(c.findings.map((f) => [f.commentId, f]));
  const items: ReportItem[] = [];
  for (const cm of c.comments) {
    const f = findingOf.get(cm.id);
    if (!f || !f.reviewed || f.verdict === null) continue;
    const source = f.editorNote.trim();
    const { note, state } = noteFor(c, f.id, source, lang);
    items.push({
      commentId: cm.id,
      findingId: f.id,
      label: labelOf(cm.reviewerNo, cm.order),
      reviewerNo: cm.reviewerNo,
      commentText: cm.text,
      verdict: f.verdict,
      evidence: f.evidence.map((e) => ({ quote: e.quote, location: s.location(e.location) })),
      noEvidenceTerms:
        f.verdict === 'mismatch' && f.noEvidenceInManuscript ? [...f.searchTerms] : null,
      note,
      noteTranslation: state,
      noteSource: source,
    });
  }
  const counts: Record<Verdict, number> = {
    exact_match: 0,
    partial_match: 0,
    mismatch: 0,
    not_applicable: 0,
  };
  for (const it of items) counts[it.verdict] += 1;
  return {
    lang,
    manuscriptNo: c.manuscript.manuscriptNo,
    title: c.manuscript.title,
    round: c.manuscript.round,
    date,
    reviewerCount: new Set(c.comments.map((x) => x.reviewerNo)).size,
    totalComments: c.comments.length,
    includedCount: items.length,
    counts,
    matched: items.filter((i) => i.verdict === 'exact_match'),
    mismatched: items.filter((i) => i.verdict === 'partial_match' || i.verdict === 'mismatch'),
    notApplicable: items.filter((i) => i.verdict === 'not_applicable'),
    untranslated: items
      .filter((i) => i.noteTranslation === 'missing' || i.noteTranslation === 'stale')
      .map((i) => i.label),
  };
}

/** 리포트 언어에 맞는 의견 문안. 영문이면 지금 의견으로 만든 영어 문안이 있을 때만 그것을 쓴다 */
function noteFor(
  c: CaseFile,
  findingId: string,
  source: string,
  lang: ReportLanguage,
): { note: string; state: ReportItem['noteTranslation'] } {
  if (lang !== 'en' || !source || !isKoreanText(source)) return { note: source, state: null };
  const t = c.noteTranslations?.[findingId];
  if (!t || !t.text.trim()) return { note: source, state: 'missing' };
  if (t.source !== source) return { note: source, state: 'stale' };
  return { note: t.text.trim(), state: 'translated' };
}

// ── 리포트 게이트 (PLAN 8절) ─────────────────────────────

export interface GateIssue {
  commentId: string;
  label: string;
  verdict: Verdict;
  missing: MissingItem[];
  /** 검토 완료로 표시되어 리포트에 들어가는 항목인가 */
  included: boolean;
}

export interface GateResult {
  /** '부분만 일치'·'다름'인데 근거나 의견이 빈 항목 (검토 완료 여부와 무관하게 모두) */
  missing: GateIssue[];
  /** 검토 완료가 아니라 리포트에서 빠지는 지적사항 */
  excluded: { commentId: string; label: string; verdict: Verdict | null }[];
}

export function checkGate(c: CaseFile): GateResult {
  const findingOf = new Map(c.findings.map((f) => [f.commentId, f]));
  const missing: GateIssue[] = [];
  const excluded: GateResult['excluded'] = [];
  for (const cm of c.comments) {
    const f = findingOf.get(cm.id);
    const label = labelOf(cm.reviewerNo, cm.order);
    if (!f) continue;
    const m = missingForReport(f);
    if (m.length > 0 && f.verdict) {
      missing.push({
        commentId: cm.id,
        label,
        verdict: f.verdict,
        missing: m,
        included: f.reviewed,
      });
    }
    if (!f.reviewed) excluded.push({ commentId: cm.id, label, verdict: f.verdict });
  }
  return { missing, excluded };
}

// ── '수정후 재심사' 근거 문안 자동 초안 ─────────────────────────────

/**
 * 판정·근거·의견을 조합한 초안. 편집위원이 고쳐 쓰는 출발점이며 새 판단을 만들지 않는다
 * (의견이 비어 있으면 비어 있다고 표시해 채우도록 한다). 저자 결정서에는 리포트 전체를 받아
 * 편집위원이 투고시스템 양식에 맞게 골라 복사·편집한다(PRD 결정 2026-12-02) — 그래서 "답변하지 않아도
 * 됨" 같은 저자 대상 처리 방침은 문안에 넣지 않고, 판정·근거·의견을 중립적으로 빠짐없이 담는다.
 */
export function draftText(m: ReportModel): string {
  const s = REPORT_STRINGS[m.lang];
  const v = s.verdicts;
  const line = (it: ReportItem) => {
    const head = `- ${s.reviewer(it.reviewerNo)} ${it.label} (${v[it.verdict]})`;
    if (m.lang === 'ko') return `${head}: ${it.note || '[편집위원 의견을 입력하세요]'}`;
    return `${head}: ${it.note || "[enter the editor's note]"}`;
  };
  const ok = [...m.matched, ...m.mismatched.filter((i) => i.verdict === 'partial_match')];
  const bad = m.mismatched.filter((i) => i.verdict === 'mismatch');
  const out: string[] = [];

  if (m.lang === 'ko') {
    const naPart = m.counts.not_applicable ? `, 판정 대상 아님 ${m.counts.not_applicable}건` : '';
    out.push(
      `원고 ${m.manuscriptNo}${m.title ? ` 「${m.title}」` : ''} (R${m.round})에 대한 심사자 ${m.reviewerCount}명의 지적사항 ${m.totalComments}건 중, 편집위원이 원고와 대조해 검토를 마친 ${m.includedCount}건의 결과는 정확히 일치 ${m.counts.exact_match}건, 부분만 일치 ${m.counts.partial_match}건, 다름 ${m.counts.mismatch}건${naPart}이다.`,
    );
    if (ok.length)
      out.push('', '원고 내용과 일치하거나 부분적으로 일치하는 지적사항:', ...ok.map(line));
    if (bad.length) out.push('', '전제한 사실이 원고 내용과 다른 지적사항:', ...bad.map(line));
    out.push('', "위 대조 결과를 '수정후 재심사' 판정의 근거로 제시한다.");
  } else {
    const naPart = m.counts.not_applicable
      ? `, and ${m.counts.not_applicable} not applicable (opinion)`
      : '';
    out.push(
      `Of the ${m.totalComments} comments from ${m.reviewerCount} reviewer(s) on manuscript ${m.manuscriptNo}${m.title ? ` "${m.title}"` : ''} (round ${m.round}), the handling editor checked ${m.includedCount} against the manuscript: ${m.counts.exact_match} exact match, ${m.counts.partial_match} partial match, ${m.counts.mismatch} mismatch${naPart}.`,
    );
    if (ok.length)
      out.push(
        '',
        'Comments consistent or partly consistent with the manuscript:',
        ...ok.map(line),
      );
    if (bad.length)
      out.push('', 'Comments whose assumed facts differ from the manuscript:', ...bad.map(line));
    out.push('', "These findings are provided as the basis for the 'Major revision' decision.");
  }
  return out.join('\n');
}
