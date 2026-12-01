import { Link } from 'react-router-dom';
import { useCase } from '../../state/caseContext';

/** 화면 3 — 지적사항 정리 (F3·F4, PLAN 6절). 3단계에서 자동 분리·합치기·나누기·삭제를 구현한다. */
export function CommentSplitPage() {
  const { caseFile } = useCase();

  if (caseFile.comments.length === 0) {
    return (
      <section className="page">
        <h1>지적사항 정리</h1>
        <div className="empty">
          <p>아직 분리된 지적사항이 없습니다.</p>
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

  return (
    <section className="page">
      <h1>지적사항 정리</h1>
      <ol className="comment-list">
        {caseFile.comments.map((c) => (
          <li key={c.id} className="card">
            <div className="muted">심사자 {c.reviewerNo}</div>
            <p className="raw-text">{c.text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
