import type { Comment, Finding } from '../../types/case';
import type { ExtractedDoc } from '../extract/types';
import type { ManuscriptIndex } from '../search/manuscriptIndex';
import { evidenceLineIds } from './evidence';
import { locate } from './locationRef';

/**
 * 지적사항 카드를 열 때 원고 뷰어가 보여 줄 위치.
 * 1) 편집위원이 지정한 근거 → 2) 지적사항의 위치 표기(line·Table·p.) → 3) 첫 문장이 원고 제목을 말하면 원고 첫머리(추정)
 * → 4) 지적사항 단어로 찾은 가장 비슷한 줄(추정).
 * 3)·4)는 화면 이동을 돕는 휴리스틱일 뿐 판정 근거가 아니다 — 화면에 "추정"으로 표시하고 검색어로 기록하지 않는다.
 */
export type AutoLocation = {
  source: 'evidence' | 'ref' | 'guess';
  anchor: number;
  lineIds: number[];
  note: string;
} | null;

/** 지적사항에서 위치 찾기에 쓸 낱말 — 흔한 단어·심사 상투어를 뺀다 */
const STOPWORDS = new Set(
  `about above after again against also although among another because been before being below between both
  but cannot could does doing during each either else every from further have having here however into itself
  just like many might more most much must neither only other otherwise over please rather really same should
  since some such than that their them then there these they this those through thus under until upon very
  were what when where whether which while whom whose will with within without would your yours
  author authors manuscript paper study studies work article present current reviewer comment comments
  section table figure line lines page pages clear clearly unclear explain explained provide provided
  include included including report reported reporting describe described description mention mentioned
  regarding consider considered need needs needed recommend suggest suggested think seems seem make made
  well also used using use given show shows shown note noted`.split(/\s+/),
);

export function keywordsOf(text: string, max = 8): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.toLowerCase().match(/[a-z][a-z0-9-]{3,}/g) ?? []) {
    const w = raw.replace(/-+$/, '');
    if (w.length < 4 || STOPWORDS.has(w) || seen.has(w)) continue;
    seen.add(w);
    out.push(w);
    if (out.length >= max) break;
  }
  return out;
}

/** 원고 제목에 대한 지적("The title does not ...", "Title: ...") — 표·그림·절 제목은 제외 */
const TITLE_RE =
  /(?:^(?:\d{1,2}[.)]\s*)?title\b|\b(?:the|this|its|manuscript'?s?|paper'?s?|article'?s?|study'?s?|current|present|proposed)\s+title\b)(?!\s+of\s+(?:the\s+)?(?:tables?|figures?|figs?\.?|sections?|subsections?|chapters?|references?)\b)/i;

/** 첫 문장이 원고 제목을 말하는가 — 지나가는 언급까지 첫 쪽으로 보내지 않도록 첫 문장만 본다 */
export function mentionsTitle(text: string): boolean {
  // 항목 번호("1.", "(2)", "-")를 떼야 "1." 을 문장 끝으로 오인하지 않는다
  const body = text.trim().replace(/^(?:\d{1,2}[.)]|\(\d{1,2}\)|[-•*])\s+/, '');
  const first = body.split(/(?<=[.?!])\s+(?=[A-Z0-9(])/)[0] ?? '';
  return TITLE_RE.test(first);
}

export function autoLocate(
  comment: Pick<Comment, 'text' | 'locationRefs'>,
  finding: Pick<Finding, 'evidence'> | undefined,
  doc: Pick<ExtractedDoc, 'lines' | 'source' | 'lineNumbered'>,
  index: Pick<ManuscriptIndex, 'search'>,
): AutoLocation {
  for (const e of finding?.evidence ?? []) {
    const ids = evidenceLineIds(doc, e);
    if (ids) return { source: 'evidence', anchor: ids[0]!, lineIds: ids, note: '지정한 근거' };
  }
  let pageOnly: AutoLocation = null;
  for (const ref of comment.locationRefs) {
    const r = locate(ref, doc);
    if (!r.ok) continue;
    const hit = {
      source: 'ref' as const,
      anchor: r.anchor,
      lineIds: r.lineIds,
      note: `${ref} → ${r.note}`,
    };
    // 줄·표처럼 구체적인 위치를 쪽 이동보다 우선
    if (r.lineIds.length > 0) return hit;
    pageOnly ??= hit;
  }
  if (pageOnly) return pageOnly;
  // 제목 지적은 본문 단어가 많이 겹쳐 엉뚱한 절로 가기 쉽다 → 원고 첫머리. 줄을 특정할 수 없어 칠하지 않는다
  const first = doc.lines[0];
  if (first && mentionsTitle(comment.text)) {
    return {
      source: 'guess',
      anchor: first.id,
      lineIds: [],
      note: '제목에 대한 지적 → 원고 첫머리(추정)',
    };
  }
  const words = keywordsOf(comment.text);
  if (words.length === 0) return null;
  const top = index.search(words.join(' '), { all: false })[0];
  if (!top) return null;
  return {
    source: 'guess',
    anchor: top.line.id,
    lineIds: [top.line.id],
    note: `지적사항 단어로 찾은 비슷한 위치(추정: ${top.terms.slice(0, 4).join(', ')})`,
  };
}
