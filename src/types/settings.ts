import type { ReportLanguage } from './case';

/**
 * 앱 설정 — PRD 미결 사항을 값으로 다뤄 코드에 한쪽으로 못 박지 않는다.
 * 결정된 항목(2026-12-02)은 기본값에 반영했다.
 */
export interface AppSettings {
  /**
   * '판정 대상 아님' 범주 사용 여부 — **채택**(2026-12-02 결정, PRD 미결 체크리스트 반영).
   */
  enableNotApplicable: boolean;
  /**
   * 리포트 기본 언어 — **국문**(2026-12-02 결정). 제출은 영어로 하므로 영문 리포트도 항상 고를 수 있고,
   * 영문을 고르면 한국어 의견을 영어로 변환하는 기능이 함께 나온다. null 이면 매번 고른다.
   */
  defaultReportLanguage: ReportLanguage | null;
}

export const DEFAULT_SETTINGS: AppSettings = {
  enableNotApplicable: true,
  defaultReportLanguage: 'ko',
};
