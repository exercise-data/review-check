import MiniSearch, { type Query } from 'minisearch';
import type { ExtractedDoc, ExtractedLine } from '../extract/types';
import { expandQuery, type QueryUnit } from './synonyms';

/**
 * 원고 전문 검색 색인 — 브라우저 메모리 안에서만 만들고 쓴다.
 * 색인 단위는 줄(Word 는 문단). 결과는 쪽·줄번호·절로 바로 위치를 보여 줄 수 있다.
 * `searchExpanded` 는 동의어 사전으로 검색어를 넓힌다(F6).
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
    return this.toHits(results);
  }

  /**
   * 동의어 확장 검색. 단위끼리는 AND(모두 포함), 단위 안의 동의어끼리는 OR.
   * AND 결과가 없으면 OR(하나라도 포함)로 다시 찾는다.
   */
  searchExpanded(query: string, opts: { synonyms?: boolean } = {}): ExpandedSearch {
    const units = expandQuery(query).map((u) =>
      (opts.synonyms ?? true) ? u : { ...u, alternatives: [u.text] },
    );
    if (units.length === 0) return { hits: [], units, combinedWith: 'AND' };
    const unitQuery = (u: QueryUnit): Query => ({
      combineWith: 'OR',
      queries: u.alternatives.map((a) => ({ combineWith: 'AND', queries: [a] })),
    });
    const run = (combineWith: 'AND' | 'OR') =>
      this.toHits(
        this.mini.search(
          { combineWith, queries: units.map(unitQuery) },
          // 짧은 약어(sd, ci …)는 앞부분 일치를 하면 엉뚱한 단어가 걸리므로 정확 일치만
          { prefix: (term) => term.length >= 4 },
        ),
      );
    const hits = run('AND');
    if (hits.length > 0 || units.length === 1) return { hits, units, combinedWith: 'AND' };
    return { hits: run('OR'), units, combinedWith: 'OR' };
  }

  private toHits(results: { id: unknown; score: number; terms: string[] }[]): SearchHit[] {
    return results.flatMap((r) => {
      const line = this.lines[r.id as number];
      return line ? [{ line, score: r.score, terms: r.terms }] : [];
    });
  }
}

export interface ExpandedSearch {
  hits: SearchHit[];
  units: QueryUnit[];
  /** 실제로 쓴 결합 방식 — OR 이면 "모든 단어를 포함한 줄이 없어 일부만 포함한 결과" 안내 */
  combinedWith: 'AND' | 'OR';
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
