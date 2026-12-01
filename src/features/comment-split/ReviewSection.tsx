import { useMemo, useState } from 'react';
import type { Comment, Finding, Review } from '../../types/case';
import { useCase } from '../../state/caseContext';
import { canResplit } from '../../state/commentEdits';
import { splitReviewText, uncoveredSpans } from '../../lib/split/splitComments';
import { CommentCard } from './CommentCard';

const now = () => new Date().toISOString();

const MODE_LABEL: Record<ReturnType<typeof splitReviewText>['mode'], string> = {
  number: '번호(1.) 기준',
  paren: '번호((1)) 기준',
  word: '"Comment 1" 표기 기준',
  bullet: '글머리표 기준',
  paragraph: '번호가 없어 문단 기준',
  empty: '',
};

interface Props {
  review: Review;
  selected: ReadonlySet<string>;
  onToggleSelect: (id: string) => void;
  onDeleted: (comment: Comment, findings: Finding[]) => void;
}

/** 심사자 1명의 분리 결과 — 카드 목록, 제외된 원문, 원문 대조, 분리 확인 */
export function ReviewSection({ review, selected, onToggleSelect, onDeleted }: Props) {
  const { caseFile, dispatch } = useCase();
  const [showSource, setShowSource] = useState(false);
  const [confirmResplit, setConfirmResplit] = useState(false);
  const source = review.sourceText ?? '';
  const comments = caseFile.comments.filter((c) => c.reviewId === review.id);
  const excluded = useMemo(
    () =>
      uncoveredSpans(
        source,
        comments.flatMap((c) => c.spans),
      ),
    [source, comments],
  );
  const mode = useMemo(() => splitReviewText(source).mode, [source]);
  const resplitOk = canResplit(caseFile, review.id);
  const confirmed = Boolean(review.splitConfirmedAt);

  return (
    <section className={`review-section${confirmed ? ' confirmed' : ''}`}>
      <header className="review-section-head">
        <div>
          <h2>
            심사자 {review.reviewerNo}{' '}
            <span className="muted small">
              {review.fileName} · 지적사항 {comments.length}건
              {MODE_LABEL[mode] && ` · 자동 분리: ${MODE_LABEL[mode]}`}
            </span>
          </h2>
        </div>
        <div className="actions">
          <button type="button" className="btn small" onClick={() => setShowSource((v) => !v)}>
            {showSource ? '원문 대조 닫기' : '원문 대조'}
          </button>
          {confirmResplit ? (
            <>
              <span className="small warn">지금까지의 합치기·나누기가 사라집니다.</span>
              <button
                type="button"
                className="btn small danger"
                onClick={() => {
                  dispatch({ type: 'review/resplit', reviewId: review.id, at: now() });
                  setConfirmResplit(false);
                }}
              >
                다시 분리
              </button>
              <button type="button" className="btn small" onClick={() => setConfirmResplit(false)}>
                취소
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn small"
              disabled={!resplitOk}
              title={
                resplitOk
                  ? '규칙에 따라 처음부터 다시 나눕니다'
                  : '판정 기록이 있는 지적사항이 있어 다시 분리할 수 없습니다'
              }
              onClick={() => setConfirmResplit(true)}
            >
              자동 분리 다시 하기
            </button>
          )}
          <button
            type="button"
            className={`btn small ${confirmed ? 'done' : 'primary'}`}
            aria-pressed={confirmed}
            onClick={() =>
              dispatch({
                type: 'review/confirmSplit',
                reviewId: review.id,
                confirmed: !confirmed,
                at: now(),
              })
            }
          >
            {confirmed ? '✓ 분리 확인함' : '분리 결과 확인 완료'}
          </button>
        </div>
      </header>

      {showSource && <SourceView source={source} comments={comments} />}

      {comments.length === 0 ? (
        <div className="empty small">
          <p>이 심사의견에서 지적사항을 찾지 못했습니다.</p>
          <p className="muted">
            아래 "분리에서 제외된 원문"에서 해당 문단을 지적사항으로 추가하세요.
          </p>
        </div>
      ) : (
        <ol className="comment-list">
          {comments.map((c) => (
            <CommentCard
              key={c.id}
              comment={c}
              finding={caseFile.findings.find((f) => f.commentId === c.id)}
              selected={selected.has(c.id)}
              onToggleSelect={() => onToggleSelect(c.id)}
              onDeleted={onDeleted}
            />
          ))}
        </ol>
      )}

      {excluded.length > 0 && (
        <details className="excluded" open={comments.length === 0}>
          <summary>
            분리에서 제외된 원문 {excluded.length}곳{' '}
            <span className="muted small">(머리말·소제목 등 — 지적사항이 섞여 있으면 추가)</span>
          </summary>
          <ul>
            {excluded.map((s) => (
              <li key={s.start}>
                <p className="raw-text muted">{source.slice(s.start, s.end)}</p>
                <button
                  type="button"
                  className="btn small"
                  onClick={() =>
                    dispatch({
                      type: 'comment/addFromSpan',
                      reviewId: review.id,
                      span: s,
                      at: now(),
                    })
                  }
                >
                  지적사항으로 추가
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

/** 심사의견 원문 전체에 지적사항 경계를 표시 — 경계가 맞게 잡혔는지 대조용 */
function SourceView({ source, comments }: { source: string; comments: Comment[] }) {
  const parts = useMemo(() => {
    const marks = comments
      .flatMap((c) => c.spans.map((s) => ({ ...s, label: `${c.reviewerNo}-${c.order + 1}` })))
      .sort((a, b) => a.start - b.start);
    const out: { text: string; label: string | null }[] = [];
    let pos = 0;
    for (const m of marks) {
      if (m.start > pos) out.push({ text: source.slice(pos, m.start), label: null });
      out.push({ text: source.slice(m.start, m.end), label: m.label });
      pos = m.end;
    }
    if (pos < source.length) out.push({ text: source.slice(pos), label: null });
    return out;
  }, [source, comments]);

  return (
    <pre className="source-view">
      {parts.map((p, i) =>
        p.label ? (
          <mark key={i} data-label={p.label}>
            {p.text}
          </mark>
        ) : (
          <span key={i} className="muted">
            {p.text}
          </span>
        ),
      )}
    </pre>
  );
}
