/**
 * 이 컴퓨터에 파일로 저장(브라우저 다운로드). Blob URL 은 페이지 안에서만 유효하며 외부로 나가지 않는다.
 */
export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // 다운로드가 시작될 시간을 준 뒤 해제
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** 파일 이름에 쓸 수 없는 문자를 바꾼다 */
export function safeFileName(s: string): string {
  return s.replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '') || 'untitled';
}
