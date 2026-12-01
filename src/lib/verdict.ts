import { CORE_VERDICTS, type Verdict } from '../types/case';

/**
 * 판정 라벨과 고정 색상 — 화면 전체에서 같은 의미로 쓴다(PLAN 0절).
 * 문구는 '사실 부합' 축을 드러내도록 정의를 함께 둔다(학술적 타당성 판단이 아님).
 */
export const VERDICT_META: Record<
  Verdict,
  { label: string; short: string; definition: string; cssVar: string }
> = {
  exact_match: {
    label: '정확히 일치',
    short: '일치',
    definition: '지적이 전제한 원고 내용과 위치가 모두 원고와 맞음',
    cssVar: '--verdict-exact',
  },
  partial_match: {
    label: '부분만 일치',
    short: '부분',
    definition: '전제 일부만 맞음, 범위가 과장됨, 또는 내용은 맞으나 위치가 다름',
    cssVar: '--verdict-partial',
  },
  mismatch: {
    label: '다름',
    short: '다름',
    definition: '전제가 원고와 상충, 원고에 없는 내용을 언급, 또는 다른 논문 내용으로 보임',
    cssVar: '--verdict-mismatch',
  },
  not_applicable: {
    label: '판정 대상 아님',
    short: '대상 아님',
    definition: '원고 사실로 확인할 수 없는 평가·의견',
    cssVar: '--verdict-na',
  },
};

export function availableVerdicts(enableNotApplicable: boolean): Verdict[] {
  return enableNotApplicable ? [...CORE_VERDICTS, 'not_applicable'] : [...CORE_VERDICTS];
}
