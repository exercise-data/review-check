import { useContext, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { REVIEWER_NOS } from '../../types/case';
import { createCase } from '../../state/caseModel';
import { saveCase } from '../../lib/storage/db';
import { CaseContext } from '../../state/caseContext';

/**
 * 화면 2 — 파일 열기 (F1, PLAN 4절).
 * 1단계: 원고번호·제목으로 작업을 만들고 다음 단계로 이동하는 뼈대.
 * 파일 슬롯(드래그 앤 드롭, PDF.js/mammoth 읽기)은 2단계에서 구현한다.
 */
export function FileOpenPage() {
  const navigate = useNavigate();
  const existing = useContext(CaseContext); // /case/:id/files 에서 열렸으면 기존 작업
  const [manuscriptNo, setManuscriptNo] = useState('');
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!manuscriptNo.trim()) return;
    setBusy(true);
    const c = createCase({ manuscriptNo, title }, new Date().toISOString());
    await saveCase(c);
    navigate(`/case/${c.id}/comments`);
  }

  return (
    <section className="page">
      <h1>파일 열기</h1>
      <p className="notice">
        🔒 원고와 심사의견은 이 브라우저 메모리에서만 읽습니다. 서버 업로드나 외부 전송은 없습니다.
      </p>

      {!existing && (
        <form className="form" onSubmit={onSubmit}>
          <label>
            원고번호 <span className="req">*</span>
            <input
              value={manuscriptNo}
              onChange={(e) => setManuscriptNo(e.target.value)}
              placeholder="예: JNL-2026-0123"
              required
              autoFocus
            />
          </label>
          <label>
            제목
            <input value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <button className="btn primary" disabled={busy || !manuscriptNo.trim()}>
            작업 만들기
          </button>
        </form>
      )}

      <div className="slots">
        <div className="slot placeholder">
          <strong>원고</strong> (PDF·Word 1개)
          <p className="muted">파일 열기는 다음 단계(2단계)에서 연결됩니다.</p>
        </div>
        {REVIEWER_NOS.map((n) => (
          <div key={n} className="slot placeholder">
            <strong>심사자 {n}</strong> (PDF)
            <p className="muted">비워 두고 진행할 수 있습니다.</p>
          </div>
        ))}
      </div>
    </section>
  );
}
