import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate, useParams } from 'react-router-dom';
import type { CaseFile } from '../types/case';
import { loadCase } from '../lib/storage/db';
import { exportCaseFile, exportReminder, lastExportedAt } from '../lib/storage/exportLog';
import { CaseProvider } from '../state/CaseProvider';
import { useCase, type SaveStatus } from '../state/caseContext';

type LoadState =
  { status: 'loading' } | { status: 'missing' } | { status: 'ready'; case: CaseFile };

/** /case/:caseId — IndexedDB 에서 작업을 읽어 하위 화면에 제공 */
export function CaseLayout() {
  const { caseId } = useParams();
  const [load, setLoad] = useState<LoadState>({ status: 'loading' });

  useEffect(() => {
    if (!caseId) return;
    let alive = true;
    loadCase(caseId)
      .then((c) => alive && setLoad(c ? { status: 'ready', case: c } : { status: 'missing' }))
      .catch(() => alive && setLoad({ status: 'missing' }));
    return () => {
      alive = false;
    };
  }, [caseId]);

  if (load.status === 'loading') return <p className="muted">작업을 불러오는 중…</p>;
  if (load.status === 'missing') {
    return (
      <div className="empty">
        <p>이 브라우저에서 해당 작업을 찾을 수 없습니다.</p>
        <p className="muted">
          다른 컴퓨터에서 작업했다면, 그곳에서 내보낸 작업 파일(.json)을 작업 목록에서 불러오세요.
        </p>
        <Link to="/" className="btn primary">
          작업 목록으로
        </Link>
      </div>
    );
  }
  return (
    <CaseProvider key={load.case.id} initial={load.case}>
      <CaseHeader />
      <Outlet />
    </CaseProvider>
  );
}

const STEPS = [
  { to: 'files', label: '파일 열기' },
  { to: 'comments', label: '지적사항 정리' },
  { to: 'review', label: '상세 검토' },
  { to: 'report', label: '리포트' },
] as const;

const SAVE_LABEL: Record<SaveStatus, string> = {
  idle: '',
  saving: '저장 중…',
  saved: '저장됨',
  error: '저장 실패 — 작업 파일(.json)로 내보내 두세요',
};

function CaseHeader() {
  const navigate = useNavigate();
  const { caseFile, saveStatus } = useCase();
  const { manuscript, findings } = caseFile;
  const reviewed = findings.filter((f) => f.reviewed).length;
  const [exportedAt, setExportedAt] = useState(() => lastExportedAt(caseFile.id));
  const [nowMs, setNowMs] = useState(() => Date.now());

  // 내보내기 권장 안내를 1분마다 다시 판단
  useEffect(() => {
    const t = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  const reminder = exportReminder(caseFile, exportedAt, nowMs);

  const onExport = () => {
    exportCaseFile(caseFile);
    setExportedAt(lastExportedAt(caseFile.id));
  };

  return (
    <div className="case-header">
      <div className="case-title">
        <strong>{manuscript.manuscriptNo || '(원고번호 없음)'}</strong>
        <span className="muted">R{manuscript.round}</span>
        <span className="truncate">{manuscript.title}</span>
      </div>
      <nav className="stepper" aria-label="작업 단계">
        <Link to="/">작업 목록</Link>
        {STEPS.map((s) => (
          <NavLink key={s.to} to={s.to}>
            {s.label}
          </NavLink>
        ))}
      </nav>
      <div className="case-meta">
        <span className="progress" title="검토 완료 / 전체 지적사항">
          진행 {reviewed}/{findings.length}
        </span>
        <span className={`save-status ${saveStatus}`} role="status">
          {SAVE_LABEL[saveStatus]}
        </span>
        {reminder && (
          <span
            className="export-reminder small"
            title="작업은 이 브라우저에만 저장되어 있어 브라우저 데이터를 지우면 사라집니다."
          >
            {reminder === 'never' ? '아직 백업 안 함' : '백업 이후 변경됨'}
          </span>
        )}
        <button
          type="button"
          className={`btn small ${reminder ? 'primary' : ''}`}
          onClick={onExport}
          title={
            exportedAt
              ? `마지막 내보내기: ${new Date(exportedAt).toLocaleString('ko-KR')}`
              : '작업 파일(.json)로 이 컴퓨터에 백업합니다'
          }
        >
          작업 파일 내보내기
        </button>
        <button
          type="button"
          className="btn small"
          title="결정 후 이 브라우저에서 작업과 원고·심사의견 파일을 지웁니다"
          onClick={() => navigate(`/?delete=${encodeURIComponent(caseFile.id)}`)}
        >
          삭제
        </button>
      </div>
    </div>
  );
}
