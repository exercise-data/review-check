import { describe, expect, it, vi } from 'vitest';
import { isKoreanText, paragraphsOf, postKoToEn, preKoToEn, TranslationStore } from './translator';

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

describe('한국어→영어 의견 변환 용어 고정 (배포본 시험: 원고 → "plaintiff", 심사자 → "examiner")', () => {
  it('번역 전: 원고·심사자·편집위원을 영어 용어로, 조사는 붙여 둔다', () => {
    expect(preKoToEn('원고가 random intercept만 사용함.')).toBe(
      'manuscript가 random intercept만 사용함.',
    );
    expect(preKoToEn('심사위원이 지적한 원고의 Table 2')).toBe(
      'reviewer이 지적한 manuscript의 Table 2',
    );
    expect(preKoToEn('편집위원 판단: 원고 2.1절')).toBe('editor 판단: manuscript 2.1절');
  });

  it('번역 후: 확실한 자리(문장 첫머리·전치사·접속사 뒤)에만 the 를 보충', () => {
    expect(postKoToEn('Stating that manuscript only uses random intercept.')).toBe(
      'Stating that the manuscript only uses random intercept.',
    );
    expect(postKoToEn('There is no sample number in section 2.1 of manuscript.')).toBe(
      'There is no sample number in section 2.1 of the manuscript.',
    );
    expect(postKoToEn('Manuscript lacks a sample size. Reviewer is right.')).toBe(
      'The manuscript lacks a sample size. The reviewer is right.',
    );
  });

  it('이미 한정사·형용사가 있거나 복수·소유격이면 건드리지 않는다', () => {
    for (const s of [
      'The manuscript states this.',
      'the original manuscript',
      'each reviewer noted',
      'all reviewers agree',
      "the manuscript's title",
      'Table 2 in this manuscript',
    ]) {
      expect(postKoToEn(s)).toBe(s);
    }
  });

  it('번역 저장소는 문단마다 전·후 처리를 거친다', async () => {
    const translate = vi.fn(async (t: string) =>
      t.startsWith('manuscript') ? 'Stating that manuscript is short.' : t,
    );
    const factory = {
      availability: vi.fn(async () => 'available'),
      create: vi.fn(async () => ({ translate })),
    };
    const s = new TranslationStore(
      () => factory,
      { sourceLanguage: 'ko', targetLanguage: 'en' },
      { pre: preKoToEn, post: postKoToEn },
    );
    await s.check();
    expect(await s.translate('원고가 짧다.')).toBe('Stating that the manuscript is short.');
    expect(translate).toHaveBeenCalledWith('manuscript가 짧다.');
  });
});
