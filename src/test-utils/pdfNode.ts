// Node(테스트)에서 PDF.js legacy 빌드로 텍스트를 뽑아 브라우저 경로와 같은 assemblePdf 를 거친다.
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { TextItem } from 'pdfjs-dist/types/src/display/api';
import { assemblePdf, type RawPdfPage } from '../lib/extract/assemble';

export async function extractPdfInNode(bytes: Uint8Array) {
  const task = getDocument({ data: bytes.slice(), verbosity: 0 });
  const pdf = await task.promise;
  const raw: RawPdfPage[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const vp = page.getViewport({ scale: 1 });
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
      width: vp.width,
      height: vp.height,
    });
  }
  await task.destroy();
  return assemblePdf(raw);
}
