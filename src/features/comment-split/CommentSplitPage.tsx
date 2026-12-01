import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Comment, Finding } from '../../types/case';
import { useCase } from '../../state/caseContext';
import { mergeBlockReason } from '../../state/commentEdits';
import { ReviewSection } from './ReviewSection';

const now = () => new Date().toISOString();
const UNDO_MS = 15_000;

/**
 * 화면 3 — 지적사항 정리 (F3·F4).
 * 심사의견을 규칙으로 자동 분리하고, 편집위원이 합치기·나누기·삭제·의견형 표시로 바로잡는다.
 * 지적사항 원문은 다시 쓰지 않는다 — 경계(span)만 바뀐다.
 */
export function CommentSplitPage() {
  const { caseFile, dispatch } = useCase();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [lastDeleted, setLastDeleted] = useState<{ comment: Comment; findings: Finding[] } | null>(
    null,
  );
  const undoTimer = useRef<number | undefined>(undefined);
  const reviews = caseFile.reviews.filter((r) => r.sourceText != null);

  // 아직 분리하지 않은 심사의견은 화면에 들어오자마자 자동 분리 (리듀서가 중복 실행을 막는다)
  useEffect(() => {
    for (const r of caseFile.reviews) {
      if (!r.splitAt && r.sourceText != null) {
        dispatch({ type: 'review/autoSplit', reviewId: r.id, at: now() });
      }
    }
  }, [caseFile.reviews, dispatch]);

  useEffect(() => () => window.clearTimeout(undoTimer.current), []);

  // 지워지거나 합쳐져 사라진 지적사항은 선택에서 뺀다
  const liveSelected = [...selected].filter((id) => caseFile.comments.some((c) => c.id === id));
  const blockReason = liveSelected.length > 0 ? mergeBlockReason(caseFile, liveSelected) : null;

  const toggleSelect = (id: string) =>
    setSelected((prev) => {
      const next = new Set([...prev].filter((x) => caseFile.comments.some((c) => c.id === x)));
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const onDeleted = (comment: Comment, findings: Finding[]) => {
    window.clearTimeout(undoTimer.current);
    setLastDeleted({ comment, findings });
    undoTimer.current = window.setTimeout(() => setLastDeleted(null), UNDO_MS);
  };

  if (reviews.length === 0) {
    return (
      <section className="page">
        <h1>지적사항 정리</h1>
        <div className="empty">
          <p>아직 열린 심사의견이 없습니다.</p>
          <p className="muted">
            먼저 <b>파일 열기</b>에서 심사의견 PDF를 열면, 번호·글머리표 규칙으로 지적사항이
            자동으로 나뉘어 이곳에 표시됩니다.
          </p>
          <Link to="../files" className="btn primary">
            파일 열기로
          </Link>
        </div>
      </section>
    );
  }

  const confirmedCount = reviews.filter((r) => r.splitConfirmedAt).length;
  const allConfirmed = confirmedCount === reviews.length;
  const opinionCount = caseFile.comments.filter((c) => c.isOpinion).length;

  return (
    <section className="page wide comment-split">
      <div className="page-head">
        <h1>지적사항 정리</h1>
        <div className="actions">
          <span className={allConfirmed ? 'save-status saved' : 'muted'}>
            분리 확인 {confirmedCount}/{reviews.length}명
          </span>
          <Link to="../review" className={`btn ${allConfirmed ? 'primary' : ''}`}>
            상세 검토로 →
          </Link>
        </div>
      </div>
      <p className="muted guide">
        자동으로 나눈 결과입니다. 잘못 나뉜 곳은 <b>나누기</b>(카드 안 위치 클릭)·<b>합치기</b>
        (카드 선택 후)·<b>삭제</b>로 고치세요. 경계만 바뀌고 원문은 그대로 보존됩니다. 사실 점검
        대상이 아닌 평가성 지적은 <b>의견형</b>으로 표시하세요(현재 {opinionCount}건). 심사자마다{' '}
        <b>분리 결과 확인 완료</b>를 누르면 다음 단계로 넘어갈 준비가 됩니다.
      </p>
      {caseFile.reviews.length < 3 && (
        <p className="muted small">
          심사의견이 늦게 도착하면 <Link to="../files">파일 열기</Link>에서 빈 심사자 슬롯에
          추가하세요.
        </p>
      )}

      {liveSelected.length > 0 && (
        <div className="selection-bar" role="toolbar" aria-label="선택한 지적사항">
          <span>{liveSelected.length}건 선택</span>
          <button
            type="button"
            className="btn small primary"
            disabled={blockReason !== null}
            onClick={() => {
              dispatch({ type: 'comment/merge', commentIds: liveSelected, at: now() });
              setSelected(new Set());
            }}
          >
            합치기
          </button>
          <button type="button" className="btn small" onClick={() => setSelected(new Set())}>
            선택 해제
          </button>
          {blockReason && <span className="small warn">{blockReason}</span>}
        </div>
      )}

      {lastDeleted && (
        <div className="undo-toast" role="status">
          지적사항 {lastDeleted.comment.reviewerNo}-{lastDeleted.comment.order + 1}을(를)
          삭제했습니다.
          <button
            type="button"
            className="btn small"
            onClick={() => {
              dispatch({
                type: 'comment/restore',
                comment: lastDeleted.comment,
                findings: lastDeleted.findings,
                at: now(),
              });
              window.clearTimeout(undoTimer.current);
              setLastDeleted(null);
            }}
          >
            되돌리기
          </button>
        </div>
      )}

      {reviews.map((r) => (
        <ReviewSection
          key={r.id}
          review={r}
          selected={new Set(liveSelected)}
          onToggleSelect={toggleSelect}
          onDeleted={onDeleted}
        />
      ))}
    </section>
  );
}
