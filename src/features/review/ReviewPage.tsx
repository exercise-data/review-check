import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { Evidence, Finding, ReviewerNo } from '../../types/case';
import { REVIEWER_NOS } from '../../types/case';
import { useCase, useSettings } from '../../state/caseContext';
import { availableVerdicts, VERDICT_META } from '../../lib/verdict';
import { locate } from '../../lib/locate/locationRef';
import { evidenceLineIds, evidenceRanges, makeEvidence } from '../../lib/locate/evidence';
import { autoLocate } from '../../lib/locate/autoLocate';
import type { ExtractedLine } from '../../lib/extract/types';
import {
  DEFAULT_FILTER,
  matchesFilter,
  relatedByLocation,
  type LocatedComment,
  type ReviewFilter,
} from '../../state/reviewRules';
import { useManuscript } from './useManuscript';
import {
  ManuscriptViewer,
  type LineMark,
  type NavTarget,
  type ViewerSelection,
} from './ManuscriptViewer';
import { SearchPanel, type SearchState } from './SearchPanel';
import { FindingCard } from './FindingCard';
import { commentLabel, lineLabel } from './labels';

const now = () => new Date().toISOString();

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement &&
  (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));

/**
 * 화면 4 — 상세 검토 (F5·F6·F7). 이 프로젝트의 핵심 화면.
 * 3분할 고정: 상단 필터·진행률 / 좌상 지적사항 카드 / 좌하 키워드 검색 결과 / 우 원고 뷰어.
 * 판정·근거·의견에 필요한 정보는 이 화면 안에서 끝나야 한다 — 다른 화면으로 밀어내지 말 것.
 */
