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

export function classifyLine(text: string): LineKind {
  const t = text.trim();
  if (CAPTION.test(t)) return 'caption';
  const bare = t.replace(/[.:]$/, '').toLowerCase();
  if (KNOWN_HEADINGS.has(bare)) return 'heading';
  if (NUMBERED_HEADING.test(t) && t.length <= 90 && !/[.;,]$/.test(t) && wordCount(t) <= 12) {
    // "1 patient was excluded" 같은 본문 시작을 제목으로 오인하지 않도록: 숫자 뒤 첫 단어가 대문자로 시작
    return 'heading';
  }
  return 'body';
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
