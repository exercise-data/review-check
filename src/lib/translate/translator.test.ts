import { describe, expect, it, vi } from 'vitest';
import { isKoreanText, paragraphsOf, TranslationStore } from './translator';

describe('isKoreanText', () => {
  it('한글 비중으로 한국어 원문을 판별한다', () => {
    expect(isKoreanText('표본 크기가 보고되지 않았다 (p. 3).')).toBe(true);
    expect(isKoreanText('The sample size is not reported (p. 3).')).toBe(false);
    expect(isKoreanText('Table 1의 HRmax 값이 본문과 다르다.')).toBe(true);
    expect(isKoreanText('12, 34')).toBe(false);
  });
});

describe('paragraphsOf', () => {
  it('문단 안의 PDF 줄바꿈은 공백으로, 빈 줄은 문단 경계로', () => {
    expect(paragraphsOf('2. Line 245: used for\nthe\nmain comparison.\n\nMore.')).toEqual([
      '2. Line 245: used for the main comparison.',
      'More.',
    ]);
  });
});

function fakeFactory(availability: string) {
  const translate = vi.fn(async (t: string) => `KO(${t})`);
  const create = vi.fn(async () => ({ translate }));
  return { factory: { availability: vi.fn(async () => availability), create }, translate, create };
}

describe('TranslationStore', () => {
  it('브라우저에 번역 기능이 없으면 unsupported', async () => {
    const s = new TranslationStore(() => undefined);
    await s.check();
    expect(s.getStatus()).toBe('unsupported');
  });

  it('모델 다운로드가 필요하면 사용자가 켤 때까지 기다린다', async () => {
    const f = fakeFactory('downloadable');
    const s = new TranslationStore(() => f.factory);
    await s.check();
    expect(s.getStatus()).toBe('downloadable');
    expect(f.create).not.toHaveBeenCalled();
    await s.enable();
    expect(s.getStatus()).toBe('ready');
  });

  it('이미 있으면 바로 준비되고, 문단별 번역·캐시를 한다', async () => {
    const f = fakeFactory('available');
    const s = new TranslationStore(() => f.factory);
    const seen: string[] = [];
    s.subscribe(() => seen.push(s.getStatus()));
    await s.check();
    expect(seen.at(-1)).toBe('ready');
    const text = 'A\nb.\n\nC.';
    expect(await s.translate(text)).toBe('KO(A b.)\n\nKO(C.)');
    expect(await s.translate(text)).toBe('KO(A b.)\n\nKO(C.)');
    expect(f.translate).toHaveBeenCalledTimes(2); // 두 번째는 캐시
    expect(s.cached(text)).toBe('KO(A b.)\n\nKO(C.)');
  });

  it('지원하지 않는 언어 쌍이면 unavailable', async () => {
    const f = fakeFactory('unavailable');
    const s = new TranslationStore(() => f.factory);
    await s.check();
    expect(s.getStatus()).toBe('unavailable');
  });
});
