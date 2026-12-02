import type { ReportItem, ReportModel } from '../../lib/report/reportModel';
import { REPORT_STRINGS } from '../../lib/report/i18n';
import { VERDICT_META } from '../../lib/verdict';
import { itemPlainText } from '../../lib/report/reportText';
import { CopyButton } from './CopyButton';

/**
 * 리포트 미리보기 — 인쇄(→ PDF) 때는 이 부분만 출력된다. Word 와 같은 구성·순서.
 * 지적사항·근거 문안마다 복사 버튼(인쇄 제외) — 투고시스템 양식에 맞춰 골라 붙여 넣도록.
 */
export function ReportPreview({ model, draft }: { model: ReportModel; draft: string }) {
  const s = REPORT_STRINGS[model.lang];
  return (
    <article className="report-doc" lang={model.lang}>
      <h1>{s.title}</h1>
      <dl className="report-meta">
        <dt>{s.manuscriptNo}</dt>
        <dd>{model.manuscriptNo || s.none}</dd>
        <dt>{s.manuscriptTitle}</dt>
        <dd>{model.title || s.none}</dd>
        <dt>{s.round}</dt>
        <dd>R{model.round}</dd>
        <dt>{s.date}</dt>
        <dd>{model.date}</dd>
      </dl>
      <p className="report-scope">{s.scope}</p>

      <h2>{s.summary}</h2>
      <ul className="report-counts">
        {(['exact_match', 'partial_match', 'mismatch', 'not_applicable'] as const)
          .filter((v) => v !== 'not_applicable' || model.counts[v] > 0)
          .map((v) => (
            <li key={v}>
              <span className="swatch" style={{ background: `var(${VERDICT_META[v].cssVar})` }} />
              {s.verdicts[v]}: <b>{model.counts[v]}</b>
            </li>
          ))}
      </ul>

      <Section title={s.matchedSection} lead={s.matchedLead} items={model.matched} model={model} />
      <Section
        title={s.mismatchedSection}
        lead={s.mismatchedLead}
        items={model.mismatched}
        model={model}
      />
      <Section title={s.naSection} lead={s.naLead} items={model.notApplicable} model={model} />

      <h2 className="with-copy">
        {s.draftSection} <CopyButton text={() => draft.trim()} />
      </h2>
      <div className="report-draft">{draft}</div>
    </article>
  );
}

function Section({
  title,
  lead,
  items,
  model,
}: {
  title: string;
  lead: string;
  items: ReportItem[];
  model: ReportModel;
}) {
  if (items.length === 0) return null;
  const s = REPORT_STRINGS[model.lang];
  return (
    <section>
      <h2>{title}</h2>
      <p className="report-lead">{lead}</p>
      {items.map((it) => (
        <div key={it.commentId} className="report-item">
          <h3 className="with-copy">
            <span>
              {s.reviewer(it.reviewerNo)} · {it.label} —{' '}
              <span style={{ color: `var(${VERDICT_META[it.verdict].cssVar})` }}>
                {s.verdicts[it.verdict]}
              </span>
            </span>
            <CopyButton text={() => itemPlainText(model, it)} />
          </h3>
          <blockquote className="raw-text">{it.commentText}</blockquote>
          {it.evidence.length > 0 ? (
            <div>
              <b>{s.evidence}</b>
              <ul>
                {it.evidence.map((e, i) => (
                  <li key={i}>
                    “{e.quote}” <span className="muted">({e.location})</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            it.noEvidenceTerms && (
              <p>
                <b>{s.evidence}:</b> {s.noEvidence(it.noEvidenceTerms.join(', ') || s.none)}
              </p>
            )
          )}
          <p>
            <b>{s.note}:</b> {it.note || s.none}
          </p>
        </div>
      ))}
    </section>
  );
}
