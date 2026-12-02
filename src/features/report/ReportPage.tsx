import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { ReportLanguage } from '../../types/case';
import { useCase, useSettings } from '../../state/caseContext';
import { buildReport, checkGate, draftText } from '../../lib/report/reportModel';
import { reportDocxBlob } from '../../lib/report/reportDocx';
import { MISSING_LABEL } from '../../state/reviewRules';
import { VERDICT_META } from '../../lib/verdict';
import { safeFileName, saveBlob } from '../../lib/download';
import { ReportPreview } from './ReportPreview';
import { NoteTranslations } from './NoteTranslations';
import { copyText } from '../../lib/clipboard';
import { reportPlainText } from '../../lib/report/reportText';
import { lastReportLanguage, rememberReportLanguage } from '../../lib/storage/casePrefs';

const now = () => new Date().toISOString();
const today = () => new Date().toLocaleDateString('sv-SE'); // YYYY-MM-DD (로컬 날짜)

type ExportKind = 'word' | 'print' | 'copy';

/**
 * 화면 5 — 리포트 (F8). 누락 경고(게이트) → 언어 선택 → 근거 문안 편집 → 미리보기 → Word/PDF 저장.
 * 리포트에는 검토 완료로 표시한 판정만 들어간다.
 */
export function ReportPage() {
  const { caseFile, dispatch } = useCase();
  const { settings } = useSettings();
  // 리포트 기본 언어는 국문(설정값, 2026-12-02 결정). 제출용은 영문을 골라 의견을 영어로 변환한다.
  // 이 작업에서 마지막으로 고른 언어를 기억한다(작업별, 이 브라우저에만)
  const [lang, setLangState] = useState<ReportLanguage | null>(
    () => lastReportLanguage(caseFile.id) ?? settings.defaultReportLanguage,
  );
  const setLang = (l: ReportLanguage) => {
    setLangState(l);
    rememberReportLanguage(caseFile.id, l);
  };
  const [pending, setPending] = useState<ExportKind | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const gate = useMemo(() => checkGate(caseFile), [caseFile]);
  const date = today();
  const model = useMemo(
    () => (lang ? buildReport(caseFile, lang, date) : null),
    [caseFile, lang, date],
  );
  const generated = useMemo(() => (model ? draftText(model) : ''), [model]);
  const stored = lang ? caseFile.reportDrafts?.[lang] : undefined;
  const draft = stored?.text ?? generated;
  const stale = stored !== undefined && stored.generatedFrom !== generated;
  const includedMissing = gate.missing.filter((m) => m.included);

  const doExport = async (kind: ExportKind) => {
    setPending(null);
    if (!model) return;
    if (kind === 'print') {
      window.print();
      return;
    }
    if (kind === 'copy') {
      // 투고시스템 양식에 맞춰 붙여 넣고 편집하도록 리포트 전체를 일반 텍스트로(이 컴퓨터 클립보드)
      setError(null);
      try {
        await copyText(reportPlainText(model, draft));
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      } catch {
        setError('클립보드에 복사하지 못했습니다. 미리보기에서 직접 선택해 복사하세요.');
      }
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const blob = await reportDocxBlob(model, draft);
      saveBlob(
        blob,
        `${safeFileName(model.manuscriptNo)}_R${model.round}_report_${model.lang}.docx`,
      );
    } catch {
      setError('Word 파일을 만들지 못했습니다. 인쇄·PDF 저장을 이용하세요.');
    } finally {
      setBusy(false);
    }
  };

  // 누락이 있으면 한 번 더 확인 (PLAN 9절: 경고 무시하고 생성할지 확인)
  const untranslated = model?.untranslated ?? [];
  const requestExport = (kind: ExportKind) => {
    if (gate.missing.length > 0 || untranslated.length > 0) setPending(kind);
    else void doExport(kind);
  };

  return (
    <section className="page wide report-page">
      <div className="page-head no-print">
        <h1>리포트</h1>
        <div className="actions">
          <fieldset className="lang-choice">
            <legend className="small muted">리포트 언어</legend>
            {(['ko', 'en'] as const).map((l) => (
              <label key={l}>
                <input
                  type="radio"
                  name="report-lang"
                  checked={lang === l}
                  onChange={() => setLang(l)}
                />
                {l === 'ko' ? '국문' : '영문(제출용)'}
              </label>
            ))}
          </fieldset>
          <button
            type="button"
            className="btn"
            disabled={!model || model.includedCount === 0}
            onClick={() => requestExport('copy')}
            title="리포트 전체를 일반 텍스트로 복사합니다 — 투고시스템 양식에 맞춰 붙여 넣고 편집하세요. 지적사항별 복사는 미리보기에서."
          >
            {copied ? '복사됨 ✓' : '텍스트로 복사'}
          </button>
          <button
            type="button"
            className="btn primary"
            disabled={!model || model.includedCount === 0 || busy}
            onClick={() => requestExport('word')}
          >
            {busy ? 'Word 만드는 중…' : 'Word로 저장'}
          </button>
          <button
            type="button"
            className="btn"
            disabled={!model || model.includedCount === 0}
            onClick={() => requestExport('print')}
            title="브라우저 인쇄 창에서 'PDF로 저장'을 고르세요"
          >
            인쇄·PDF로 저장
          </button>
        </div>
      </div>

      {pending && (
        <div className="gate-confirm no-print" role="alertdialog" aria-label="누락 경고 확인">
          <span>
            {gate.missing.length > 0 && (
              <>
                근거 또는 의견이 빈 '부분만 일치'·'다름' 항목이 {gate.missing.length}건 있습니다
                {includedMissing.length > 0 && ` (리포트 포함 ${includedMissing.length}건)`}.{' '}
              </>
            )}
            {untranslated.length > 0 && (
              <>
                영어 문안이 없거나 의견이 바뀐 항목({untranslated.join(', ')})은 한국어 의견이
                그대로 들어갑니다.{' '}
              </>
            )}
            그래도 저장할까요?
          </span>
          <button
            type="button"
            className="btn small primary"
            onClick={() => void doExport(pending)}
          >
            그래도 저장
          </button>
          <button type="button" className="btn small" onClick={() => setPending(null)}>
            취소하고 채우기
          </button>
        </div>
      )}
      {error && <p className="error no-print">{error}</p>}

      <GatePanel gate={gate} totalComments={caseFile.comments.length} />

      {!lang ? (
        <div className="empty no-print">
          <p>리포트 언어를 고르세요.</p>
          <p className="muted">
            국문(기본)과 영문(제출용 — 한국어 의견을 영어로 변환) 중 이번 리포트에 쓸 언어를 위에서
            고르면 미리보기가 만들어집니다.
          </p>
        </div>
      ) : model && model.includedCount === 0 ? (
        <div className="empty no-print">
          <p>리포트에 넣을 판정이 없습니다.</p>
          <p className="muted">
            리포트에는 상세 검토에서 <b>검토 완료</b>로 표시한 판정만 들어갑니다.
          </p>
          <Link to="../review" className="btn primary">
            상세 검토로
          </Link>
        </div>
      ) : (
        model && (
          <div className="report-columns">
            <div className="report-editor no-print">
              {lang === 'en' && <NoteTranslations model={model} />}
              <h2>'수정후 재심사' 근거 문안</h2>
              <p className="muted small">
                판정·근거·의견으로 만든 초안입니다. 자유롭게 고치세요 — 고친 내용은 자동 저장되고
                리포트에 그대로 들어갑니다.
              </p>
              {stale && (
                <p className="warn small">
                  문안을 고친 뒤 판정 기록이 바뀌었습니다. 필요하면 초안을 다시 만드세요.
                </p>
              )}
              <textarea
                className="draft-text"
                value={draft}
                rows={18}
                onChange={(e) =>
                  dispatch({
                    type: 'report/setDraft',
                    lang,
                    draft: {
                      text: e.target.value,
                      generatedFrom: stored?.generatedFrom ?? generated,
                      updatedAt: now(),
                    },
                    at: now(),
                  })
                }
              />
              {stored && (
                <ResetDraft
                  onReset={() =>
                    dispatch({ type: 'report/setDraft', lang, draft: null, at: now() })
                  }
                />
              )}
            </div>
            <div className="report-preview">
              <p className="muted small no-print">
                미리보기 — 검토 완료 {model.includedCount}건 / 전체 {model.totalComments}건
              </p>
              <ReportPreview model={model} draft={draft} />
            </div>
          </div>
        )
      )}
    </section>
  );
}

