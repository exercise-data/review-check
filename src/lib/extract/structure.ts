import type { LineKind } from './types';

/**
 * 줄 종류 판별 — 표·그림 캡션과 절 제목.
 * 캡션을 구분해 두면 "Table 2" 위치 이동이 본문 언급이 아니라 캡션으로 바로 간다.
 */

const CAPTION =
  /^(Table|Tab\.|Figure|Fig\.?|Supplementary (?:Table|Figure)|Scheme)\s*S?\d+[A-Za-z]?\b/i;

const KNOWN_HEADINGS = new Set(
  [
    'abstract',
    'introduction',
    'background',
    'methods',
    'method',
    'materials and methods',
    'methods and materials',
    'methodology',
    'participants',
    'subjects',
    'results',
    'discussion',
    'results and discussion',
    'conclusion',
    'conclusions',
    'limitations',
    'references',
    'acknowledgements',
    'acknowledgments',
    'funding',
    'appendix',
  ].map((s) => s.toLowerCase()),
);

/** "2.1 Participants", "2.1. Participants", "3 Results", "II. METHODS" */
const NUMBERED_HEADING = /^((?:\d+\.)*\d+\.?|[IVX]+\.)\s+[A-Z][A-Za-z].{0,80}$/;

/** Title Case 소제목에서 소문자로 둘 수 있는 짧은 단어 */
const MINOR_WORDS = new Set(
  'a an and as at by for from in into of on or the to vs versus via with within'.split(' '),
);

/**
 * 번호 없는 Title Case 소제목 — "Study Design", "Statistical Analysis", "Body-Composition Assessment".
 * 2~10단어, 글자·하이픈·슬래시·&·쉼표만(숫자·괄호·기호가 있으면 표 칸일 가능성이 커 제외),
 * 짧은 연결어를 빼면 모든 단어가 대문자로 시작. "Red blood cell count" 같은 표 칸은 소문자 단어로 걸러진다.
 */
function isTitleCaseHeading(t: string): boolean {
  const s = t.replace(/:$/, '');
  if (s.length > 70 || !/^[A-Z][A-Za-z'’\-/&, ]+$/.test(s)) return false;
  const words = s.split(/\s+/).filter(Boolean);
  if (words.length < 2 || words.length > 10) return false;
  return words.every((w, i) => /^[A-Z]/.test(w) || (i > 0 && MINOR_WORDS.has(w)));
}

/**
 * @param titleCase 번호 없는 Title Case 소제목도 제목으로 볼지. 참고문헌 절에서는 저널명 줄을
 *   소제목으로 오인하지 않도록 끈다.
 */
export function classifyLine(text: string, titleCase = true): LineKind {
  const t = text.trim();
  if (CAPTION.test(t)) return 'caption';
  const bare = t.replace(/[.:]$/, '').toLowerCase();
  if (KNOWN_HEADINGS.has(bare)) return 'heading';
  if (NUMBERED_HEADING.test(t) && t.length <= 90 && !/[.;,]$/.test(t) && wordCount(t) <= 12) {
    // "1 patient was excluded" 같은 본문 시작을 제목으로 오인하지 않도록: 숫자 뒤 첫 단어가 대문자로 시작
    return 'heading';
  }
  if (titleCase && isTitleCaseHeading(t)) return 'heading';
  return 'body';
}

/** 이 절 안에서는 Title Case 소제목 규칙을 쓰지 않는다(참고문헌의 저널명·책 제목 줄) */
export function allowsTitleCaseHeadings(section: string | null): boolean {
  return !/^(?:\d+\.?\s*)?(?:references|bibliography|literature cited)$/i.test(
    section?.trim() ?? '',
  );
}

function wordCount(s: string): number {
  return s.split(/\s+/).filter(Boolean).length;
}

/** 캡션 줄에서 "Table 2" 같은 정규화된 라벨을 뽑는다 (위치 이동 매칭용) */
export function captionLabel(text: string): string | null {
  const m = text.trim().match(/^(Table|Tab\.|Figure|Fig\.?|Scheme)\s*(S?\d+[A-Za-z]?)/i);
  if (!m) return null;
  const kind = /^tab/i.test(m[1]!) ? 'Table' : /^fig/i.test(m[1]!) ? 'Figure' : 'Scheme';
  return `${kind} ${m[2]!.toUpperCase()}`;
}
