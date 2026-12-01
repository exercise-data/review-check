import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Comment, Evidence, Finding, Verdict } from '../../types/case';
import { VERDICT_META } from '../../lib/verdict';
import { formatLocation } from '../../lib/locate/evidence';
import { MISSING_LABEL, missingForReport } from '../../state/reviewRules';
import { useCase } from '../../state/caseContext';
import { commentLabel } from './labels';
import { Bilingual } from '../shared/Bilingual';
import type { FindingPatch } from '../../state/caseModel';

const now = () => new Date().toISOString();
const NOTE_COMMIT_MS = 1500;

interface Props {
  comment: Comment;
  finding: Finding;
  verdicts: readonly Verdict[];
  related: { id: string; label: string }[];
  locateStatus: ReadonlyMap<string, string | null>;
  onLocate: (ref: string) => void;
  onSearchText: (text: string) => void;
  onGoEvidence: (e: Evidence) => void;
  onSelectComment: (id: string) => void;
  /** 번호·제목을 누르면 카드를 닫는다 */
  onCollapse: () => void;
}

/** 현재 지적사항 — 원문·위치 링크·판정 버튼·근거·의견·검토 완료 (F5·F7) */
export function FindingCard({
  comment,
  finding,
  verdicts,
  related,
  locateStatus,
  onLocate,
  onSearchText,
  onGoEvidence,
  onSelectComment,
  onCollapse,
}: Props) {
  const { dispatch } = useCase();
  const [picked, setPicked] = useState('');
  const update = (patch: FindingPatch) =>
    dispatch({ type: 'finding/update', findingId: finding.id, patch, at: now() });
  const missing = missingForReport(finding);

  const pickWords = () => {
    const t = window.getSelection()?.toString().replace(/\s+/g, ' ').trim() ?? '';
    setPicked(t.length > 0 && t.length <= 80 ? t : '');
  };

  return (
    <div className="finding-card">
      <div className="finding-head">
        <button
          type="button"
          className="card-toggle"
          aria-expanded="true"
          title="카드 닫기"
          onClick={onCollapse}
        >
          <span aria-hidden="true">▾</span>
          <strong className="comment-no">{commentLabel(comment)}</strong>
          <span className="muted small">심사자 {comment.reviewerNo}</span>
        </button>
        {comment.isOpinion && (
          <span className="badge" title="지적사항 정리 단계에서 의견형(평가성 지적)으로 표시됨">
            의견형
          </span>
        )}
        {related.length > 0 && (
          <span className="small related">
            같은 위치:{' '}
            {related.map((r) => (
              <button
                key={r.id}
                type="button"
                className="link-btn"
                onClick={() => onSelectComment(r.id)}
              >
                {r.label}
              </button>
            ))}
          </span>
        )}
      </div>

      <Bilingual
        text={comment.text}
        original={
          <p className="raw-text comment-text" onMouseUp={pickWords}>
            {comment.text}
          </p>
        }
      />
      {picked && (
        <button
          type="button"
          className="btn small"
          onClick={() => {
            onSearchText(picked);
            setPicked('');
          }}
        >
          "{picked.length > 40 ? `${picked.slice(0, 40)}…` : picked}" 원고에서 검색
        </button>
      )}

      {comment.locationRefs.length > 0 && (
        <div className="loc-links">
          <span className="muted small">위치 표기</span>
          {comment.locationRefs.map((ref) => {
            const failed = locateStatus.get(ref);
            return (
              <button
                key={ref}
                type="button"
                className={`loc-link${failed ? ' failed' : ''}`}
                title={failed ?? '원고의 해당 위치로 이동'}
                onClick={() => onLocate(ref)}
              >
                {ref}
              </button>
            );
          })}
        </div>
      )}

      <div className="verdict-buttons" role="group" aria-label="판정 (사실 부합)">
        {verdicts.map((v, i) => {
          const meta = VERDICT_META[v];
          const on = finding.verdict === v;
          return (
            <button
              key={v}
              type="button"
              className={`verdict-btn${on ? ' on' : ''}`}
              style={{ '--v': `var(${meta.cssVar})` } as CSSProperties}
              aria-pressed={on}
              title={`${meta.definition} (단축키 ${i + 1}, 다시 누르면 해제)`}
              onClick={() => update({ verdict: on ? null : v })}
            >
              <kbd>{i + 1}</kbd> {meta.label}
            </button>
          );
        })}
      </div>
      {comment.isOpinion && verdicts.includes('not_applicable') && finding.verdict === null && (
        <p className="muted small">
          의견형으로 표시된 지적입니다. 원고 사실로 확인할 수 없다면 '판정 대상 아님'을 고려하세요.
        </p>
      )}

      <section className="evidence-block">
        <h3>근거 (원고 구절·위치)</h3>
        {finding.evidence.length === 0 ? (
          <p className="muted small">
            오른쪽 원고에서 구절을 드래그해 고른 뒤 <b>근거로 지정</b>을 누르세요.
          </p>
        ) : (
          <ul className="evidence-list">
            {finding.evidence.map((e) => (
              <li key={e.id}>
                <q>{e.quote}</q>
                <span className="muted small">{formatLocation(e.location)}</span>
                <span className="evidence-actions">
                  <button type="button" className="link-btn" onClick={() => onGoEvidence(e)}>
                    위치로
                  </button>
                  <button
                    type="button"
                    className="link-btn danger"
                    onClick={() =>
                      update({ evidence: finding.evidence.filter((x) => x.id !== e.id) })
                    }
                  >
                    빼기
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
        {finding.verdict === 'mismatch' && (
          <label className="no-evidence small">
            <input
              type="checkbox"
              checked={finding.noEvidenceInManuscript}
              onChange={(e) => update({ noEvidenceInManuscript: e.target.checked })}
            />
            원고 내 해당 내용 없음 (원고에 없는 내용을 지적함)
          </label>
        )}
        <SearchTerms
          terms={finding.searchTerms}
          emphasize={finding.noEvidenceInManuscript}
          onRemove={(t) => update({ searchTerms: finding.searchTerms.filter((x) => x !== t) })}
          onRerun={onSearchText}
        />
      </section>

      <NoteEditor
        key={finding.id}
        value={finding.editorNote}
        onCommit={(v) => update({ editorNote: v })}
      />

      <div className="finding-foot">
        {missing.length > 0 && (
          <span className="warn small" role="status">
            리포트 전에 채울 것: {missing.map((m) => MISSING_LABEL[m]).join(', ')}
          </span>
        )}
        <button
          type="button"
          className={`btn small ${finding.reviewed ? 'done' : 'primary'}`}
          aria-pressed={finding.reviewed}
          disabled={finding.verdict === null && !finding.reviewed}
          title={
            finding.verdict === null
              ? '판정을 먼저 고르세요'
              : '리포트에는 검토 완료로 표시한 판정만 들어갑니다 (단축키 D)'
          }
          onClick={() => update({ reviewed: !finding.reviewed })}
        >
          {finding.reviewed ? '✓ 검토 완료' : '검토 완료로 표시'}
        </button>
      </div>
    </div>
  );
}

function SearchTerms({
  terms,
  emphasize,
  onRemove,
  onRerun,
}: {
  terms: readonly string[];
  emphasize: boolean;
  onRemove: (t: string) => void;
  onRerun: (t: string) => void;
}) {
  if (terms.length === 0) {
    return emphasize ? (
      <p className="warn small">
        사용한 검색어가 없습니다. 아래 키워드 검색으로 원고를 찾아보면 검색어가 자동으로 기록되어
        근거를 대신합니다.
      </p>
    ) : null;
  }
  return (
    <div className={`search-terms small${emphasize ? ' emphasize' : ''}`}>
      <span className="muted">사용한 검색어</span>
      {terms.map((t) => (
        <span key={t} className="term-chip">
          <button type="button" className="link-btn" title="다시 검색" onClick={() => onRerun(t)}>
            {t}
          </button>
          <button
            type="button"
            className="link-btn"
            aria-label={`검색어 ${t} 빼기`}
            onClick={() => onRemove(t)}
          >
            ×
          </button>
        </span>
      ))}
    </div>
  );
}

/** 편집위원 의견 — 입력 중에는 로컬에만 두고, 잠시 멈추거나 포커스를 벗어나면 저장(이력 1건) */
function NoteEditor({ value, onCommit }: { value: string; onCommit: (v: string) => void }) {
  const [text, setText] = useState(value);
  const latest = useRef({ text, value, onCommit });
  useEffect(() => {
    latest.current = { text, value, onCommit };
  });
  const timer = useRef<number | undefined>(undefined);

  const flush = () => {
    window.clearTimeout(timer.current);
    const { text: t, value: v, onCommit: commit } = latest.current;
    if (t !== v) commit(t);
  };

  // 다른 지적사항으로 넘어가거나 화면을 떠날 때도 저장
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      const { text: t, value: v, onCommit: commit } = latest.current;
      if (t !== v) commit(t);
    },
    [],
  );

  return (
    <label className="note-editor">
      <span className="small muted">편집위원 의견</span>
      <textarea
        rows={3}
        value={text}
        placeholder="판정 이유, 저자에게 전달할 내용 등"
        onChange={(e) => {
          setText(e.target.value);
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(flush, NOTE_COMMIT_MS);
        }}
        onBlur={flush}
      />
    </label>
  );
}
