import mammoth from 'mammoth';
import { assembleDocx } from './assemble';
import type { ExtractedDoc } from './types';

/** mammoth 문서 트리의 요소(필요한 필드만) */
interface DocxElement {
  type: string;
  value?: string;
  children?: DocxElement[];
}

/**
 * mammoth.extractRawText 와 같은 규칙(문단 끝 = 빈 줄)에 더해, 문단 안 줄바꿈(w:br, Shift+Enter)을
 * "\n" 으로 살린다. extractRawText 는 줄바꿈을 버려 문서 전체를 문단 하나에 줄바꿈으로 나눈 Word 파일
 * (실제 심사의견에서 흔함)이 한 줄로 붙어 버린다. 줄바꿈 2개(빈 줄)는 문단 간격이 된다.
 */
export function docxElementText(el: DocxElement): string {
  if (el.type === 'text') return el.value ?? '';
  if (el.type === 'tab') return '\t';
  if (el.type === 'break') return '\n';
  const tail = el.type === 'paragraph' ? '\n\n' : '';
  return (el.children ?? []).map(docxElementText).join('') + tail;
}

/** Word(.docx) → 줄바꿈을 살린 원문. 브라우저는 { arrayBuffer }, Node(테스트)는 { buffer } */
export async function docxRawText(
  input: { arrayBuffer: ArrayBuffer } | { buffer: Uint8Array },
): Promise<string> {
  let text = '';
  // 문서 트리만 필요하므로 변환 대상은 비워 HTML 생성 비용을 없앤다(원문은 브라우저 안에서만 다룬다)
  await mammoth.convertToHtml(input as { arrayBuffer: ArrayBuffer }, {
    transformDocument: (doc: DocxElement) => {
      text = docxElementText(doc);
      return { ...doc, children: [] };
    },
  });
  return text;
}

/** Word(.docx) → 문단 텍스트. mammoth 는 브라우저 안에서 zip 을 풀어 읽는다 */
export async function extractDocx(data: ArrayBuffer): Promise<ExtractedDoc> {
  const t0 = performance.now();
  const value = await docxRawText({ arrayBuffer: data });
  return { ...assembleDocx(value), elapsedMs: performance.now() - t0 };
}
