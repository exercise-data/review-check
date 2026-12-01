import mammoth from 'mammoth';
import { assembleDocx } from './assemble';
import type { ExtractedDoc } from './types';

/** Word(.docx) → 문단 텍스트. mammoth 는 브라우저 안에서 zip 을 풀어 읽는다 */
export async function extractDocx(data: ArrayBuffer): Promise<ExtractedDoc> {
  const t0 = performance.now();
  const { value } = await mammoth.extractRawText({ arrayBuffer: data });
  return { ...assembleDocx(value), elapsedMs: performance.now() - t0 };
}