function ResetDraft({ onReset }: { onReset: () => void }) {
  const [confirm, setConfirm] = useState(false);
  return confirm ? (
    <p className="small">
      고친 문안을 버리고 자동 초안으로 되돌릴까요?{' '}
      <button type="button" className="btn small danger" onClick={onReset}>
        되돌리기
      </button>{' '}
      <button type="button" className="btn small" onClick={() => setConfirm(false)}>
        취소
      </button>
    </p>
  ) : (
    <button type="button" className="btn small" onClick={() => setConfirm(true)}>
      초안 다시 만들기
    </button>
  );
}

/** 리포트 게이트 — 누락 항목과 리포트에서 빠지는 항목 (PLAN 8절) */
function GatePanel({
  gate,
  totalComments,
}: {
  gate: ReturnType<typeof checkGate>;
  totalComments: number;
}) {
  if (gate.missing.length === 0 && gate.excluded.length === 0) {
    return (
      <p className="notice no-print">
        모든 지적사항({totalComments}건)이 검토 완료되었고, 근거·의견 누락이 없습니다.
      </p>
    );
  }
  return (
    <div className="gate-panel no-print">
      {gate.missing.length > 0 && (
        <div className="gate-missing">
          <h2>⚠ 근거 또는 의견이 빈 항목 {gate.missing.length}건</h2>
          <ul>
            {gate.missing.map((m) => (
              <li key={m.commentId}>
                <Link to={`../review?comment=${encodeURIComponent(m.commentId)}`}>
                  <b>{m.label}</b>
                </Link>{' '}
                <span style={{ color: `var(${VERDICT_META[m.verdict].cssVar})` }}>
                  {VERDICT_META[m.verdict].label}
                </span>{' '}
                — {m.missing.map((x) => MISSING_LABEL[x]).join(', ')}
                {!m.included && <span className="muted small"> (검토 미완료 — 리포트 제외)</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {gate.excluded.length > 0 && (
        <p className="small">
          <b>검토 완료로 표시하지 않은 {gate.excluded.length}건</b>은 리포트에서 자동으로 제외됩니다
          ({gate.excluded.map((e) => e.label).join(', ')}).{' '}
          <Link to="../review?unreviewed=1">검토 미완료만 보기</Link>
        </p>
      )}
    </div>
  );
}
