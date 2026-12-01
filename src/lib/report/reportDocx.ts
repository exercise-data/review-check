import type { Document as DocxDocument } from 'docx';
import { REPORT_STRINGS } from './i18n';
import type { ReportItem, ReportModel } from './reportModel';

/**
 * 리포트 → Word(.docx). docx 라이브러리는 브라우저 안에서 파일을 만들며, 처음 쓸 때만 불러온다.
 * 미리보기(ReportPreview)와 같은 모델·같은 순서로 그린다.
 */
export async function buildReportDocx(m: ReportModel, draft: string): Promise<DocxDocument> {
  const { Document, HeadingLevel, Paragraph, TextRun } = await import('docx');
  const s = REPORT_STRINGS[m.lang];
  const children: InstanceType<typeof Paragraph>[] = [];
  const p = (text: string, opts: { bold?: boolean; italics?: boolean; color?: string } = {}) =>
    new Paragraph({ children: [new TextRun({ text, ...opts })], spacing: { after: 80 } });
  const field = (label: string, value: string) =>
    new Paragraph({
      children: [new TextRun({ text: `${label}: `, bold: true }), new TextRun(value || s.none)],
    });

  children.push(new Paragraph({ text: s.title, heading: HeadingLevel.TITLE }));
  children.push(field(s.manuscriptNo, m.manuscriptNo));
  children.push(field(s.manuscriptTitle, m.title));
  children.push(field(s.round, `R${m.round}`));
  children.push(field(s.date, m.date));
  children.push(p(s.scope, { italics: true, color: '555555' }));

  children.push(new Paragraph({ text: s.summary, heading: HeadingLevel.HEADING_1 }));
  for (const v of ['exact_match', 'partial_match', 'mismatch', 'not_applicable'] as const) {
    if (v === 'not_applicable' && m.counts[v] === 0) continue;
    children.push(
      new Paragraph({ text: `${s.verdicts[v]}: ${m.counts[v]}`, bullet: { level: 0 } }),
    );
  }

  const section = (title: string, lead: string, items: ReportItem[]) => {
    if (items.length === 0) return;
    children.push(new Paragraph({ text: title, heading: HeadingLevel.HEADING_1 }));
    children.push(p(lead, { italics: true }));
    for (const it of items) {
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_3,
          children: [
            new TextRun(`${s.reviewer(it.reviewerNo)} · ${it.label} — `),
            new TextRun({ text: s.verdicts[it.verdict], bold: true }),
          ],
        }),
      );
      children.push(field(s.comment, ''));
      for (const para of it.commentText.split(/\n{2,}/)) {
        children.push(p(para.replace(/\n/g, ' '), { italics: true }));
      }
      if (it.evidence.length > 0) {
        children.push(field(s.evidence, ''));
        for (const e of it.evidence) {
          children.push(
            new Paragraph({
              bullet: { level: 0 },
              children: [
                new TextRun(`“${e.quote}”`),
                new TextRun({ text: ` (${e.location})`, color: '555555' }),
              ],
            }),
          );
        }
      } else if (it.noEvidenceTerms) {
        children.push(field(s.evidence, s.noEvidence(it.noEvidenceTerms.join(', ') || s.none)));
      }
      children.push(field(s.note, it.note));
    }
  };
  section(s.matchedSection, s.matchedLead, m.matched);
  section(s.mismatchedSection, s.mismatchedLead, m.mismatched);
  section(s.naSection, s.naLead, m.notApplicable);

  children.push(new Paragraph({ text: s.draftSection, heading: HeadingLevel.HEADING_1 }));
  for (const line of draft.split('\n')) {
    const bullet = /^\s*-\s+/.test(line);
    children.push(
      bullet
        ? new Paragraph({ text: line.replace(/^\s*-\s+/, ''), bullet: { level: 0 } })
        : p(line),
    );
  }

  return new Document({
    creator: 'review-check',
    title: `${s.title} ${m.manuscriptNo}`,
    styles: {
      default: {
        document: { run: { font: m.lang === 'ko' ? 'Malgun Gothic' : 'Calibri', size: 22 } },
      },
    },
    sections: [{ children }],
  });
}

export async function reportDocxBlob(m: ReportModel, draft: string): Promise<Blob> {
  const { Packer } = await import('docx');
  return Packer.toBlob(await buildReportDocx(m, draft));
}