export function ReviewPage() {
  const { caseFile, dispatch } = useCase();
  const { settings } = useSettings();
  const ms = useManuscript(caseFile.id, caseFile.manuscript.fileName);
  const doc = ms.status === 'ready' ? ms.doc : null;
  const [reextractDismissed, setReextractDismissed] = useState(false);
  const verdicts = availableVerdicts(settings.enableNotApplicable);

  // 리포트의 누락 경고에서 넘어오면 해당 지적사항(?comment=) 또는 검토 미완료(?unreviewed=1)로 연다
  const [params] = useSearchParams();
  const [filter, setFilter] = useState<ReviewFilter>(() => ({
    ...DEFAULT_FILTER,
    onlyUnreviewed: params.get('unreviewed') === '1',
  }));
  const [currentId, setCurrentId] = useState<string | null>(() => params.get('comment'));
  // 카드 열림·닫힘. openSeq 는 카드를 열거나 닫을 때마다 바뀌어, 이전 카드에서 한 이동·안내를 무효로 만든다
  const [collapsed, setCollapsed] = useState(false);
  const [openSeq, setOpenSeq] = useState(0);
  const [manualNav, setManualNav] = useState<{ target: NavTarget; open: number } | null>(null);
  const [manualNotice, setManualNotice] = useState<{ text: string; open: number } | null>(null);
  const [selection, setSelection] = useState<ViewerSelection | null>(null);
  const [search, setSearch] = useState<SearchState>({ query: '', synonyms: true, result: null });
  const searchInput = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const navSeq = useRef(0);

  const findingOf = useMemo(() => {
    const m = new Map<string, Finding>();
    for (const f of caseFile.findings) m.set(f.commentId, f);
    return m;
  }, [caseFile.findings]);

  // 판정을 바꿔 필터에서 빠져도 보고 있던 지적사항은 남겨 둔다(갑자기 사라지지 않도록)
  const visible = caseFile.comments.filter(
    (c) => c.id === currentId || matchesFilter(c, findingOf.get(c.id), filter),
  );
  const current =
    visible.find((c) => c.id === currentId) ??
    visible.find((c) => !findingOf.get(c.id)?.reviewed) ??
    visible[0] ??
    null;
  /** 열려 있는 카드 (닫혀 있으면 null — 목록에서 위치만 표시) */
  const expanded = collapsed ? null : current;
  const currentFinding = expanded ? findingOf.get(expanded.id) : undefined;

  const go = (anchor: number, lineIds: readonly number[]) => {
    navSeq.current += 1;
    setManualNav({ target: { anchor, lineIds, seq: navSeq.current }, open: openSeq });
  };
  const setNotice = (text: string) => setManualNotice({ text, open: openSeq });

  const openComment = useCallback((id: string) => {
    setCurrentId(id);
    setCollapsed(false);
    setOpenSeq((n) => n + 1);
  }, []);
  const collapse = () => {
    setCollapsed(true);
    setOpenSeq((n) => n + 1);
  };

  // ── 카드를 열면 원고의 해당 내용으로: 근거 → 위치 표기 → 지적사항 단어로 추정 ──
  const auto =
    expanded && ms.status === 'ready'
      ? autoLocate(expanded, currentFinding, ms.doc, ms.index)
      : null;
  const nav: NavTarget | null =
    manualNav && manualNav.open === openSeq
      ? manualNav.target
      : auto
        ? { anchor: auto.anchor, lineIds: auto.lineIds, seq: -(openSeq + 1) }
        : null;
  const notice =
    manualNotice && manualNotice.open === openSeq
      ? manualNotice.text
      : auto
        ? `${commentLabel(expanded!)} → ${auto.note}`
        : expanded && doc
          ? `${commentLabel(expanded)}: 원고에서 해당 위치를 찾지 못했습니다. 키워드 검색을 이용하세요.`
          : null;

  // ── 위치 이동 (F5) ──
  const locateStatus = new Map<string, string | null>();
  if (expanded && doc) {
    for (const ref of expanded.locationRefs) {
      const r = locate(ref, doc);
      locateStatus.set(ref, r.ok ? null : r.reason);
    }
  }

  const onLocate = (ref: string) => {
    if (!doc) return setNotice('원고가 열려 있지 않아 위치로 이동할 수 없습니다.');
    const r = locate(ref, doc);
    if (r.ok) {
      go(r.anchor, r.lineIds);
      setNotice(`${ref} → ${r.note}`);
    } else {
      setNotice(`${ref}: ${r.reason} 키워드 검색으로 찾아보세요.`);
    }
  };

  // ── 키워드 검색 (F6) — 실행한 검색어는 현재 지적사항의 searchTerms 로 기록 ──
  const runSearch = (raw: string, synonyms = search.synonyms) => {
    const q = raw.replace(/\s+/g, ' ').trim();
    if (!q || ms.status !== 'ready') return;
    const result = ms.index.searchExpanded(q, { synonyms });
    setSearch({ query: q, synonyms, result: { ...result, ranQuery: q } });
    if (currentFinding) {
      const has = currentFinding.searchTerms.some((t) => t.toLowerCase() === q.toLowerCase());
      if (!has) {
        dispatch({
          type: 'finding/update',
          findingId: currentFinding.id,
          patch: { searchTerms: [...currentFinding.searchTerms, q] },
          at: now(),
        });
      }
    }
  };

  const onPickHit = (line: ExtractedLine) => {
    go(line.id, [line.id]);
    setNotice(`검색 결과 → ${lineLabel(line)}`);
  };

  // ── 근거 지정 (F7) ──
  const addEvidence = () => {
    if (!doc || !selection || !currentFinding) return;
    const e = makeEvidence(doc, selection.firstLineId, selection.lastLineId, selection.quote);
    if (!e) return;
    dispatch({
      type: 'finding/update',
      findingId: currentFinding.id,
      patch: {
        evidence: [...currentFinding.evidence, e],
        // 근거를 찾았으면 "원고 내 해당 내용 없음"과 동시에 성립할 수 없다
        ...(currentFinding.noEvidenceInManuscript ? { noEvidenceInManuscript: false } : {}),
      },
      at: now(),
    });
    window.getSelection()?.removeAllRanges();
    setSelection(null);
  };

  const onGoEvidence = (e: Evidence) => {
    if (!doc) return;
    const ids = evidenceLineIds(doc, e);
    if (ids) return go(ids[0]!, ids);
    // 원고를 다시 열어 줄이 달라졌으면 구절로 찾는다
    const r = ms.status === 'ready' ? ms.index.search(e.quote.slice(0, 60)) : [];
    if (r[0]) go(r[0].line.id, [r[0].line.id]);
    else setNotice('지금 열린 원고에서 이 근거 구절을 찾지 못했습니다.');
  };

  // ── 뷰어 표시: 현재 지적사항 근거 + 필터에 보이는 다른 지적사항 근거 ──
  const marks = new Map<number, LineMark>();
  for (const c of doc ? visible : []) {
    const f = findingOf.get(c.id);
    if (!f) continue;
    const isCurrent = c.id === expanded?.id;
    const color = f.verdict ? VERDICT_META[f.verdict].cssVar : null;
    for (const e of f.evidence) {
      // 현재 지적사항 근거는 구절 범위만 칠한다(못 찾으면 줄 전체)
      const ranges = isCurrent ? evidenceRanges(doc!, e) : null;
      for (const i of evidenceLineIds(doc!, e) ?? []) {
        const prev = marks.get(i);
        const r = ranges?.get(i);
        marks.set(i, {
          current: isCurrent || Boolean(prev?.current),
          // 현재 지적사항의 색이 우선
          color: isCurrent ? color : prev?.current ? prev.color : (prev?.color ?? color),
          labels: [...(prev?.labels ?? []), commentLabel(c)],
          // 같은 줄에 근거가 여럿이면 범위를 합친다
          range:
            r && prev?.range
              ? { start: Math.min(r.start, prev.range.start), end: Math.max(r.end, prev.range.end) }
              : (r ?? prev?.range),
        });
      }
    }
  }

  // ── 같은 위치를 가리키는 다른 심사자 지적 (F11 대비) ──
  const related = useMemo(() => {
    if (!doc) return new Map<string, string[]>();
    const items: LocatedComment[] = caseFile.comments.map((c) => {
      const ids: number[] = [];
      for (const ref of c.locationRefs) {
        const r = locate(ref, doc);
        if (r.ok) ids.push(...r.lineIds);
      }
      for (const e of findingOf.get(c.id)?.evidence ?? []) {
        ids.push(...(evidenceLineIds(doc, e) ?? []));
      }
      return { commentId: c.id, reviewerNo: c.reviewerNo, lineIds: ids };
    });
    return relatedByLocation(items);
  }, [caseFile.comments, findingOf, doc]);

  // ── 키보드: J/K 이동 · 1~4 판정 · D 검토 완료 · / 검색 ──
  const keyState = useRef({ visible, current, currentFinding, verdicts });
  useEffect(() => {
    // 판정·검토 완료 단축키는 카드가 열려 있을 때만 (currentFinding 이 열린 카드 기준)
    keyState.current = { visible, current, currentFinding, verdicts };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      const { visible: list, current: cur, currentFinding: f, verdicts: vs } = keyState.current;
      const idx = cur ? list.findIndex((c) => c.id === cur.id) : -1;
      const k = e.key.toLowerCase();
      if (k === 'j' || k === 'k') {
        const next = list[Math.max(0, Math.min(list.length - 1, idx + (k === 'j' ? 1 : -1)))];
        if (next) openComment(next.id);
      } else if (/^[1-4]$/.test(k) && f) {
        const v = vs[Number(k) - 1];
        if (v) {
          dispatch({
            type: 'finding/update',
            findingId: f.id,
            patch: { verdict: f.verdict === v ? null : v },
            at: now(),
          });
        }
      } else if (k === 'd' && f && (f.verdict !== null || f.reviewed)) {
        dispatch({
          type: 'finding/update',
          findingId: f.id,
          patch: { reviewed: !f.reviewed },
          at: now(),
        });
      } else if (k === '/') {
        e.preventDefault();
        searchInput.current?.focus();
      } else {
        return;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dispatch, openComment]);

  // 현재 지적사항이 바뀌면 목록에서 보이게
  useEffect(() => {
    if (!current) return;
    listRef.current
      ?.querySelector(`[data-comment-id="${current.id}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [current?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (caseFile.comments.length === 0) {
    return (
      <section className="page">
        <h1>상세 검토</h1>
        <div className="empty">
          <p>검토할 지적사항이 없습니다.</p>
          <p className="muted">심사의견을 열고 지적사항 정리 단계에서 분리 결과를 확인하세요.</p>
          <Link to="../comments" className="btn primary">
            지적사항 정리로
          </Link>
        </div>
      </section>
    );
  }

  const total = caseFile.findings.length;
  const decided = caseFile.findings.filter((f) => f.verdict !== null).length;
  const reviewed = caseFile.findings.filter((f) => f.reviewed).length;
  const labelOf = (id: string) => {
    const c = caseFile.comments.find((x) => x.id === id);
    return c ? commentLabel(c) : '?';
  };
  const reviewers = REVIEWER_NOS.filter((n) => caseFile.comments.some((c) => c.reviewerNo === n));

  return (
    <section className="review-layout">
      <div className="review-toolbar">
        <label className="small">
          심사자{' '}
          <select
            value={filter.reviewer}
            onChange={(e) =>
              setFilter({
                ...filter,
                reviewer: e.target.value === 'all' ? 'all' : (Number(e.target.value) as ReviewerNo),
              })
            }
          >
            <option value="all">전체</option>
            {reviewers.map((n) => (
              <option key={n} value={n}>
                심사자 {n}
              </option>
            ))}
          </select>
        </label>
        <label className="small">
          판정{' '}
          <select
            value={filter.verdict}
            onChange={(e) =>
              setFilter({ ...filter, verdict: e.target.value as ReviewFilter['verdict'] })
            }
          >
            <option value="all">전체</option>
            <option value="none">미판정</option>
            {verdicts.map((v) => (
              <option key={v} value={v}>
                {VERDICT_META[v].label}
              </option>
            ))}
          </select>
        </label>
        <label className="small">
          <input
            type="checkbox"
            checked={filter.onlyUnreviewed}
            onChange={(e) => setFilter({ ...filter, onlyUnreviewed: e.target.checked })}
          />
          검토 미완료만
        </label>
        <span className="muted small">
          표시 {visible.length}/{caseFile.comments.length}
        </span>
        <div className="review-progress" title="검토 완료 / 전체 지적사항">
          <progress max={total} value={reviewed} />
          <span className="small">
            판정 {decided} · <b>검토 완료 {reviewed}</b> / {total}
          </span>
        </div>
        <span className="muted small kbd-hint">
          <kbd>J</kbd>/<kbd>K</kbd> 이동 · <kbd>1</kbd>~<kbd>{verdicts.length}</kbd> 판정 ·{' '}
          <kbd>D</kbd> 검토 완료 · <kbd>/</kbd> 검색
        </span>
      </div>

      <div className="review-cards pane">
        {visible.length === 0 ? (
          <div className="empty small">
            <p>필터 조건에 맞는 지적사항이 없습니다.</p>
            <button type="button" className="btn small" onClick={() => setFilter(DEFAULT_FILTER)}>
              필터 해제
            </button>
          </div>
        ) : (
          <ol ref={listRef} className="finding-list">
            {visible.map((c) => {
              const f = findingOf.get(c.id);
              const isCurrent = c.id === current?.id;
              const isOpen = isCurrent && !collapsed;
              return (
                <li
                  key={c.id}
                  data-comment-id={c.id}
                  className={isOpen ? 'current' : isCurrent ? 'focused' : ''}
                >
                  {isOpen && f ? (
                    <FindingCard
                      comment={c}
                      finding={f}
                      verdicts={verdicts}
                      related={(related.get(c.id) ?? []).map((id) => ({ id, label: labelOf(id) }))}
                      locateStatus={locateStatus}
                      onLocate={onLocate}
                      onSearchText={(t) => runSearch(t)}
                      onGoEvidence={onGoEvidence}
                      onSelectComment={openComment}
                      onCollapse={collapse}
                    />
                  ) : (
                    <button
                      type="button"
                      className="finding-row"
                      aria-expanded="false"
                      title="카드 열기"
                      onClick={() => openComment(c.id)}
                    >
                      <span className="caret" aria-hidden="true">
                        ▸
                      </span>
                      <span
                        className="swatch"
                        style={{
                          background: f?.verdict
                            ? `var(${VERDICT_META[f.verdict].cssVar})`
                            : 'transparent',
                        }}
                        title={f?.verdict ? VERDICT_META[f.verdict].label : '미판정'}
                      />
                      <span className="comment-no">{commentLabel(c)}</span>
                      <span className="truncate">{c.text}</span>
                      {f?.reviewed && <span title="검토 완료">✓</span>}
                    </button>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </div>

      <div className="review-search pane">
        <SearchPanel
          ref={searchInput}
          state={search}
          onChange={(patch) => setSearch((s) => ({ ...s, ...patch }))}
          onSearch={(q) => runSearch(q)}
          onPick={onPickHit}
          disabledReason={ms.status === 'ready' ? null : '원고가 열려 있어야 검색할 수 있습니다.'}
          recordTarget={expanded ? commentLabel(expanded) : null}
        />
      </div>

      <div className="review-viewer pane">
        {ms.status === 'loading' && <p className="muted">원고를 불러오는 중…</p>}
        {ms.status === 'missing' && (
          <div className="empty">
            <p>이 브라우저에 원고 파일이 없습니다.</p>
            <p className="muted">
              다른 컴퓨터에서 불러온 작업이면 원고 파일을 다시 열어야 위치 이동·검색·근거 지정을 할
              수 있습니다.
            </p>
            <Link to="../files" className="btn primary">
              파일 열기로
            </Link>
          </div>
        )}
        {doc && (
          <ManuscriptViewer
            doc={doc}
            nav={nav}
            marks={marks}
            onSelect={setSelection}
            header={
              // 안내와 상단 막대를 함께 고정 — 원고가 근거 위치로 스크롤돼도 안내가 보이게
              <div className="viewer-head">
                {ms.status === 'ready' && ms.reextracted && !reextractDismissed && (
                  <div className="viewer-note small" role="status">
                    <span>
                      추출 규칙이 개선되어 저장된 원고 파일로 다시 읽었습니다(이 브라우저 안에서).
                      판정·근거 기록은 그대로이며, 근거 하이라이트는 근거 구절로 새 위치를 찾아
                      표시합니다.
                    </span>
                    <button
                      type="button"
                      className="btn small"
                      onClick={() => setReextractDismissed(true)}
                    >
                      닫기
                    </button>
                  </div>
                )}
                <div className="viewer-bar">
                  <span className="small truncate">
                    <b>{caseFile.manuscript.fileName}</b>
                    {notice && <span className="muted"> · {notice}</span>}
                  </span>
                  {selection && (
                    <span className="selection-actions">
                      <span className="small truncate quote-preview">
                        “{selection.quote.trim()}”
                      </span>
                      <button
                        type="button"
                        className="btn small primary"
                        disabled={!currentFinding}
                        onClick={addEvidence}
                      >
                        {expanded
                          ? `${commentLabel(expanded)}의 근거로 지정`
                          : '카드를 열면 근거로 지정'}
                      </button>
                      <button
                        type="button"
                        className="btn small"
                        onClick={() => runSearch(selection.quote)}
                      >
                        이 구절로 검색
                      </button>
                    </span>
                  )}
                </div>
              </div>
            }
          />
        )}
      </div>
    </section>
  );
}
