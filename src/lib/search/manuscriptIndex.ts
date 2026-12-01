import MiniSearch from 'minisearch';
import type { ExtractedDoc, ExtractedLine } from '../extract/types';

/**
 * 원고 전문 검색 색인 — 브라우저 메모리 안에서만 만들고 쓴다.
 * 색인 단위는 줄(Word 는 문단). 결과는 쪽·줄번호·절로 바로 위치를 보여 줄 수 있다.
 * 동의어 확장과 검색 UI는 4단계(F6)에서 이 위에 얹는다.
 */

interface IndexedLine {
  id: number;
  text: string;
}

export interface SearchHit {
  line: ExtractedLine;
  score: number;
  /** 실제로 일치한 색인 단어 (하이라이트용) */
  terms: string[];
}

export interface SearchOptions {
  /** 앞부분 일치 (statist → statistics). 기본 true */
  prefix?: boolean;
  /** 오타 허용 정도 (0~1, 단어 길이 대비). 기본 0 = 정확 일치 */
  fuzzy?: number;
  /** 모든 단어 포함(AND)인지. 기본 true, 결과가 없으면 호출 측에서 OR 로 다시 시도 */
  all?: boolean;
}

export class ManuscriptIndex {
  private readonly mini: MiniSearch<IndexedLine>;
  private readonly lines: ExtractedLine[];

  constructor(doc: Pick<ExtractedDoc, 'lines'>) {
    this.lines = doc.lines;
    this.mini = new MiniSearch<IndexedLine>({
      fields: ['text'],
      storeFields: [],
      processTerm: normalizeTerm,
    });
    this.mini.addAll(doc.lines.map((l, i) => ({ id: l.id, text: indexText(l, doc.lines[i + 1]) })));
  }

  get size(): number {
    return this.mini.documentCount;
  }

  search(query: string, opts: SearchOptions = {}): SearchHit[] {
    const q = query.trim();
    if (!q) return [];
    const results = this.mini.search(q, {
      prefix: opts.prefix ?? true,
      fuzzy: opts.fuzzy ?? 0,
      combineWith: (opts.all ?? true) ? 'AND' : 'OR',
    });
    return results.flatMap((r) => {
      const line = this.lines[r.id as number];
      return line ? [{ line, score: r.score, terms: r.terms }] : [];
    });
  }
}

/**
 * 줄 끝 하이픈으로 끊긴 단어("sam-" + "ple")를 복원해 색인한다.
 * 다음 줄의 첫 조각을 붙여 'sample' 로도 찾히게 한다(원문 표시는 그대로).
 */
function indexText(line: ExtractedLine, next: ExtractedLine | undefined): string {
  const m = line.text.match(/(\w+)-$/);
  if (!m || !next) return line.text;
  const head = next.text.match(/^(\w+)/);
  return head ? `${line.text} ${m[1]}${head[1]}` : line.text;
}

/** 소문자화, 양끝 문장부호 제거. 영문 원고 기준 */
export function normalizeTerm(term: string): string | null {
  const t = term
    .toLowerCase()
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
    .normalize('NFKC');
  return t.length > 0 ? t : null;
}
