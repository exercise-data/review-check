// 수동 시험·성능 측정용 가짜 샘플 생성: `npm run samples` → samples/generated/
// 실제 원고·심사의견이 아닌 합성 텍스트다(기밀 자료를 저장소에 넣지 않기 위함).
// 내용은 src/test-utils/sampleDocs.ts 에 있고, 추출 회귀 테스트도 같은 내용을 쓴다.
//  - manuscript-30p.pdf : 30쪽, 왼쪽 여백 줄번호, 절 제목·표/그림 캡션 포함 (성능 목표 측정용)
//  - manuscript.docx    : 같은 내용의 Word 판
//  - review-1..3.pdf    : 번호(1.) / "Comment 1:" / 글머리표 형식의 심사의견
import { mkdirSync, writeFileSync } from 'node:fs';
import {
  sampleManuscriptDocx,
  sampleManuscriptPdf,
  sampleReviewPdf,
} from '../src/test-utils/sampleDocs.ts';

const OUT = 'samples/generated';
mkdirSync(OUT, { recursive: true });

const pdf = sampleManuscriptPdf();
writeFileSync(`${OUT}/manuscript-30p.pdf`, pdf.bytes);
writeFileSync(`${OUT}/manuscript.docx`, new Uint8Array(await sampleManuscriptDocx()));
([0, 1, 2] as const).forEach((i) =>
  writeFileSync(`${OUT}/review-${i + 1}.pdf`, sampleReviewPdf(i)),
);

console.log(`샘플 생성 완료: ${OUT}/ (원고 ${pdf.pageCount}쪽, 마지막 줄번호 ${pdf.lastLineNo})`);
