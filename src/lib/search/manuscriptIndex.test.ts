import { describe, expect, it } from 'vitest';
import { assembleDocx } from '../extract/assemble';
import { ManuscriptIndex } from './manuscriptIndex';

const doc = assembleDocx(
  [
    'Methods',
    'The sample size was calculated using G*Power.',
    'Participants (n = 40) were recruited; inclusion crite-',
    'ria were described previously.',
    'Statistical analysis used repeated-measures ANOVA.',
  ].join('\n'),
);

describe('ManuscriptIndex', () => {
  const index = new ManuscriptIndex(doc);

  it('모든 단어를 포함한 줄을 찾는다', () => {
    const hits = index.search('sample size');
    expect(hits.map((h) => h.line.text)).toEqual(['The sample size was calculated using G*Power.']);
  });

  it('앞부분 일치 (statist → Statistical)', () => {
    expect(index.search('statist')[0]?.line.text).toMatch(/^Statistical/);
  });

  it('대소문자·문장부호 무시', () => {
    expect(index.search('ANOVA')).toHaveLength(1);
    expect(index.search('anova.')).toHaveLength(1);
  });

  it('줄 끝 하이픈으로 끊긴 단어도 찾는다', () => {
    expect(index.search('criteria')[0]?.line.text).toMatch(/inclusion crite-$/);
  });

  it('AND 로 없으면 OR 로 다시 찾을 수 있다', () => {
    expect(index.search('sample anova')).toHaveLength(0);
    expect(index.search('sample anova', { all: false })).toHaveLength(2);
  });

  it('빈 검색어는 결과 없음', () => {
    expect(index.search('  ')).toEqual([]);
  });
});
