import { useEffect, useState, useSyncExternalStore } from 'react';
import { useCase } from '../../state/caseContext';
import { koEnTranslationStore } from '../../lib/translate/translator';
import type { ReportItem, ReportModel } from '../../lib/report/reportModel';

const now = () => new Date().toISOString();

/**
 * 영문 리포트(제출용) — 편집위원이 한국어로 쓴 의견의 영어 문안.
 * 브라우저 내장 번역(한국어→영어, 이 컴퓨터 안)으로 초안을 만들고 편집위원이 고친다.
 * 번역은 의견을 옮길 뿐 판정·근거를 바꾸지 않는다. 결과는 작업 파일 noteTranslations 에 저장.
 */
export function NoteTranslations({ model }: { model: ReportModel }) {
  const { caseFile, dispatch } = useCase();
  const status = useSyncExternalStore(
    koEnTranslationStore.subscribe,
    koEnTranslationStore.getStatus,
  );
  const progress = useSyncExternalStore(
    koEnTranslationStore.subscribe,
    koEnTranslationStore.getProgress,
  );
  const [running, setRunning] = useState(false);
  const [failed, setFailed] = useState<string[]>([]);

  useEffect(() => {
    void koEnTranslationStore.check();
  }, []);

  const items = [...model.matched, ...model.mismatched, ...model.notApplicable]
    .filter((i) => i.noteTranslation !== null)
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
  if (items.length === 0) return null;

  const todo = items.filter((i) => i.noteTranslation !== 'translated');

  const save = (it: ReportItem, text: string, machine: boolean) =>
    dispatch({
      type: 'report/setNoteTranslation',
      findingId: it.findingId,
      translation: { source: it.noteSource, text, machine, updatedAt: now() },
      at: now(),
    });

  const translate = async (targets: ReportItem[]) => {
    setRunning(true);
    setFailed([]);
    const bad: string[] = [];
    for (const it of targets) {
      try {
        save(it, await koEnTranslationStore.translate(it.noteSource), true);
      } catch {
        bad.push(it.label);
      }
    }
    setFailed(bad);
    setRunning(false);
  };

  const ready = status === 'ready';

  return (
    <div className="note-translations">
      <h2>제출용 영어 의견</h2>
      <p className="muted small">
        한국어로 쓴 편집위원 의견은 영문 리포트에 아래 영어 문안으로 들어갑니다. 브라우저 내장
        번역으로 <b>이 컴퓨터 안에서</b> 초안을 만든 뒤 고치세요(외부로 전송하지 않음). 판정·근거는
        바뀌지 않습니다.
      </p>

      <div className="nt-actions">
        {status === 'unsupported' || status === 'unavailable' ? (
          <span className="warn small">
            이 브라우저는 내장 번역(한국어→영어)을 지원하지 않습니다. Chrome·Edge 최신 버전을 쓰거나
            아래 칸에 영어 문안을 직접 입력하세요.
          </span>
        ) : status === 'downloadable' ? (
          <button
            type="button"
            className="btn small"
            onClick={() => void koEnTranslationStore.enable()}
            title="브라우저가 번역 모델을 한 번 내려받습니다. 의견 내용은 전송되지 않습니다."
          >
            영어 번역 켜기
          </button>
        ) : status === 'downloading' ? (
          <span className="muted small">
            번역 모델 준비 중… {progress > 0 && `${Math.round(progress * 100)}%`}
          </span>
        ) : status === 'error' ? (
          <button
            type="button"
            className="btn small"
            onClick={() => void koEnTranslationStore.enable()}
          >
            번역 모델 다시 준비
          </button>
        ) : null}
        <button
          type="button"
          className="btn small primary"
          disabled={!ready || running || todo.length === 0}
          onClick={() => void translate(todo)}
        >
          {running
            ? '변환 중…'
            : todo.length > 0
              ? `한국어 의견 ${todo.length}건 영어로 변환`
              : '모두 영어 문안 있음'}
        </button>
        {failed.length > 0 && (
          <span className="warn small">변환하지 못한 항목: {failed.join(', ')}</span>
        )}
      </div>

      <ol className="nt-list">
        {items.map((it) => {
          const t = caseFile.noteTranslations?.[it.findingId];
          return (
            <li key={it.findingId}>
              <div className="nt-head small">
                <b>{it.label}</b>{' '}
                {it.noteTranslation === 'missing' && (
                  <span className="badge warn">영어 문안 없음</span>
                )}
                {it.noteTranslation === 'stale' && (
                  <span className="badge warn">의견이 바뀜 — 다시 변환 필요</span>
                )}
                {it.noteTranslation === 'translated' && t?.machine && (
                  <span className="badge muted">기계 번역 초안 — 확인 후 고치세요</span>
                )}
                {it.noteTranslation === 'translated' && t && !t.machine && (
                  <span className="badge ok">편집위원 확인</span>
                )}
                <button
                  type="button"
                  className="btn small"
                  disabled={!ready || running}
                  onClick={() => void translate([it])}
                >
                  {t ? '다시 변환' : '변환'}
                </button>
              </div>
              <p className="nt-source small">{it.noteSource}</p>
              <textarea
                className="nt-text"
                rows={3}
                lang="en"
                placeholder="English text for the submitted report"
                value={t?.text ?? ''}
                onChange={(e) => save(it, e.target.value, false)}
              />
            </li>
          );
        })}
      </ol>
    </div>
  );
}
