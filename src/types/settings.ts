import type { ReportLanguage } from './case';

/**
 * 앱 설정 — PRD 미결 사항은 여기서 값으로 다뤄, 코드에 한쪽으로 못 박지 않는다.
 */
export interface AppSettings {
  /**
   * '판정 대상 아님' 범주 사용 여부 (PRD 미결: 채택 여부).
   * F7 기능 정의에 버튼이 포함되어 있어 잠정적으로 켜 두되, 결정되면 이 기본값만 바꾸면 된다.
   */
  enableNotApplicable: boolean;
  /**
   * 리포트 기본 언어 (PRD 미결: 영문 결정서 첨부용 vs 국문 내부 기록용).
   * null 이면 기본값 없음 — 리포트 화면에서 매번 고른다.
   */
  defaultReportLanguage: ReportLanguage | null;
}

export const DEFAULT_SETTINGS: AppSettings = {
  enableNotApplicable: true,
  defaultReportLanguage: null,
};
