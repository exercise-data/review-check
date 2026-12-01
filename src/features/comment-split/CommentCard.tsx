import { useRef, useState, type KeyboardEvent } from 'react';
import type { Comment, Finding } from '../../types/case';
import { findingHasContent, previewSplit } from '../../state/commentEdits';
import { useCase } from '../../state/caseContext';
import { Bilingual } from '../shared/Bilingual';

const now = () => new Date().toISOString();

/** 단어 중간을 눌러도 단어 앞에서 나뉘도록 분할점을 공백 경계로 당긴다 */
function snapToWordStart(text: string, offset: number): number {
  let i = offset;
  while (i > 0 && i < text.length && /\S/.test(text[i - 1]!) && /\S/.test(text[i]!)) i--;
  return i;
}

interface Props {
  comment: Comment;
  finding: Finding | undefined;
  selected: boolean;
  onToggleSelect: () => void;
  onDeleted: (comment: Comment, findings: Finding[]) => void;
}

/** 지적사항 카드 — 원문 전체(요약하지 않음), 위치 표기, 의견형 표시, 나누기·삭제 */
export function CommentCard({ comment, finding, selected, onToggleSelect, onDeleted }: Props) {
  const { caseFile, dispatch } = useCase();
  const [mode, setMode] = useState<'view' | 'split' | 'confirm-delete'>('view');
  const [splitAt, setSplitAt] = useState<number | null>(null);
  const textRef = useRef<HTMLParagraphElement>(null);
  const hasRecord = finding ? findingHasContent(finding) : false;
  const preview = splitAt === null ? null : previewSplit(caseFile, comment.id, splitAt);
  const source = caseFile.reviews.find((r) => r.id === comment.reviewId)?.sourceText ?? '';
  const sliceOf = (spans: { start: number; end: number }[]) =>
    spans.map((s) => source.slice(s.start, s.end)).join('\n\n');

  const pickSplitPoint = () => {
    const sel = window.getSelection();
    const node = textRef.current?.firstChild;
    if (!sel || !node || sel.anchorNode !== node) return;
    const offset =
      sel.focusNode === node ? Math.min(sel.anchorOffset, sel.focusOffset) : sel.anchorOffset;
    setSplitAt(snapToWordStart(comment.text, offset));
  };

  const cancel = () => {
    setMode('view');
    setSplitAt(null);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && mode !== 'view') cancel();
  };

  return (
    <li
      className={`card comment-card${selected ? ' selected' : ''}${comment.isOpinion ? ' opinion' : ''}${mode === 'split' ? ' splitting' : ''}`}
      onKeyDown={onKeyDown}
    >
      <div className="comment-head">
        <label className="select-box" title="합칠 지적사항 선택">
          <input type="checkbox" checked={selected} onChange={onToggleSelect} />
          <span className="comment-no">
            {comment.reviewerNo}-{comment.order + 1}
          </span>
        </label>
        {comment.locationRefs.length > 0 && (
          <ul className="loc-chips" aria-label="원문의 위치 표기">
            {comment.locationRefs.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        )}
        {comment.derivedFrom && comment.derivedFrom.length > 0 && (
          <span className="muted small" title="합치기·나누기로 편집된 지적사항">
            편집됨
          </span>
        )}
        {hasRecord && <span className="badge">판정 기록 있음</span>}
        <label
          className="opinion-toggle small"
          title="사실 점검 대상이 아닌 평가성 지적(예: 참신성 부족). 상세 검토에서 구분해 보여 줍니다."
        >
          <input
            type="checkbox"
            checked={comment.isOpinion}
            onChange={(e) =>
              dispatch({
                type: 'comment/setOpinion',
                commentId: comment.id,
                isOpinion: e.target.checked,
                at: now(),
              })
            }
          />
          의견형
        </label>
      </div>

      {mode === 'split' && (
        <p className="split-hint small">
          나눌 위치를 클릭하세요 — 그 앞까지가 첫째, 그 뒤가 둘째 지적사항이 됩니다. (Esc: 취소)
        </p>
      )}
      <Bilingual
        text={comment.text}
        original={
          <p
            ref={textRef}
            className="raw-text original-text"
            onMouseUp={mode === 'split' ? pickSplitPoint : undefined}
          >
            {comment.text}
          </p>
        }
      />

      {mode === 'split' && splitAt !== null && (
        <div className="split-preview">
          {preview ? (
            <>
              <div>
                <div className="muted small">첫째</div>
                <p className="raw-text">{sliceOf(preview.before)}</p>
              </div>
              <div>
                <div className="muted small">둘째 (새 지적사항)</div>
                <p className="raw-text">{sliceOf(preview.after)}</p>
              </div>
            </>
          ) : (
            <p className="warn small">이 위치에서는 나눌 수 없습니다(한쪽이 비어 있음).</p>
          )}
        </div>
      )}

      <div className="comment-actions">
        {mode === 'view' && (
          <>
            <button type="button" className="btn small" onClick={() => setMode('split')}>
              나누기
            </button>
            <button type="button" className="btn small" onClick={() => setMode('confirm-delete')}>
              삭제
            </button>
          </>
        )}
        {mode === 'split' && (
          <>
            <button
              type="button"
              className="btn small primary"
              disabled={!preview}
              onClick={() => {
                if (splitAt === null) return;
                dispatch({
                  type: 'comment/split',
                  commentId: comment.id,
                  textOffset: splitAt,
                  at: now(),
                });
                cancel();
              }}
            >
              여기서 나누기
            </button>
            <button type="button" className="btn small" onClick={cancel}>
              취소
            </button>
          </>
        )}
        {mode === 'confirm-delete' && (
          <>
            <span className="small warn">
              {hasRecord
                ? '판정 기록도 함께 삭제됩니다(변경 이력에는 남음). 삭제할까요?'
                : '이 지적사항을 삭제할까요?'}
            </span>
            <button
              type="button"
              className="btn small danger"
              autoFocus
              onClick={() => {
                const removed = caseFile.findings.filter((f) => f.commentId === comment.id);
                dispatch({ type: 'comment/delete', commentId: comment.id, at: now() });
                onDeleted(comment, removed);
              }}
            >
              삭제
            </button>
            <button type="button" className="btn small" onClick={cancel}>
              취소
            </button>
          </>
        )}
      </div>
    </li>
  );
}
