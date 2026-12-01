import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { CaseSummary } from '../../types/case';
import { listCaseSummaries, saveCase } from '../../lib/storage/db';
import { parseCaseFile } from '../../lib/storage/caseFile';

/** 화면 1 — 작업 목록 (PLAN 3절). 세부 기능(바로가기, 삭제 등)은 이후 단계에서 채운다. */
export function CaseListPage() {
  const navigate = useNavigate();
  const [cases, setCases] = useState<CaseSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    listCaseSummaries()
      .then(setCases)
      .catch(() => {
        setCases([]);
        setError(
          '이 브라우저의 저장소(IndexedDB)를 열 수 없습니다. 시크릿 창이 아닌지 확인하세요.',
        );
      });
  }, []);

  async function importFile(file: File) {
    setError(null);
    const result = parseCaseFile(await file.text());
    if (!result.ok) {
      setError(result.error);
      return;
    }
    await saveCase(result.case);
    navigate(`/case/${result.case.id}/review`);
  }

  return (
    <section
      className="page"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const f = e.dataTransfer.files[0];
        if (f) void importFile(f);
      }}
    >
      <div className="page-head">
        <h1>작업 목록</h1>
        <div className="actions">
          <button className="btn" onClick={() => fileInput.current?.click()}>
            작업 파일 불러오기(.json)
          </button>
          <Link to="/new" className="btn primary">
            새 작업
          </Link>
        </div>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void importFile(f);
            e.target.value = '';
          }}
        />
      </div>

      {error && <p className="error">{error}</p>}

      {cases === null ? (
        <p className="muted">불러오는 중…</p>
      ) : cases.length === 0 ? (
        <div className="empty">
          <p>아직 작업이 없습니다.</p>
          <p className="muted">
            <b>새 작업</b>을 눌러 원고와 심사의견을 열거나, 이전에 내보낸 작업 파일(.json)을 이
            화면에 끌어다 놓으세요.
          </p>
          <Link to="/new" className="btn primary">
            새 작업
          </Link>
        </div>
      ) : (
        <table className="case-table">
          <thead>
            <tr>
              <th>원고번호</th>
              <th>제목</th>
              <th>라운드</th>
              <th>진행률</th>
              <th>최근 수정</th>
            </tr>
          </thead>
          <tbody>
            {cases.map((c) => (
              <tr key={c.id} onClick={() => navigate(`/case/${c.id}`)} className="clickable">
                <td>{c.manuscriptNo}</td>
                <td className="truncate">{c.title}</td>
                <td>R{c.round}</td>
                <td>
                  {c.reviewedFindings}/{c.totalFindings}
                </td>
                <td className="muted">{new Date(c.updatedAt).toLocaleString('ko-KR')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
