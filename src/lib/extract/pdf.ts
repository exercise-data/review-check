import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import type { TextItem } from 'pdfjs-dist/types/src/display/api';
// 워커는 번들에 포함된 같은 출처 파일로 로드한다 (CDN 금지)
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { assemblePdf, type RawPdfPage } from './assemble';
import type { ExtractedDoc, ExtractProgress } from './types';

GlobalWorkerOptions.workerSrc = workerUrl;

/** 쪽수는 첫 진행 보고(done 0 / total N)로 즉시 알려 준다 — 파일 선택 직후 미리 표시용 */
export async function extractPdf(
  data: ArrayBuffer,
  onProgress?: (p: ExtractProgress) => void,
): Promise<ExtractedDoc> {
  const t0 = performance.now();
  // PDF.js 는 넘겨받은 버퍼를 워커로 옮기므로(detach) 복사본을 넘긴다
  const task = getDocument({ data: new Uint8Array(data.slice(0)) });
  try {
    const pdf = await task.promise;
    const raw: RawPdfPage[] = [];
    onProgress?.({ done: 0, total: pdf.numPages, unit: '쪽' });
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const viewport = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      raw.push({
        items: content.items
          .filter((it): it is TextItem => 'str' in it)
          .map((it) => ({
            str: it.str,
            transform: it.transform,
            width: it.width,
            height: it.height,
          })),
        width: viewport.width,
        height: viewport.height,
      });
      page.cleanup();
      onProgress?.({ done: i, total: pdf.numPages, unit: '쪽' });
    }
    return { ...assemblePdf(raw), elapsedMs: performance.now() - t0 };
  } finally {
    // v6: 문서 정리는 로딩 작업 쪽에서 (워커도 함께 종료)
    void task.destroy();
  }
}
