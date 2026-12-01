import type { ExtractedDoc, ExtractProgress } from './types';

export type SlotKind = 'manuscript' | 'review';

export const MAX_FILE_BYTES = 100 * 1024 * 1024;

export type FileCheck = { ok: true; type: 'pdf' | 'docx' } | { ok: false; error: string };

/** 슬롯별 허용 형식·용량 확인. 오류 문구는 어떤 슬롯에 무슨 문제인지 바로 알 수 있게 */
export function checkFile(file: File, slot: SlotKind): FileCheck {
  const name = file.name.toLowerCase();
  const isPdf = name.endsWith('.pdf') || file.type === 'application/pdf';
  const isDocx =
    name.endsWith('.docx') ||
    file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

  if (name.endsWith('.doc') && !isDocx) {
    return {
      ok: false,
      error: '예전 Word 형식(.doc)은 읽을 수 없습니다. Word에서 .docx 또는 PDF로 저장한 뒤 여세요.',
    };
  }
  if (slot === 'review' && !isPdf) {
    return { ok: false, error: '심사의견은 PDF 파일만 열 수 있습니다.' };
  }
  if (slot === 'manuscript' && !isPdf && !isDocx) {
    return { ok: false, error: '원고는 PDF 또는 Word(.docx) 파일만 열 수 있습니다.' };
  }
  if (file.size === 0) return { ok: false, error: '빈 파일입니다.' };
  if (file.size > MAX_FILE_BYTES) {
    return {
      ok: false,
      error: `파일이 너무 큽니다(${Math.round(file.size / 1048576)}MB, 최대 100MB).`,
    };
  }
  return { ok: true, type: isPdf ? 'pdf' : 'docx' };
}

/**
 * 파일 → 공통 추출 포맷. 라이브러리는 필요할 때만 불러온다(첫 화면 로딩을 가볍게).
 * 동적 import 도 번들 안의 같은 출처 파일이므로 외부 요청이 아니다.
 */
export async function extractFile(
  file: File,
  type: 'pdf' | 'docx',
  onProgress?: (p: ExtractProgress) => void,
): Promise<ExtractedDoc> {
  const data = await file.arrayBuffer();
  if (type === 'pdf') {
    const { extractPdf } = await import('./pdf');
    return extractPdf(data, onProgress);
  }
  onProgress?.({ done: 0, total: 1, unit: '단계' });
  const { extractDocx } = await import('./docx');
  const doc = await extractDocx(data);
  onProgress?.({ done: 1, total: 1, unit: '단계' });
  return doc;
}

/** PDF.js 오류를 편집위원이 이해할 수 있는 문장으로 */
export function describeExtractError(err: unknown): string {
  const name = err instanceof Error ? err.name : '';
  const msg = err instanceof Error ? err.message : String(err);
  if (name === 'PasswordException' || /password/i.test(msg)) {
    return '암호가 걸린 PDF입니다. 암호를 해제한 사본으로 여세요.';
  }
  if (name === 'InvalidPDFException' || /invalid pdf/i.test(msg)) {
    return '손상되었거나 PDF가 아닌 파일입니다.';
  }
  return `파일을 읽지 못했습니다: ${msg}`;
}
