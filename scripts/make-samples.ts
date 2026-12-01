// 수동 시험·성능 측정용 가짜 샘플 생성: `npm run samples` → samples/generated/
// 실제 원고·심사의견이 아닌 합성 텍스트다(기밀 자료를 저장소에 넣지 않기 위함).
//  - manuscript-30p.pdf : 30쪽, 왼쪽 여백 줄번호, 절 제목·표/그림 캡션 포함 (성능 목표 측정용)
//  - manuscript.docx    : 같은 내용의 Word 판
//  - review-1..3.pdf    : 번호(1.) / "Comment 1:" / 글머리표 형식의 심사의견
import { mkdirSync, writeFileSync } from 'node:fs';
import { Document, Packer, Paragraph } from 'docx';
import { layoutLines, makePdf, type PdfPageSpec } from '../src/test-utils/minipdf.ts';

const OUT = 'samples/generated';
mkdirSync(OUT, { recursive: true });

const WIDTH = 88; // 한 줄 글자 수 (Helvetica 10pt, 여백 72pt 기준)
const LINES_PER_PAGE = 48;

const FILLER = [
  'Heart rate was recorded continuously using a chest-strap monitor during each session.',
  'Participants were instructed to maintain their habitual diet and to avoid caffeine before testing.',
  'All procedures were approved by the institutional review board and conducted in accordance with the Declaration of Helsinki.',
  'The protocol consisted of a standardized warm-up followed by three incremental stages.',
  'Blood lactate was sampled from the earlobe at the end of each stage.',
  'Ratings of perceived exertion were collected using the Borg 6-20 scale.',
  'Data were screened for outliers and normality prior to the main analyses.',
  'These findings are consistent with previous reports in trained populations.',
  'However, the magnitude of the response varied considerably between individuals.',
  'Future studies should examine whether these adaptations persist after detraining.',
];

function wrap(text: string): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    if ((line + ' ' + word).trim().length > WIDTH) {
      out.push(line.trim());
      line = word;
    } else line += ' ' + word;
  }
  if (line.trim()) out.push(line.trim());
  return out;
}

/** 원고 본문(문단 사이 빈 줄 '') */
function manuscriptParagraphs(): string[] {
  const p: string[] = [];
  const para = (text: string) => p.push(...wrap(text), '');
  const filler = (n: number, seed: number) =>
    para(Array.from({ length: n }, (_, i) => FILLER[(seed + i) % FILLER.length]).join(' '));

  p.push('Abstract', '');
  filler(6, 0);
  p.push('1 Introduction', '');
  for (let i = 0; i < 8; i++) filler(5, i);
  p.push('2 Methods', '', '2.1 Participants', '');
  para(
    'Forty healthy adults (20 men and 20 women; age 24.3 +/- 3.1 years) volunteered. The sample size was calculated a priori using G*Power (effect size f = 0.25, alpha = 0.05, power = 0.80), which indicated a minimum of 36 participants. Inclusion criteria were: no cardiovascular disease, no musculoskeletal injury in the past six months, and regular physical activity of at least 150 min per week.',
  );
  for (let i = 0; i < 4; i++) filler(5, i + 2);
  p.push('2.2 Procedures', '');
  for (let i = 0; i < 10; i++) filler(5, i + 3);
  p.push('2.3 Statistical analysis', '');
  para(
    'A two-way repeated-measures ANOVA (sex x stage) was used for the main analysis. Normality was checked with the Shapiro-Wilk test. Statistical significance was set at p < 0.05.',
  );
  for (let i = 0; i < 4; i++) filler(4, i + 5);
  p.push('3 Results', '');
  for (let i = 0; i < 6; i++) filler(5, i + 1);
  p.push('Table 1. Participant characteristics (mean +/- SD)', '');
  p.push(
    'Variable                Men (n = 20)      Women (n = 20)',
    'Age (years)             24.1 +/- 2.9      24.5 +/- 3.3',
    'HRmax (bpm)             192 +/- 8         189 +/- 9',
    '',
  );
  para('Mean HRmax was 191 bpm in men and 189 bpm in women (Table 1).');
  for (let i = 0; i < 10; i++) filler(5, i + 4);
  p.push('Table 2. Responses to incremental exercise', '');
  for (let i = 0; i < 8; i++) filler(5, i + 6);
  p.push('Figure 1. Heart rate across stages by sex', '');
  p.push('4 Discussion', '');
  for (let i = 0; i < 40; i++) filler(5, i + 7);
  p.push('References', '');
  for (let i = 1; i <= 30; i++)
    para(
      `${i}. Author A, Author B. A placeholder reference title number ${i}. J Synthetic Stud. 2020;${i}:1-10.`,
    );
  return p;
}

