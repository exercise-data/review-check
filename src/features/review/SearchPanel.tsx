import { forwardRef, type FormEvent, type ReactNode } from 'react';
import type { ExpandedSearch } from '../../lib/search/manuscriptIndex';
import type { ExtractedLine } from '../../lib/extract/types';
import { lineLabel } from './labels';

const MAX_RESULTS = 200;

export interface SearchState {
  query: string;
  synonyms: boolean;
  result: (ExpandedSearch & { ranQuery: string }) | null;
}

interface Props {
  state: SearchState;
  onChange: (patch: Partial<SearchState>) => void;
  onSearch: (query: string) => void;
  onPick: (line: ExtractedLine) => void;
  disabledReason: string | null;
  /** 검색어가 기록될 지적사항 번호 (없으면 기록 안 됨) */
  recordTarget: string | null;
}

/** 키워드 검색 (F6) — 원고 전체를 동의어 확장 검색, 결과를 누르면 뷰어가 이동한다 */
export const SearchPanel = forwardRef<HTMLInputElement, Props>(function SearchPanel(
  { state, onChange, onSearch, onPick, disabledReason, recordTarget },
  inputRef,
) {
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSearch(state.query);
  };
  const r = state.result;
  const expansions = r?.units.filter((u) => u.alternatives.length > 1) ?? [];

  return (
    <div className="search-panel">
      <form className="search-form" onSubmit={submit}>
        <input
          ref={inputRef}
          type="search"
          placeholder="원고에서 찾을 단어 (단축키 /)"
          value={state.query}
          disabled={disabledReason !== null}
          onChange={(e) => onChange({ query: e.target.value })}
        />
        <button type="submit" className="btn small primary" disabled={disabledReason !== null}>
          검색
        </button>
        <label
          className="small"
          title="동의어 사전으로 검색어를 넓힙니다 (예: subjects ↔ participants)"
        >
          <input
            type="checkbox"
            checked={state.synonyms}
            onChange={(e) => onChange({ synonyms: e.target.checked })}
          />
          동의어
        </label>
      </form>
      {disabledReason ? (
        <p className="muted small">{disabledReason}</p>
      ) : !r ? (
        <p className="muted small">
          지적사항 카드의 단어를 드래그하거나 직접 입력해 원고 전체를 찾으세요.{' '}
          {recordTarget && `검색어는 지적사항 ${recordTarget}의 '사용한 검색어'로 기록됩니다.`}
        </p>
      ) : (
        <>
          <p className="small search-summary">
            <b>"{r.ranQuery}"</b> {r.hits.length}건
            {r.combinedWith === 'OR' && r.hits.length > 0 && (
              <span className="warn"> · 모든 단어를 포함한 줄이 없어 일부만 포함한 결과</span>
            )}
            {expansions.length > 0 && (
              <span className="muted">
                {' '}
                · 동의어:{' '}
                {expansions
                  .map((u) => `${u.text} → ${u.alternatives.slice(1).join(', ')}`)
                  .join(' / ')}
              </span>
            )}
          </p>
          {r.hits.length === 0 ? (
            <p className="muted small">
              원고에서 찾지 못했습니다. 다른 표현을 시도해 보세요. 원고에 없는 내용을 지적한
              것이라면 '다름' + "원고 내 해당 내용 없음"으로 기록할 수 있으며, 사용한 검색어가
              근거를 대신합니다.
            </p>
          ) : (
            <ol className="search-results">
              {r.hits.slice(0, MAX_RESULTS).map((h) => (
                <li key={h.line.id}>
                  <button type="button" onClick={() => onPick(h.line)}>
                    <span className="hit-loc">{lineLabel(h.line)}</span>
                    <span className="hit-text">{highlight(h.line.text, h.terms)}</span>
                  </button>
                </li>
              ))}
              {r.hits.length > MAX_RESULTS && (
                <li className="muted small">
                  앞의 {MAX_RESULTS}건만 표시합니다. 검색어를 더 구체적으로 입력하세요.
                </li>
              )}
            </ol>
          )}
        </>
      )}
    </div>
  );
});

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 일치한 색인 단어(앞부분 일치 포함)를 굵게 */
function highlight(text: string, terms: readonly string[]): ReactNode {
  if (terms.length === 0) return text;
  const re = new RegExp(`(${terms.map(escapeRe).join('|')})`, 'gi');
  const parts = text.split(re);
  return parts.map((p, i) => (i % 2 === 1 ? <mark key={i}>{p}</mark> : p));
}
