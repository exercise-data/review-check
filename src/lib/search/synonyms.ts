/**
 * 검색어 확장용 최소 동의어 사전 (영문 학술 표현). 한 묶음 안의 표현은 서로 바꿔 찾는다.
 * 심사의견과 원고가 같은 사실을 다른 말로 쓰는 경우를 놓치지 않기 위한 것이며,
 * 운영하며 계속 보완한다(PRD 운영 점검 단계).
 */
export const SYNONYM_GROUPS: readonly (readonly string[])[] = [
  ['participants', 'subjects', 'volunteers', 'patients', 'respondents'],
  ['sample size', 'number of participants', 'number of subjects'],
  ['inclusion criteria', 'eligibility criteria', 'selection criteria'],
  ['exclusion criteria', 'excluded'],
  ['male', 'men', 'males'],
  ['female', 'women', 'females'],
  ['age', 'aged', 'years old'],
  ['statistical analysis', 'statistics', 'statistical methods', 'data analysis'],
  ['anova', 'analysis of variance'],
  ['repeated measures', 'repeated-measures', 'within-subject'],
  ['mixed model', 'mixed-effects', 'linear mixed', 'multilevel'],
  ['post hoc', 'post-hoc', 'pairwise comparisons', 'bonferroni', 'tukey'],
  ['normality', 'shapiro-wilk', 'kolmogorov-smirnov', 'normal distribution'],
  ['standard deviation', 'sd'],
  ['standard error', 'sem', 'se'],
  ['confidence interval', 'ci'],
  ['effect size', "cohen's d", 'eta squared', 'partial eta'],
  ['mean', 'average'],
  ['significant', 'significance', 'p-value', 'p value'],
  ['correlation', 'correlated', 'association', 'associated'],
  ['regression', 'regressed'],
  ['error bars', 'error bar', 'whiskers'],
  ['figure', 'fig'],
  ['table', 'tab'],
  ['randomized', 'randomised', 'random allocation', 'randomly assigned'],
  ['control group', 'controls', 'placebo'],
  ['intervention', 'treatment', 'training', 'protocol'],
  ['baseline', 'pre-test', 'pretest'],
  ['follow-up', 'post-test', 'posttest'],
  ['questionnaire', 'survey', 'scale', 'instrument'],
  ['reliability', "cronbach's alpha", 'icc', 'test-retest'],
  ['validity', 'validated', 'validation'],
  ['limitation', 'limitations', 'weakness'],
  ['ethics', 'ethical approval', 'institutional review board', 'irb', 'informed consent'],
  ['heart rate', 'hr'],
  ['maximal', 'maximum', 'max', 'peak'],
  ['oxygen uptake', 'vo2', 'vo2max'],
  ['blood lactate', 'lactate'],
  ['body mass index', 'bmi'],
  ['measurement', 'measured', 'assessed', 'assessment'],
];

const INDEX = (() => {
  const map = new Map<string, readonly string[]>();
  for (const g of SYNONYM_GROUPS) for (const t of g) map.set(t, g);
  return map;
})();

const MAX_PHRASE_WORDS = Math.max(...SYNONYM_GROUPS.flat().map((t) => t.split(' ').length));

export interface QueryUnit {
  /** 사용자가 입력한 표현 */
  text: string;
  /** 동의어 포함 대안 (첫 항목 = text) */
  alternatives: string[];
}

/**
 * 검색어를 단위로 나누고 동의어를 붙인다. 사전에 있는 여러 단어 표현("sample size")은
 * 가장 긴 것부터 한 단위로 묶는다.
 */
export function expandQuery(query: string): QueryUnit[] {
  const words = query
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter(Boolean);
  const units: QueryUnit[] = [];
  let i = 0;
  while (i < words.length) {
    let matched = false;
    for (let n = Math.min(MAX_PHRASE_WORDS, words.length - i); n >= 1; n--) {
      const phrase = words.slice(i, i + n).join(' ');
      const group = INDEX.get(phrase);
      if (group) {
        units.push({ text: phrase, alternatives: [phrase, ...group.filter((t) => t !== phrase)] });
        i += n;
        matched = true;
        break;
      }
    }
    if (!matched) {
      units.push({ text: words[i]!, alternatives: [words[i]!] });
      i++;
    }
  }
  return units;
}
