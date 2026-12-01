import type { ReportLanguage } from '../../types/case';

/**
 * 작업별 화면 편의 설정(이 브라우저에만). 작업 파일 내용이 아니므로 localStorage 에 둔다.
 * 리포트 기본 언어는 PRD 미결이라 '기본값'을 정하지 않고, 이 작업에서 마지막으로 고른 언어만 기억한다.
 */
const langKey = (caseId: string) => `review-check:report-lang:${caseId}`;

export function lastReportLanguage(caseId: string): ReportLanguage | null {
  try {
    const v = localStorage.getItem(langKey(caseId));
    return v === 'en' || v === 'ko' ? v : null;
  } catch {
    return null;
  }
}

export function rememberReportLanguage(caseId: string, lang: ReportLanguage): void {
  try {
    localStorage.setItem(langKey(caseId), lang);
  } catch {
    /* 저장소를 못 쓰면 다음에 다시 고르면 된다 */
  }
}

export function forgetCasePrefs(caseId: string): void {
  try {
    localStorage.removeItem(langKey(caseId));
  } catch {
    /* 무시 */
  }
}
