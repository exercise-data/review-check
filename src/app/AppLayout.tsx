import { Link, Outlet } from 'react-router-dom';
import { availableVerdicts, VERDICT_META } from '../lib/verdict';
import { useSettings } from '../state/caseContext';

export function AppLayout() {
  const { settings } = useSettings();
  const legend = availableVerdicts(settings.enableNotApplicable);

  return (
    <div className="app">
      <header className="app-header">
        <Link to="/" className="brand">
          심사의견 부합도 점검
        </Link>
        <span
          className="privacy-badge"
          title="파일과 추출 텍스트, 판정 기록은 모두 이 브라우저 안에서만 처리·저장됩니다."
        >
          🔒 파일은 이 컴퓨터 밖으로 전송되지 않습니다
        </span>
        <ul className="legend" aria-label="판정 범례">
          {legend.map((v) => (
            <li key={v} title={VERDICT_META[v].definition}>
              <span className="swatch" style={{ background: `var(${VERDICT_META[v].cssVar})` }} />
              {VERDICT_META[v].label}
            </li>
          ))}
        </ul>
      </header>
      <main className="app-main">
        <Outlet />
      </main>
    </div>
  );
}