// ── 원고 PDF (줄번호) ──
const paras = manuscriptParagraphs();
const pages: PdfPageSpec[] = [];
let lineNo = 1;
for (let start = 0; start < paras.length && pages.length < 30; start += LINES_PER_PAGE) {
  const chunk = paras.slice(start, start + LINES_PER_PAGE);
  pages.push({
    texts: [
      { x: 500, y: 770, text: `Page ${pages.length + 1}`, size: 8 },
      ...layoutLines(chunk, { top: 740, step: 14.5, startLineNo: lineNo }),
    ],
  });
  lineNo += chunk.filter((l) => l !== '').length;
}
// 쪽 수가 모자라면 고찰 문단으로 채워 30쪽을 맞춘다
while (pages.length < 30) {
  const chunk = Array.from(
    { length: LINES_PER_PAGE },
    (_, i) => wrap(FILLER[i % FILLER.length]!)[0]!,
  );
  pages.push({ texts: layoutLines(chunk, { top: 740, step: 14.5, startLineNo: lineNo }) });
  lineNo += chunk.length;
}
writeFileSync(`${OUT}/manuscript-30p.pdf`, makePdf(pages));

// ── 원고 Word ──
const docxParas: Paragraph[] = [];
let buf: string[] = [];
for (const l of paras) {
  if (l === '') {
    if (buf.length) docxParas.push(new Paragraph(buf.join(' ')));
    buf = [];
  } else buf.push(l);
}
const docx = new Document({ sections: [{ children: docxParas }] });
writeFileSync(`${OUT}/manuscript.docx`, await Packer.toBuffer(docx));

// ── 심사의견 PDF 3건 ──
function reviewPdf(header: string[], comments: string[][]): Uint8Array {
  const lines: string[] = [...header, ''];
  for (const c of comments) lines.push(...c.flatMap((t) => wrap(t)), '');
  return makePdf([{ texts: layoutLines(lines, { top: 740, step: 14 }) }]);
}

writeFileSync(
  `${OUT}/review-1.pdf`,
  reviewPdf(
    ['Reviewer 1', 'Manuscript ID: SAMPLE-2026-001', 'Comments to the Authors'],
    [
      [
        '1. The sample size and the selection criteria for participants are not reported in the Methods.',
      ],
      [
        '2. Line 245: the statistical analysis section does not specify which test was used for the',
        'main comparison.',
      ],
      ['3. Table 1 reports HRmax values that do not match those given in the text (p. 6).'],
      ['4. The study included only male participants, which limits generalizability.'],
      ['5. The novelty of this work is limited compared with existing literature.'],
    ],
  ),
);
writeFileSync(
  `${OUT}/review-2.pdf`,
  reviewPdf(
    ['Reviewer 2'],
    [
      ['Comment 1: The repeated-measures ANOVA is appropriate for this design.'],
      [
        'Comment 2: Normality testing is mentioned, but post hoc tests are not described',
        '(Section 2.3).',
      ],
      ['Comment 3: Figure 1 lacks error bars.'],
    ],
  ),
);
writeFileSync(
  `${OUT}/review-3.pdf`,
  reviewPdf(
    ['Reviewer #3'],
    [
      ['- The statistical approach is inappropriate; a mixed model should be used.'],
      ['- p. 3, lines 120-125: the description of inclusion criteria is vague.'],
      ['- Blood lactate measurements are not described.'],
    ],
  ),
);

console.log(`샘플 생성 완료: ${OUT}/ (원고 ${pages.length}쪽, 마지막 줄번호 ${lineNo - 1})`);
