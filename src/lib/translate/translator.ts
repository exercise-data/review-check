/**
 * 지적사항 한국어 병기 — 브라우저 내장 번역(Translator API, Chrome·Edge 최신)을 쓴다.
 *
 * 기밀성: 번역은 이 컴퓨터 안에서(on-device) 이루어지고 텍스트는 밖으로 나가지 않는다.
 * 처음 한 번 브라우저가 번역 모델(언어 팩)을 내려받는데, 이는 브라우저 구성요소의 다운로드이며
 * 원고·심사의견 내용이 전송되는 것이 아니다. 외부 번역 API 는 절대 쓰지 않는다.
 *
 * 번역은 읽기 보조일 뿐 원문을 대체하지 않는다 — 작업 파일(.json)에 저장하지 않고 메모리에만 둔다.
 */

export type TranslatorStatus =
  | 'unsupported' // 브라우저에 Translator API 없음
  | 'unavailable' // 영어→한국어 번역을 지원하지 않음
  | 'downloadable' // 모델을 내려받아야 함 (사용자 클릭 필요)
  | 'downloading'
  | 'ready'
  | 'error';

interface TranslatorLike {
  translate(text: string): Promise<string>;
}

interface TranslatorFactory {
  availability(o: { sourceLanguage: string; targetLanguage: string }): Promise<string>;
  create(o: {
    sourceLanguage: string;
    targetLanguage: string;
    monitor?: (m: EventTarget) => void;
  }): Promise<TranslatorLike>;
}

/** 번역 방향 — 지적사항 병기는 영어→한국어, 영문 리포트 제출용 의견 변환은 한국어→영어 */
export interface LangPair {
  sourceLanguage: string;
  targetLanguage: string;
}

/** 한글이 글자의 30% 이상이면 한국어 원문으로 본다 → 번역하지 않고 원문만 표시 */
export function isKoreanText(text: string): boolean {
  const letters = text.match(/[\p{L}]/gu)?.length ?? 0;
  if (letters === 0) return false;
  const hangul = text.match(/[\p{Script=Hangul}]/gu)?.length ?? 0;
  return hangul / letters >= 0.3;
}

/** PDF 줄바꿈을 문단 안에서는 공백으로 잇고 문단(빈 줄)은 유지 */
export function paragraphsOf(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s*\n\s*/g, ' ').trim())
    .filter(Boolean);
}

type Listener = () => void;

/** 번역기 상태 저장소 — 화면 여러 곳(카드들)이 같은 번역기·캐시를 공유한다 */
export class TranslationStore {
  private status: TranslatorStatus = 'unsupported';
  private progress = 0;
  private translator: TranslatorLike | null = null;
  private readonly cache = new Map<string, string>();
  private readonly pending = new Map<string, Promise<string>>();
  private readonly listeners = new Set<Listener>();
  private checked = false;

  constructor(
    private readonly factory: () => TranslatorFactory | undefined,
    private readonly langs: LangPair = { sourceLanguage: 'en', targetLanguage: 'ko' },
  ) {}

  subscribe = (l: Listener) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };

  getStatus = () => this.status;
  getProgress = () => this.progress;

  private set(status: TranslatorStatus) {
    this.status = status;
    this.listeners.forEach((l) => l());
  }

  /** 지원 여부·모델 상태 확인. 이미 내려받은 상태면 바로 번역기를 만든다 */
  async check(): Promise<void> {
    if (this.checked) return;
    this.checked = true;
    const f = this.factory();
    if (!f) return this.set('unsupported');
    try {
      const a = await f.availability(this.langs);
      if (a === 'available') await this.enable();
      else if (a === 'downloadable') this.set('downloadable');
      else if (a === 'downloading') await this.enable();
      else this.set('unavailable');
    } catch {
      this.set('unavailable');
    }
  }

  /** 번역기 만들기 — 모델 다운로드가 필요하면 사용자 클릭(사용자 활성화) 안에서 불러야 한다 */
  async enable(): Promise<void> {
    const f = this.factory();
    if (!f) return this.set('unsupported');
    if (this.translator) return this.set('ready');
    this.set('downloading');
    try {
      this.translator = await f.create({
        ...this.langs,
        monitor: (m) =>
          m.addEventListener('downloadprogress', (e) => {
            this.progress = (e as unknown as { loaded: number }).loaded ?? 0;
            this.listeners.forEach((l) => l());
          }),
      });
      this.set('ready');
    } catch {
      this.set('error');
    }
  }

  cached(text: string): string | undefined {
    return this.cache.get(text);
  }

  /** 문단별로 번역해 빈 줄로 잇는다. 같은 원문은 한 번만 번역 */
  async translate(text: string): Promise<string> {
    const hit = this.cache.get(text);
    if (hit !== undefined) return hit;
    const t = this.translator;
    if (!t) throw new Error('translator not ready');
    let p = this.pending.get(text);
    if (!p) {
      p = Promise.all(paragraphsOf(text).map((para) => t.translate(para))).then((parts) => {
        const out = parts.join('\n\n');
        this.cache.set(text, out);
        this.pending.delete(text);
        return out;
      });
      p.catch(() => this.pending.delete(text));
      this.pending.set(text, p);
    }
    return p;
  }
}

const browserTranslator = () =>
  (globalThis as unknown as { Translator?: TranslatorFactory }).Translator;

/** 지적사항 한국어 병기(영어→한국어) */
export const translationStore = new TranslationStore(browserTranslator);

/**
 * 영문 리포트 제출용 — 편집위원의 한국어 의견을 영어로(한국어→영어). 결과는 편집위원이 고칠 수 있는
 * 초안이며, 병기와 달리 작업 파일(noteTranslations)에 저장된다 — 제출할 문안이기 때문.
 */
export const koEnTranslationStore = new TranslationStore(browserTranslator, {
  sourceLanguage: 'ko',
  targetLanguage: 'en',
});
