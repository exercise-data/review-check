import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import type { CaseFile, CaseSummary } from '../../types/case';
import {
  deleteCase,
  listCaseSummaries,
  listDocuments,
  loadCase,
  saveCase,
  saveDocument,
  type StoredDocument,
} from '../../lib/storage/db';
import { parseCaseFile } from '../../lib/storage/caseFile';
import { exportCaseFile, forgetExport } from '../../lib/storage/exportLog';
import { forgetCasePrefs } from '../../lib/storage/casePrefs';
import { asImportedCopy, summarize } from '../../state/caseModel';

const UNDO_MS = 15_000;
const fmt = (iso: string) => new Date(iso).toLocaleString('ko-KR');

interface ImportConflict {
  incoming: CaseFile;
  existing: CaseFile;
}

interface Deleted {
  caseFile: CaseFile;
  documents: StoredDocument[];
}

/** 화면 1 — 작업 목록 (PLAN 3절, F9 불러오기·결정 후 삭제) */
export function CaseListPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [cases, setCases] = useState<CaseSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [conflict, setConflict] = useState<ImportConflict | null>(null);
  const [toDelete, setToDelete] = useState<CaseSummary | null>(null);
  const [deleted, setDeleted] = useState<Deleted | null>(null);
  const undoTimer = useRef<number | undefined>(undefined);
  const fileInput = useRef<HTMLInputElement>(null);

  const refresh = useCallback(
    () =>
      listCaseSummaries()
        .then(setCases)
        .catch(() => {
          setCases([]);
          setError(
            '이 브라우저의 저장소(IndexedDB)를 열 수 없습니다. 시크릿 창이 아닌지 확인하세요.',
          );
        }),
    [],
  );

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // 작업 화면의 '삭제'는 ?delete=ID 로 이곳에 와서 같은 확인 절차를 거친다
  const deleteParam = params.get('delete');
  const deleteTarget =
    toDelete ?? (deleteParam ? (cases?.find((c) => c.id === deleteParam) ?? null) : null);
  const closeDelete = () => {
    setToDelete(null);
    if (deleteParam) setParams({}, { replace: true });
  };

  useEffect(() => () => window.clearTimeout(undoTimer.current), []);

  async function importFile(file: File) {
    setError(null);
    const result = parseCaseFile(await file.text());
    if (!result.ok) {
      setError(result.error);
      return;
    }
    const existing = await loadCase(result.case.id);
    if (existing) {
      setConflict({ incoming: result.case, existing });
      return;
    }
    await finishImport(result.case);
  }

  async function finishImport(c: CaseFile) {
    setConflict(null);
    await saveCase(c);
    navigate(`/case/${c.id}/review`);
  }

  async function confirmDelete(s: CaseSummary) {
    closeDelete();
    const [caseFile, documents] = await Promise.all([loadCase(s.id), listDocuments(s.id)]);
    await deleteCase(s.id);
    await refresh();
    if (!caseFile) return;
    window.clearTimeout(undoTimer.current);
    setDeleted({ caseFile, documents });
    // 되돌리기 시간이 지나면 메모리에 들고 있던 사본도 놓아 준다
    undoTimer.current = window.setTimeout(() => {
      setDeleted(null);
      forgetExport(s.id);
      forgetCasePrefs(s.id);
    }, UNDO_MS);
  }

  async function undoDelete() {
    if (!deleted) return;
    window.clearTimeout(undoTimer.current);
    await saveCase(deleted.caseFile);
    await Promise.all(deleted.documents.map((d) => saveDocument(d)));
    setDeleted(null);
    await refresh();
  }

  async function exportById(id: string) {
    const c = await loadCase(id);
    if (c) exportCaseFile(c);
  }

  return (
    <section
      className={`page${dragOver ? ' drag-over' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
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
          <Link to="/new" className={`btn ${cases?.length === 0 ? '' : 'primary'}`}>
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
      <p className="muted small">
        작업은 이 브라우저에만 저장됩니다. 브라우저 데이터를 지우면 사라지므로 작업 중간중간{' '}
        <b>작업 파일 내보내기</b>로 백업하세요. 백업 파일(.json)은 이 화면에 끌어다 놓아 불러올 수
        있습니다.
      </p>

      {error && <p className="error">{error}</p>}

      {deleted && (
        <div className="undo-toast" role="status">
          작업 {deleted.caseFile.manuscript.manuscriptNo || '(원고번호 없음)'}을(를) 삭제했습니다.
          <button type="button" className="btn small" onClick={() => void undoDelete()}>
            되돌리기
          </button>
        </div>
      )}

      {conflict && (
        <ConflictDialog
          conflict={conflict}
          onOverwrite={() => void finishImport(conflict.incoming)}
          onCopy={() =>
            void finishImport(asImportedCopy(conflict.incoming, new Date().toISOString()))
          }
          onCancel={() => setConflict(null)}
        />
      )}

      {deleteTarget && (
        <div className="modal-backdrop">
          <div className="modal" role="alertdialog" aria-modal="true" aria-labelledby="del-title">
            <h2 id="del-title">작업을 삭제할까요?</h2>
            <p>
              <b>{deleteTarget.manuscriptNo || '(원고번호 없음)'}</b> R{deleteTarget.round} —{' '}
              {deleteTarget.title}
            </p>
            <p className="small">
              이 브라우저에서 판정 기록과 원고·심사의견 파일(추출 텍스트 포함)이 모두 지워집니다.
              이미 내보낸 작업 파일(.json)이나 컴퓨터의 원본 파일은 지워지지 않습니다. 삭제 후{' '}
              {UNDO_MS / 1000}초 동안은 되돌릴 수 있습니다.
            </p>
            <div className="actions">
              <button
                type="button"
                className="btn danger"
                autoFocus
                onClick={() => void confirmDelete(deleteTarget)}
              >
                삭제
              </button>
              <button type="button" className="btn" onClick={closeDelete}>
                취소
              </button>
            </div>
          </div>
        </div>
      )}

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
              <th>진행률 (검토 완료/전체)</th>
              <th>최근 수정</th>
              <th aria-label="작업" />
            </tr>
          </thead>
          <tbody>
            {cases.map((c) => {
              const done = c.totalFindings > 0 && c.reviewedFindings === c.totalFindings;
              return (
                <tr key={c.id} onClick={() => navigate(`/case/${c.id}`)} className="clickable">
                  <td>{c.manuscriptNo || <span className="muted">(없음)</span>}</td>
                  <td className="truncate">{c.title}</td>
                  <td>R{c.round}</td>
                  <td>
                    <span className="progress-cell">
                      <progress max={c.totalFindings || 1} value={c.reviewedFindings} />
                      {c.reviewedFindings}/{c.totalFindings}
                    </span>
                  </td>
                  <td className="muted">{fmt(c.updatedAt)}</td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <span className="row-actions">
                      {done && (
                        <Link to={`/case/${c.id}/report`} className="btn small primary">
                          리포트
                        </Link>
                      )}
                      <button
                        type="button"
                        className="btn small"
                        onClick={() => void exportById(c.id)}
                      >
                        내보내기
                      </button>
                      <button type="button" className="btn small" onClick={() => setToDelete(c)}>
                        삭제
                      </button>
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}

function ConflictDialog({
  conflict,
  onOverwrite,
  onCopy,
  onCancel,
}: {
  conflict: ImportConflict;
  onOverwrite: () => void;
  onCopy: () => void;
  onCancel: () => void;
}) {
  const a = summarize(conflict.existing);
  const b = summarize(conflict.incoming);
  const fileIsOlder = Date.parse(b.updatedAt) < Date.parse(a.updatedAt);
  return (
    <div className="modal-backdrop">
      <div className="modal" role="alertdialog" aria-modal="true" aria-labelledby="imp-title">
        <h2 id="imp-title">이 브라우저에 같은 작업이 있습니다</h2>
        <table className="compare">
          <thead>
            <tr>
              <th />
              <th>이 브라우저</th>
              <th>불러온 파일</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th>최근 수정</th>
              <td>{fmt(a.updatedAt)}</td>
              <td>{fmt(b.updatedAt)}</td>
            </tr>
            <tr>
              <th>검토 완료</th>
              <td>
                {a.reviewedFindings}/{a.totalFindings}
              </td>
              <td>
                {b.reviewedFindings}/{b.totalFindings}
              </td>
            </tr>
          </tbody>
        </table>
        {fileIsOlder && (
          <p className="warn small">불러온 파일이 이 브라우저의 작업보다 오래되었습니다.</p>
        )}
        <p className="small muted">
          덮어쓰면 이 브라우저의 기록이 파일 내용으로 바뀝니다(원고·심사의견 파일은 그대로 유지).
          사본으로 불러오면 별도 작업이 되며, 사본에서는 원고 파일을 다시 열어야 합니다.
        </p>
        <div className="actions">
          <button
            type="button"
            className={`btn ${fileIsOlder ? '' : 'primary'}`}
            onClick={onOverwrite}
          >
            파일로 덮어쓰기
          </button>
          <button type="button" className="btn" onClick={onCopy}>
            사본으로 불러오기
          </button>
          <button type="button" className="btn" onClick={onCancel}>
            취소
          </button>
        </div>
      </div>
    </div>
  );
}
